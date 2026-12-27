// This file handles customer bookings, status updates, and cancellation.
// Endpoints: POST /api/bookings, GET /api/bookings, GET /api/bookings/:id,
//            PATCH /api/bookings/:id/status, PATCH /api/bookings/:id/cancel
//
// Easy logic rules:
// - Total amount is ALWAYS calculated on the server: pricePerPerson x guests.
//   The frontend can never send or change the price/total.
// - Payment is pay-after-completion only. No advance, no partial payment.
// - Status flow: Pending -> Confirmed -> Preparation -> In Progress -> Completed.
//   A manager can also Reject a Pending booking. A customer can Cancel
//   only while the booking is still Pending.

import express from "express";
import { ObjectId } from "mongodb";
import { getDatabase } from "../db.js";
import { checkLogin } from "../middleware/checkLogin.js";
import { checkRole } from "../middleware/checkRole.js";
import { sendSuccess, sendError } from "../utils/sendResponse.js";
import { reconcileBookings } from "../utils/reconcilePayments.js";

const bookingsRouter = express.Router();

// Which status can go to which next status (manager/admin only)
const ALLOWED_NEXT_STATUS = {
  Pending: ["Confirmed", "Rejected"],
  Confirmed: ["Preparation"],
  Preparation: ["In Progress"],
  "In Progress": ["Completed"],
  Completed: [],
  Rejected: [],
  Cancelled: [],
};

// Helper 1: Validate MongoDB ObjectId string
function isValidObjectId(id) {
  return ObjectId.isValid(id) && String(new ObjectId(id)) === id;
}

// Helper 2: Can this logged-in user see this booking?
function canSeeBooking(user, booking) {
  if (user.role === "admin") return true;
  if (user.role === "customer") return booking.customerId === user.userId;
  if (user.role === "manager") return booking.managerId === user.userId;
  return false;
}


// Helper 3: Booking-er sathe customer name/avatar jog koro.
// Avatar photo thakle frontend photo dekhabe, na thakle initials.
async function addCustomerInfo(database, bookings) {
  const usersCollection = database.collection("users");
  const result = [];
  for (const booking of bookings) {
    let customer = null;
    if (booking.customerEmail) {
      customer = await usersCollection.findOne({
        email: String(booking.customerEmail).toLowerCase(),
      });
    }
    if (!customer && booking.customerId && ObjectId.isValid(booking.customerId)) {
      customer = await usersCollection.findOne({
        _id: new ObjectId(booking.customerId),
      });
    }
    // Manager info — approved booking-e customer manager-ke contact korbe
    let manager = null;
    if (booking.managerEmail) {
      manager = await usersCollection.findOne({
        email: String(booking.managerEmail).toLowerCase(),
      });
    }
    if (!manager && booking.managerId && ObjectId.isValid(booking.managerId)) {
      manager = await usersCollection.findOne({
        _id: new ObjectId(booking.managerId),
      });
    }
    result.push({
      ...booking,
      managerName: manager?.fullName || manager?.name || "",
      managerBusinessName: manager?.businessName || "",
      managerBusinessEmail: manager?.businessEmail || booking.managerEmail || "",
      managerPhone: manager?.phone || "",
      customerName:
        booking.customerName || customer?.fullName || booking.customerEmail,
      customerImage: customer?.imageUrl || customer?.image || "",
      customerSince: customer?.createdAt || null,
    });
  }
  return result;
}

// Route 1: Create a booking -> POST /api/bookings (Customer only)
bookingsRouter.post(
  "/",
  checkLogin,
  checkRole(["customer"], "Managers and admins cannot place bookings. Only customers can book catering packages."),
  async (req, res) => {
    try {
      // Step 1: Read inputs. NOTE: price/total from frontend is ignored.
      const { serviceId, eventDate, totalGuests, eventLocation, phone, notes } =
        req.body;

      if (!serviceId || !eventDate || totalGuests === undefined) {
        return sendError(res, "serviceId, eventDate, and totalGuests are required", 400);
      }

      if (!isValidObjectId(serviceId)) {
        return sendError(res, "Invalid service ID", 400);
      }

      const guestCount = Number(totalGuests);
      if (Number.isNaN(guestCount) || guestCount < 1) {
        return sendError(res, "totalGuests must be a valid number", 400);
      }

      const parsedEventDate = new Date(eventDate);
      if (Number.isNaN(parsedEventDate.getTime())) {
        return sendError(res, "eventDate must be a valid date", 400);
      }

      if (parsedEventDate < new Date()) {
        return sendError(res, "eventDate cannot be in the past", 400);
      }

      // Step 2: Get the real service from database (price comes from here)
      const database = getDatabase();
      const servicesCollection = database.collection("services");
      const service = await servicesCollection.findOne({
        _id: new ObjectId(serviceId),
      });

      if (!service) {
        return sendError(res, "Service not found", 404);
      }

      if (service.isAvailable === false) {
        return sendError(res, "This service is not available for booking", 400);
      }

      // Step 3: Check guest count is inside the service limit
      if (guestCount < service.minGuests || guestCount > service.maxGuests) {
        return sendError(
          res,
          "Guest count must be between " +
            service.minGuests +
            " and " +
            service.maxGuests +
            " for this service",
          400
        );
      }

      // Step 4: Calculate total on the server only
      const totalAmount = service.pricePerPerson * guestCount;

      // Step 5: Build and save the booking
      const newBooking = {
        bookingId: "BK-" + Date.now(),
        serviceId: service._id.toString(),
        serviceName: service.serviceName,
        category: service.category,
        pricePerPerson: service.pricePerPerson,
        customerId: req.user.userId,
        customerEmail: req.user.email,
        customerName: req.user.name || req.user.email,
        managerId: service.managerId || "",
        managerEmail: service.managerEmail || "",
        eventDate: parsedEventDate,
        totalGuests: guestCount,
        totalAmount: totalAmount,
        eventLocation: eventLocation ? String(eventLocation).trim() : "",
        phone: phone ? String(phone).trim() : "",
        notes: notes ? String(notes).trim() : "",
        bookingStatus: "Pending",
        paymentStatus: "Pending",
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      const bookingsCollection = database.collection("bookings");
      const insertResult = await bookingsCollection.insertOne(newBooking);

      const savedBooking = { ...newBooking, _id: insertResult.insertedId };
      return sendSuccess(res, savedBooking, 201);
    } catch (error) {
      return sendError(res, "Failed to create booking: " + error.message, 500);
    }
  }
);

// Route 2: List bookings -> GET /api/bookings
// Customer sees own, manager sees own services' bookings, admin sees all.
bookingsRouter.get("/", checkLogin, async (req, res) => {
  try {
    const database = getDatabase();
    const bookingsCollection = database.collection("bookings");

    // Step 1: Build filter by role
    const filter = {};

    if (req.user.role === "customer") {
      filter.customerId = req.user.userId;
    } else if (req.user.role === "manager") {
      filter.managerId = req.user.userId;
    }
    // admin: no filter, sees every booking

    // Step 2: Optional status filter, example ?status=Pending
    if (req.query.status && req.query.status.trim()) {
      filter.bookingStatus = req.query.status.trim();
    }

    const bookingList = await bookingsCollection
      .find(filter)
      .sort({ createdAt: -1 })
      .toArray();

    await reconcileBookings(database, bookingList);
    const enrichedList = await addCustomerInfo(database, bookingList);
    return sendSuccess(res, enrichedList, 200);
  } catch (error) {
    return sendError(res, "Failed to fetch bookings: " + error.message, 500);
  }
});

// Route 3: Get one booking -> GET /api/bookings/:id
bookingsRouter.get("/:id", checkLogin, async (req, res) => {
  try {
    const { id } = req.params;

    if (!isValidObjectId(id)) {
      return sendError(res, "Invalid booking ID", 400);
    }

    const database = getDatabase();
    const bookingsCollection = database.collection("bookings");
    const booking = await bookingsCollection.findOne({ _id: new ObjectId(id) });

    if (!booking) {
      return sendError(res, "Booking not found", 404);
    }

    if (!canSeeBooking(req.user, booking)) {
      return sendError(res, "Access denied. You do not have permission", 403);
    }

    await reconcileBookings(database, [booking]);
    const [enrichedBooking] = await addCustomerInfo(database, [booking]);
    return sendSuccess(res, enrichedBooking, 200);
  } catch (error) {
    return sendError(res, "Failed to fetch booking: " + error.message, 500);
  }
});

// Route 4: Update booking status -> PATCH /api/bookings/:id/status
// Manager/Admin only. Follows the fixed status flow, no skipping steps.
bookingsRouter.patch(
  "/:id/status",
  checkLogin,
  checkRole(["manager", "admin"]),
  async (req, res) => {
    try {
      const { id } = req.params;
      const { bookingStatus } = req.body;

      if (!isValidObjectId(id)) {
        return sendError(res, "Invalid booking ID", 400);
      }

      if (!bookingStatus) {
        return sendError(res, "bookingStatus is required", 400);
      }

      const database = getDatabase();
      const bookingsCollection = database.collection("bookings");
      const booking = await bookingsCollection.findOne({
        _id: new ObjectId(id),
      });

      if (!booking) {
        return sendError(res, "Booking not found", 404);
      }

      // A manager can only update bookings of their own services
      if (req.user.role === "manager" && booking.managerId !== req.user.userId) {
        return sendError(res, "Access denied. You do not have permission", 403);
      }

      // Step 1: Check the status change follows the flow
      const allowedNext = ALLOWED_NEXT_STATUS[booking.bookingStatus] || [];

      if (!allowedNext.includes(bookingStatus)) {
        return sendError(
          res,
          "Cannot change status from " +
            booking.bookingStatus +
            " to " +
            bookingStatus,
          400
        );
      }

      // Step 2: Completed + unpaid = Awaiting Payment (pay after completion)
      const updateFields = {
        bookingStatus: bookingStatus,
        updatedAt: new Date(),
      };

      if (bookingStatus === "Completed" && booking.paymentStatus !== "Paid") {
        updateFields.paymentStatus = "Awaiting Payment";
      }

      const updatedBooking = await bookingsCollection.findOneAndUpdate(
        { _id: new ObjectId(id) },
        { $set: updateFields },
        { returnDocument: "after" }
      );

      return sendSuccess(res, updatedBooking, 200);
    } catch (error) {
      return sendError(res, "Failed to update booking status: " + error.message, 500);
    }
  }
);

// Route 5: Cancel a booking -> PATCH /api/bookings/:id/cancel
// Customer only, own booking only, and only while status is Pending.
bookingsRouter.patch(
  "/:id/cancel",
  checkLogin,
  checkRole(["customer"]),
  async (req, res) => {
    try {
      const { id } = req.params;

      if (!isValidObjectId(id)) {
        return sendError(res, "Invalid booking ID", 400);
      }

      const database = getDatabase();
      const bookingsCollection = database.collection("bookings");
      const booking = await bookingsCollection.findOne({
        _id: new ObjectId(id),
      });

      if (!booking) {
        return sendError(res, "Booking not found", 404);
      }

      if (booking.customerId !== req.user.userId) {
        return sendError(res, "Access denied. You do not have permission", 403);
      }

      if (booking.bookingStatus !== "Pending") {
        return sendError(
          res,
          "Only a Pending booking can be cancelled. Current status: " +
            booking.bookingStatus,
          400
        );
      }

      const updatedBooking = await bookingsCollection.findOneAndUpdate(
        { _id: new ObjectId(id) },
        { $set: { bookingStatus: "Cancelled", updatedAt: new Date() } },
        { returnDocument: "after" }
      );

      return sendSuccess(res, updatedBooking, 200);
    } catch (error) {
      return sendError(res, "Failed to cancel booking: " + error.message, 500);
    }
  }
);

// Route 6: Edit a booking -> PATCH /api/bookings/:id/edit
// Customer only, own booking only, shudhu Pending obosthay free edit.
// Approved (Confirmed+) hole edit off — customer manager-ke contact korbe.
// Total server abar hisab kore: pricePerPerson x totalGuests.
bookingsRouter.patch(
  "/:id/edit",
  checkLogin,
  checkRole(["customer"]),
  async (req, res) => {
    try {
      const { id } = req.params;
      const { eventDate, totalGuests, eventLocation, notes, eventLat, eventLng } = req.body;
      if (!isValidObjectId(id)) return sendError(res, "Invalid booking ID", 400);
      const database = getDatabase();
      const bookingsCollection = database.collection("bookings");
      const booking = await bookingsCollection.findOne({ _id: new ObjectId(id) });
      if (!booking) return sendError(res, "Booking not found", 404);
      if (booking.customerId !== req.user.userId)
        return sendError(res, "Access denied. You do not have permission", 403);
      if (booking.bookingStatus !== "Pending")
        return sendError(res, "This booking is already approved. Editing is off — please contact the manager to change it.", 400);
      const guestCount = Number(totalGuests ?? booking.totalGuests);
      if (Number.isNaN(guestCount) || guestCount < 1)
        return sendError(res, "totalGuests must be a valid number", 400);
      const parsedEventDate = new Date(eventDate ?? booking.eventDate);
      if (Number.isNaN(parsedEventDate.getTime()))
        return sendError(res, "eventDate must be a valid date", 400);
      if (parsedEventDate < new Date())
        return sendError(res, "eventDate cannot be in the past", 400);
      // Guest limit service theke check
      const service = await database.collection("services").findOne({ _id: new ObjectId(booking.serviceId) });
      if (service && (guestCount < service.minGuests || guestCount > service.maxGuests))
        return sendError(res, "Guest count must be between " + service.minGuests + " and " + service.maxGuests + " for this service", 400);
      const lat = eventLat === undefined || eventLat === null ? booking.eventLat ?? null : Number(eventLat);
      const lng = eventLng === undefined || eventLng === null ? booking.eventLng ?? null : Number(eventLng);
      if ((lat !== null && (Number.isNaN(lat) || lat < -90 || lat > 90)) ||
          (lng !== null && (Number.isNaN(lng) || lng < -180 || lng > 180)))
        return sendError(res, "Invalid map location", 400);
      const updatedBooking = await bookingsCollection.findOneAndUpdate(
        { _id: new ObjectId(id) },
        { $set: {
            eventDate: parsedEventDate,
            totalGuests: guestCount,
            totalAmount: booking.pricePerPerson * guestCount,
            eventLocation: eventLocation !== undefined ? String(eventLocation).trim() : booking.eventLocation,
            notes: notes !== undefined ? String(notes).trim() : booking.notes,
            eventLat: lat, eventLng: lng,
            updatedAt: new Date(),
        } },
        { returnDocument: "after" }
      );
      const [enriched] = await addCustomerInfo(database, [updatedBooking]);
      return sendSuccess(res, enriched, 200);
    } catch (error) {
      return sendError(res, "Failed to edit booking: " + error.message, 500);
    }
  }
);

export default bookingsRouter;
