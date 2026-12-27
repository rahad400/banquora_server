// This file handles customer reviews for catering packages.
// Endpoints:
//   GET    /api/reviews?serviceId=xxx  -> everyone sees reviews of one package
//   GET    /api/reviews/my             -> customer sees own reviews
//   POST   /api/reviews                -> customer reviews a completed booking
//   PATCH  /api/reviews/:id            -> customer updates own review
//   DELETE /api/reviews/:id            -> customer deletes own, admin deletes any
//
// Important rule: a review is allowed only after the event is Completed and Paid.
// One booking = one review. No fake reviews.

import express from "express";
import { ObjectId } from "mongodb";
import { getDatabase } from "../db.js";
import { checkLogin } from "../middleware/checkLogin.js";
import { checkRole } from "../middleware/checkRole.js";
import { sendSuccess, sendError } from "../utils/sendResponse.js";
import { reconcileBookings } from "../utils/reconcilePayments.js";

const reviewsRouter = express.Router();

// ------------------------------------------------------------
// GET /api/reviews?serviceId=xxx
// Step 1: If serviceId is given, show only that package's reviews
// Step 2: Newest review first
// Step 3: Also send average rating and total count
// ------------------------------------------------------------
reviewsRouter.get("/", async (req, res) => {
  try {
    const db = getDatabase();
    const { serviceId } = req.query;

    // Step 1: build the filter
    const filter = {};
    if (serviceId) {
      filter.serviceId = serviceId;
    }

    // Step 2: read reviews, newest first
    const reviewList = await db
      .collection("reviews")
      .find(filter)
      .sort({ createdAt: -1 })
      .toArray();

    // Step 3: average rating (0 when there is no review yet)
    let totalRating = 0;
    for (const review of reviewList) {
      totalRating = totalRating + review.rating;
    }
    const averageRating =
      reviewList.length > 0
        ? Math.round((totalRating / reviewList.length) * 10) / 10
        : 0;

    return sendSuccess(res, {
      reviews: reviewList,
      totalReviews: reviewList.length,
      averageRating: averageRating,
    });
  } catch (error) {
    console.error("Get reviews error:", error);
    return sendError(res, "Could not load reviews. Please try again.", 500);
  }
});

// ------------------------------------------------------------
// GET /api/reviews/my  (customer only)
// Step 1: Read reviews where customerId is the logged-in user
// Step 2: Newest first
// ------------------------------------------------------------
reviewsRouter.get("/my", checkLogin, checkRole(["customer"]), async (req, res) => {
  try {
    const db = getDatabase();

    const myReviews = await db
      .collection("reviews")
      .find({ customerId: req.user.userId })
      .sort({ createdAt: -1 })
      .toArray();

    return sendSuccess(res, myReviews);
  } catch (error) {
    console.error("Get my reviews error:", error);
    return sendError(res, "Could not load your reviews. Please try again.", 500);
  }
});

// ------------------------------------------------------------
// POST /api/reviews  (customer only)
// Frontend sends: { bookingId, rating, comment }
// Step 1: Check rating is a number from 1 to 5, comment is not empty
// Step 2: Find the booking and check it belongs to this customer
// Step 3: Check the booking status is Completed
// Step 4: Check this booking has no review yet
// Step 5: Save the review with package and customer info
// ------------------------------------------------------------
reviewsRouter.post("/", checkLogin, checkRole(["customer"]), async (req, res) => {
  try {
    const { bookingId, rating, comment } = req.body;

    // Step 1: simple validation
    if (!bookingId || rating === undefined || !comment || comment.trim() === "") {
      return sendError(res, "bookingId, rating, and comment are required.", 400);
    }

    const ratingNumber = Number(rating);
    if (isNaN(ratingNumber) || ratingNumber < 1 || ratingNumber > 5) {
      return sendError(res, "Rating must be a number from 1 to 5.", 400);
    }

    if (!ObjectId.isValid(bookingId)) {
      return sendError(res, "Invalid booking id.", 400);
    }

    const db = getDatabase();

    // Step 2: find the booking
    const booking = await db
      .collection("bookings")
      .findOne({ _id: new ObjectId(bookingId) });

    if (!booking) {
      return sendError(res, "Booking not found.", 404);
    }

    if (booking.customerId !== req.user.userId) {
      return sendError(res, "You can review only your own booking.", 403);
    }

    // Step 3: event must be completed AND paid first (no fake reviews).
    // Payment record Paid kintu booking Unpaid thakle age sync kori.
    await reconcileBookings(db, [booking]);

    if (booking.bookingStatus !== "Completed") {
      return sendError(
        res,
        "You can write a review only after the event is completed.",
        400
      );
    }

    if (booking.paymentStatus !== "Paid") {
      return sendError(
        res,
        "You can write a review only after payment is completed.",
        400
      );
    }

    // Step 4: one booking, one review
    const existingReview = await db
      .collection("reviews")
      .findOne({ bookingId: bookingId });

    if (existingReview) {
      return sendError(res, "You already reviewed this booking.", 400);
    }

    // Step 5: get customer name from users collection for display
    let customerName = "";
    if (ObjectId.isValid(req.user.userId)) {
      const customer = await db
        .collection("users")
        .findOne({ _id: new ObjectId(req.user.userId) });
      if (customer && customer.fullName) {
        customerName = customer.fullName;
      }
    }

    const newReview = {
      bookingId: bookingId,
      serviceId: booking.serviceId,
      serviceName: booking.serviceName,
      customerId: req.user.userId,
      customerEmail: req.user.email,
      customerName: customerName,
      rating: ratingNumber,
      comment: comment.trim(),
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const result = await db.collection("reviews").insertOne(newReview);
    newReview._id = result.insertedId;

    return sendSuccess(res, newReview, 201);
  } catch (error) {
    console.error("Create review error:", error);
    return sendError(res, "Could not save review. Please try again.", 500);
  }
});

// ------------------------------------------------------------
// PATCH /api/reviews/:id  (customer only, own review)
// Step 1: Check id and find the review
// Step 2: Check the review belongs to this customer
// Step 3: Update rating and/or comment
// ------------------------------------------------------------
reviewsRouter.patch("/:id", checkLogin, checkRole(["customer"]), async (req, res) => {
  try {
    const { id } = req.params;
    const { rating, comment } = req.body;

    // Step 1: valid id and review exists?
    if (!ObjectId.isValid(id)) {
      return sendError(res, "Invalid review id.", 400);
    }

    const db = getDatabase();
    const review = await db
      .collection("reviews")
      .findOne({ _id: new ObjectId(id) });

    if (!review) {
      return sendError(res, "Review not found.", 404);
    }

    // Step 2: own review only
    if (review.customerId !== req.user.userId) {
      return sendError(res, "You can update only your own review.", 403);
    }

    // Step 3: collect updates
    const updateFields = { updatedAt: new Date() };

    if (rating !== undefined) {
      const ratingNumber = Number(rating);
      if (isNaN(ratingNumber) || ratingNumber < 1 || ratingNumber > 5) {
        return sendError(res, "Rating must be a number from 1 to 5.", 400);
      }
      updateFields.rating = ratingNumber;
    }

    if (comment !== undefined) {
      if (comment.trim() === "") {
        return sendError(res, "Comment cannot be empty.", 400);
      }
      updateFields.comment = comment.trim();
    }

    const updatedReview = await db
      .collection("reviews")
      .findOneAndUpdate(
        { _id: new ObjectId(id) },
        { $set: updateFields },
        { returnDocument: "after" }
      );

    return sendSuccess(res, updatedReview);
  } catch (error) {
    console.error("Update review error:", error);
    return sendError(res, "Could not update review. Please try again.", 500);
  }
});

// ------------------------------------------------------------
// DELETE /api/reviews/:id  (login required)
// Step 1: Check id and find the review
// Step 2: Customer deletes own review, admin deletes any review
// Step 3: Delete
// ------------------------------------------------------------
reviewsRouter.delete("/:id", checkLogin, async (req, res) => {
  try {
    const { id } = req.params;

    // Step 1: valid id and review exists?
    if (!ObjectId.isValid(id)) {
      return sendError(res, "Invalid review id.", 400);
    }

    const db = getDatabase();
    const review = await db
      .collection("reviews")
      .findOne({ _id: new ObjectId(id) });

    if (!review) {
      return sendError(res, "Review not found.", 404);
    }

    // Step 2: permission check
    const isOwner = review.customerId === req.user.userId;
    const isAdmin = req.user.role === "admin";

    if (!isOwner && !isAdmin) {
      return sendError(res, "You can delete only your own review.", 403);
    }

    // Step 3: delete
    await db.collection("reviews").deleteOne({ _id: new ObjectId(id) });

    return sendSuccess(res, { message: "Review deleted successfully." });
  } catch (error) {
    console.error("Delete review error:", error);
    return sendError(res, "Could not delete review. Please try again.", 500);
  }
});

export default reviewsRouter;
