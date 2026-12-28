// This file handles dashboard numbers for customer and manager.
// Endpoints:
//   GET   /api/dashboard/customer -> customer stats + recent bookings
//   GET   /api/dashboard/manager  -> manager stats + monthly revenue
//   GET   /api/dashboard/profile  -> own profile (no password)
//   PATCH /api/dashboard/profile  -> update own profile
//
// Admin stats live in routes/admin.js (GET /api/admin/stats).

import express from "express";
import { ObjectId } from "mongodb";
import { getDatabase } from "../db.js";
import { checkLogin } from "../middleware/checkLogin.js";
import { checkRole } from "../middleware/checkRole.js";
import { sendSuccess, sendError } from "../utils/sendResponse.js";
import { reconcileBookings } from "../utils/reconcilePayments.js";
import { getManagerRating } from "../utils/ratings.js";

const dashboardRouter = express.Router();

// ------------------------------------------------------------
// GET /api/dashboard/customer  (customer only)
// Step 1: Read this customer's bookings
// Step 2: Count total, pending, confirmed, completed
// Step 3: Add up total amount paid
// Step 4: Send stats + 5 recent bookings
// ------------------------------------------------------------
dashboardRouter.get(
  "/customer",
  checkLogin,
  checkRole(["customer"]),
  async (req, res) => {
    try {
      const db = getDatabase();

      // Step 1: own bookings, newest first
      const bookingList = await db
        .collection("bookings")
        .find({ customerId: req.user.userId })
        .sort({ createdAt: -1 })
        .toArray();

      await reconcileBookings(db, bookingList);

      // Step 2 + 3: count and add up in one simple loop
      let pendingCount = 0;
      let confirmedCount = 0;
      let completedCount = 0;
      let totalAmountPaid = 0;

      for (const booking of bookingList) {
        if (booking.bookingStatus === "Pending") {
          pendingCount = pendingCount + 1;
        }
        if (booking.bookingStatus === "Confirmed") {
          confirmedCount = confirmedCount + 1;
        }
        if (booking.bookingStatus === "Completed") {
          completedCount = completedCount + 1;
        }
        if (booking.paymentStatus === "Paid") {
          totalAmountPaid = totalAmountPaid + (booking.totalAmount || 0);
        }
      }

      // Step 4: send
      return sendSuccess(res, {
        totalBookings: bookingList.length,
        pendingRequests: pendingCount,
        confirmedBookings: confirmedCount,
        completedEvents: completedCount,
        totalAmountPaid: totalAmountPaid,
        recentBookings: bookingList.slice(0, 5),
      });
    } catch (error) {
      console.error("Customer dashboard error:", error);
      return sendError(res, "Could not load dashboard. Please try again.", 500);
    }
  }
);

// ------------------------------------------------------------
// GET /api/dashboard/manager  (manager only)
// Step 1: Count this manager's packages
// Step 2: Read bookings for this manager's packages
// Step 3: Count pending, completed, awaiting payment
// Step 4: Revenue received + successful transactions
// Step 5: Monthly revenue for the chart
// ------------------------------------------------------------
dashboardRouter.get(
  "/manager",
  checkLogin,
  checkRole(["manager"]),
  async (req, res) => {
    try {
      const db = getDatabase();

      // Step 1: own packages
      const totalPackages = await db
        .collection("services")
        .countDocuments({ managerId: req.user.userId });

      // Step 2: bookings of own packages, newest first
      const bookingList = await db
        .collection("bookings")
        .find({ managerId: req.user.userId })
        .sort({ createdAt: -1 })
        .toArray();

      await reconcileBookings(db, bookingList);

      // Step 3 + 4: count and add up in one simple loop
      let pendingCount = 0;
      let completedCount = 0;
      let awaitingPaymentCount = 0;
      let totalRevenueReceived = 0;
      let successfulTransactions = 0;

      for (const booking of bookingList) {
        if (booking.bookingStatus === "Pending") {
          pendingCount = pendingCount + 1;
        }
        if (booking.bookingStatus === "Completed") {
          completedCount = completedCount + 1;
        }
        if (booking.paymentStatus === "Awaiting Payment") {
          awaitingPaymentCount = awaitingPaymentCount + 1;
        }
        if (booking.paymentStatus === "Paid") {
          totalRevenueReceived =
            totalRevenueReceived + (booking.totalAmount || 0);
          successfulTransactions = successfulTransactions + 1;
        }
      }

      // Step 5: monthly revenue from Paid payments of this manager
      const monthlyRevenue = await db
        .collection("payments")
        .aggregate([
          {
            $match: {
              managerId: req.user.userId,
              status: "Paid",
            },
          },
          {
            $group: {
              _id: {
                year: { $year: "$createdAt" },
                month: { $month: "$createdAt" },
              },
              revenue: { $sum: "$amount" },
              transactions: { $sum: 1 },
            },
          },
          { $sort: { "_id.year": 1, "_id.month": 1 } },
        ])
        .toArray();

      return sendSuccess(res, {
        totalPackages: totalPackages,
        totalBookings: bookingList.length,
        pendingRequests: pendingCount,
        completedEvents: completedCount,
        completedAwaitingPayment: awaitingPaymentCount,
        totalRevenueReceived: totalRevenueReceived,
        successfulTransactions: successfulTransactions,
        monthlyRevenue: monthlyRevenue,
        recentBookings: bookingList.slice(0, 5),
      });
    } catch (error) {
      console.error("Manager dashboard error:", error);
      return sendError(res, "Could not load dashboard. Please try again.", 500);
    }
  }
);

// ------------------------------------------------------------
// GET /api/dashboard/profile  (login required)
// Own profile from users collection, password never included.
// ------------------------------------------------------------
dashboardRouter.get("/profile", checkLogin, async (req, res) => {
  try {
    if (!ObjectId.isValid(req.user.userId)) {
      return sendError(res, "Invalid user.", 400);
    }

    const db = getDatabase();

    const profile = await db
      .collection("users")
      .findOne(
        { _id: new ObjectId(req.user.userId) },
        { projection: { passwordHash: 0 } }
      );

    if (!profile) {
      return sendError(res, "Profile not found.", 404);
    }

    // Manager hole business rating review theke hisab kore pathai.
    if (profile.role === "manager") {
      const rating = await getManagerRating(db, req.user.userId, profile.email);
      profile.averageRating = rating.averageRating;
      profile.totalReviews = rating.totalReviews;
    }

    return sendSuccess(res, profile);
  } catch (error) {
    console.error("Get profile error:", error);
    return sendError(res, "Could not load profile. Please try again.", 500);
  }
});

// ------------------------------------------------------------
// PATCH /api/dashboard/profile  (login required)
// Customer updates name/photo/contact.
// Manager also updates business name and business description.
// Email and role can never change from here.
// ------------------------------------------------------------
dashboardRouter.patch("/profile", checkLogin, async (req, res) => {
  try {
    if (!ObjectId.isValid(req.user.userId)) {
      return sendError(res, "Invalid user.", 400);
    }

    const {
      fullName,
      phone,
      address,
      imageUrl,
      businessName,
      businessDescription,
      businessEmail,
      businessCoverUrl,
      city,
      country,
    } = req.body;

    const updateFields = { updatedAt: new Date() };

    if (fullName !== undefined) {
      if (fullName.trim() === "") {
        return sendError(res, "Name cannot be empty.", 400);
      }
      updateFields.fullName = fullName.trim();
    }

    if (phone !== undefined) {
      updateFields.phone = phone.trim();
    }

    if (address !== undefined) {
      updateFields.address = address.trim();
    }

    if (imageUrl !== undefined) {
      updateFields.imageUrl = imageUrl.trim();
    }

    // Business fields only make sense for managers
    if (req.user.role === "manager") {
      if (businessName !== undefined) {
        updateFields.businessName = businessName.trim();
      }
      if (businessDescription !== undefined) {
        updateFields.businessDescription = businessDescription.trim();
      }
      if (businessEmail !== undefined) {
        updateFields.businessEmail = businessEmail.trim();
      }
      if (businessCoverUrl !== undefined) {
        updateFields.businessCoverUrl = businessCoverUrl.trim();
      }
      if (city !== undefined) {
        updateFields.city = city.trim();
      }
      if (country !== undefined) {
        updateFields.country = country.trim();
      }
    }

    const db = getDatabase();

    const updatedProfile = await db
      .collection("users")
      .findOneAndUpdate(
        { _id: new ObjectId(req.user.userId) },
        { $set: updateFields },
        { returnDocument: "after", projection: { passwordHash: 0 } }
      );

    if (!updatedProfile) {
      return sendError(res, "Profile not found.", 404);
    }

    return sendSuccess(res, updatedProfile);
  } catch (error) {
    console.error("Update profile error:", error);
    return sendError(res, "Could not update profile. Please try again.", 500);
  }
});

export default dashboardRouter;
