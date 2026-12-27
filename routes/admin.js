// This file handles everything only an admin can do.
// All endpoints here need login + admin role.
//
// Endpoints:
//   GET    /api/admin/stats                  -> dashboard numbers
//   GET    /api/admin/users?role=&search=    -> all users (filter by role/search)
//   PATCH  /api/admin/users/:id/role         -> change a user role
//   PATCH  /api/admin/users/:id/status       -> activate / deactivate a user
//   GET    /api/admin/bookings?status=&paymentStatus= -> all bookings
//   GET    /api/admin/services?search=       -> all packages (hidden ones too)
//   PATCH  /api/admin/services/:id/visibility -> show / hide a package
//   GET    /api/admin/transactions           -> all payment records
//
// Note: admin can never mark a booking as Paid by hand.
// Payment becomes Paid only through the payment gateway (payments.js).

import express from "express";
import { ObjectId } from "mongodb";
import { getDatabase } from "../db.js";
import { checkLogin } from "../middleware/checkLogin.js";
import { checkRole } from "../middleware/checkRole.js";
import { sendSuccess, sendError } from "../utils/sendResponse.js";
import { reconcileBookings, reconcilePaymentRecords } from "../utils/reconcilePayments.js";

const adminRouter = express.Router();

// Every admin route needs login + admin role
adminRouter.use(checkLogin, checkRole(["admin"]));

// ------------------------------------------------------------
// GET /api/admin/stats
// Step 1: Count users, managers, customers, packages, bookings
// Step 2: Add up revenue from Paid bookings
// Step 3: Count bookings waiting for payment
// Step 4: Booking status distribution + popular packages
// ------------------------------------------------------------
adminRouter.get("/stats", async (req, res) => {
  try {
    const db = getDatabase();

    // Step 1: simple counts
    const totalUsers = await db.collection("users").countDocuments({});
    const totalManagers = await db
      .collection("users")
      .countDocuments({ role: "manager" });
    const totalCustomers = await db
      .collection("users")
      .countDocuments({ role: "customer" });
    const totalServices = await db.collection("services").countDocuments({});
    const totalBookings = await db.collection("bookings").countDocuments({});

    // Paid sync age, nahole revenue kom dekhabe
    const completedUnpaid = await db
      .collection("bookings")
      .find({ bookingStatus: "Completed", paymentStatus: { $ne: "Paid" } })
      .toArray();
    await reconcileBookings(db, completedUnpaid);

    // Step 2: revenue = totalAmount of Paid bookings
    const paidBookings = await db
      .collection("bookings")
      .find({ paymentStatus: "Paid" })
      .toArray();

    let totalRevenue = 0;
    for (const booking of paidBookings) {
      totalRevenue = totalRevenue + (booking.totalAmount || 0);
    }

    // Step 3: completed but not paid yet
    const awaitingPaymentCount = await db
      .collection("bookings")
      .countDocuments({ paymentStatus: "Awaiting Payment" });

    // Step 4a: how many bookings in each status
    const statusGroups = await db
      .collection("bookings")
      .aggregate([{ $group: { _id: "$bookingStatus", count: { $sum: 1 } } }])
      .toArray();

    const bookingStatusDistribution = {};
    for (const group of statusGroups) {
      bookingStatusDistribution[group._id] = group.count;
    }

    // Step 4b: top 5 most booked packages
    const popularPackages = await db
      .collection("bookings")
      .aggregate([
        {
          $group: {
            _id: "$serviceId",
            serviceName: { $first: "$serviceName" },
            totalBookings: { $sum: 1 },
          },
        },
        { $sort: { totalBookings: -1 } },
        { $limit: 5 },
      ])
      .toArray();

    return sendSuccess(res, {
      totalUsers: totalUsers,
      totalManagers: totalManagers,
      totalCustomers: totalCustomers,
      totalServices: totalServices,
      totalBookings: totalBookings,
      totalRevenue: totalRevenue,
      successfulTransactions: paidBookings.length,
      awaitingPaymentCount: awaitingPaymentCount,
      bookingStatusDistribution: bookingStatusDistribution,
      popularPackages: popularPackages,
    });
  } catch (error) {
    console.error("Admin stats error:", error);
    return sendError(res, "Could not load admin stats. Please try again.", 500);
  }
});

// ------------------------------------------------------------
// GET /api/admin/users?role=manager&search=rahim
// Step 1: Build filter from role and search text
// Step 2: Read users without passwordHash (never send passwords)
// ------------------------------------------------------------
adminRouter.get("/users", async (req, res) => {
  try {
    const db = getDatabase();
    const { role, search } = req.query;

    // Step 1: filter
    const filter = {};

    if (role) {
      filter.role = role;
    }

    if (search) {
      filter.$or = [
        { fullName: { $regex: search, $options: "i" } },
        { email: { $regex: search, $options: "i" } },
      ];
    }

    // Step 2: passwordHash stays in the database, never in the response
    const userList = await db
      .collection("users")
      .find(filter, { projection: { passwordHash: 0 } })
      .sort({ createdAt: -1 })
      .toArray();

    return sendSuccess(res, userList);
  } catch (error) {
    console.error("Admin users error:", error);
    return sendError(res, "Could not load users. Please try again.", 500);
  }
});

// ------------------------------------------------------------
// PATCH /api/admin/users/:id/role   { role: "manager" }
// This is how a customer becomes a Catering Manager.
// Step 1: Check id and role value
// Step 2: Admin cannot change own role (safety)
// Step 3: Update the role
// ------------------------------------------------------------
adminRouter.patch("/users/:id/role", async (req, res) => {
  try {
    const { id } = req.params;
    const { role } = req.body;

    // Step 1: valid id and valid role?
    if (!ObjectId.isValid(id)) {
      return sendError(res, "Invalid user id.", 400);
    }

    const allowedRoles = ["customer", "manager", "admin"];
    if (!allowedRoles.includes(role)) {
      return sendError(res, "Role must be customer, manager, or admin.", 400);
    }

    // Step 2: do not lock yourself out
    if (id === req.user.userId) {
      return sendError(res, "You cannot change your own role.", 400);
    }

    const db = getDatabase();

    // Step 3: update
    const updatedUser = await db
      .collection("users")
      .findOneAndUpdate(
        { _id: new ObjectId(id) },
        { $set: { role: role, updatedAt: new Date() } },
        { returnDocument: "after", projection: { passwordHash: 0 } }
      );

    if (!updatedUser) {
      return sendError(res, "User not found.", 404);
    }

    return sendSuccess(res, updatedUser);
  } catch (error) {
    console.error("Admin change role error:", error);
    return sendError(res, "Could not change role. Please try again.", 500);
  }
});

// ------------------------------------------------------------
// PATCH /api/admin/users/:id/status   { isActive: false }
// Step 1: Check id and isActive value
// Step 2: Admin cannot deactivate own account
// Step 3: Update isActive
// ------------------------------------------------------------
adminRouter.patch("/users/:id/status", async (req, res) => {
  try {
    const { id } = req.params;
    const { isActive } = req.body;

    // Step 1: valid id and true/false value?
    if (!ObjectId.isValid(id)) {
      return sendError(res, "Invalid user id.", 400);
    }

    if (typeof isActive !== "boolean") {
      return sendError(res, "isActive must be true or false.", 400);
    }

    // Step 2: safety
    if (id === req.user.userId) {
      return sendError(res, "You cannot deactivate your own account.", 400);
    }

    const db = getDatabase();

    // Step 3: update
    const updatedUser = await db
      .collection("users")
      .findOneAndUpdate(
        { _id: new ObjectId(id) },
        { $set: { isActive: isActive, updatedAt: new Date() } },
        { returnDocument: "after", projection: { passwordHash: 0 } }
      );

    if (!updatedUser) {
      return sendError(res, "User not found.", 404);
    }

    return sendSuccess(res, updatedUser);
  } catch (error) {
    console.error("Admin user status error:", error);
    return sendError(res, "Could not update user status. Please try again.", 500);
  }
});

// ------------------------------------------------------------
// GET /api/admin/bookings?status=Pending&paymentStatus=Paid
// Step 1: Build filter from query
// Step 2: All bookings, newest first
// ------------------------------------------------------------
adminRouter.get("/bookings", async (req, res) => {
  try {
    const db = getDatabase();
    const { status, paymentStatus } = req.query;

    // Step 1: filter
    const filter = {};
    if (status) {
      filter.bookingStatus = status;
    }
    if (paymentStatus) {
      filter.paymentStatus = paymentStatus;
    }

    // Step 2: read (filter chara pore reconcile, tarpor filter)
    const allBookings = await db
      .collection("bookings")
      .find(status ? { bookingStatus: status } : {})
      .sort({ createdAt: -1 })
      .toArray();
    await reconcileBookings(db, allBookings);
    const bookingList = paymentStatus
      ? allBookings.filter((b) => b.paymentStatus === paymentStatus)
      : allBookings;

    return sendSuccess(res, bookingList);
  } catch (error) {
    console.error("Admin bookings error:", error);
    return sendError(res, "Could not load bookings. Please try again.", 500);
  }
});

// ------------------------------------------------------------
// GET /api/admin/services?search=wedding
// Admin sees every package, including hidden (isAvailable false).
// ------------------------------------------------------------
adminRouter.get("/services", async (req, res) => {
  try {
    const db = getDatabase();
    const { search } = req.query;

    const filter = {};
    if (search) {
      filter.serviceName = { $regex: search, $options: "i" };
    }

    const serviceList = await db
      .collection("services")
      .find(filter)
      .sort({ createdAt: -1 })
      .toArray();

    return sendSuccess(res, serviceList);
  } catch (error) {
    console.error("Admin services error:", error);
    return sendError(res, "Could not load packages. Please try again.", 500);
  }
});

// ------------------------------------------------------------
// PATCH /api/admin/services/:id/visibility   { isAvailable: false }
// Show or hide a package from the public site.
// Old bookings are not changed.
// ------------------------------------------------------------
adminRouter.patch("/services/:id/visibility", async (req, res) => {
  try {
    const { id } = req.params;
    const { isAvailable } = req.body;

    if (!ObjectId.isValid(id)) {
      return sendError(res, "Invalid package id.", 400);
    }

    if (typeof isAvailable !== "boolean") {
      return sendError(res, "isAvailable must be true or false.", 400);
    }

    const db = getDatabase();

    const updatedService = await db
      .collection("services")
      .findOneAndUpdate(
        { _id: new ObjectId(id) },
        { $set: { isAvailable: isAvailable, updatedAt: new Date() } },
        { returnDocument: "after" }
      );

    if (!updatedService) {
      return sendError(res, "Package not found.", 404);
    }

    return sendSuccess(res, updatedService);
  } catch (error) {
    console.error("Admin service visibility error:", error);
    return sendError(res, "Could not update package visibility. Please try again.", 500);
  }
});

// ------------------------------------------------------------
// GET /api/admin/transactions
// All payment records, newest first.
// Empty list until payments.js starts saving transactions.
// ------------------------------------------------------------
adminRouter.get("/transactions", async (req, res) => {
  try {
    const db = getDatabase();

    const transactionList = await db
      .collection("payments")
      .find({})
      .sort({ createdAt: -1 })
      .toArray();

    await reconcilePaymentRecords(db, transactionList);
    return sendSuccess(res, transactionList);
  } catch (error) {
    console.error("Admin transactions error:", error);
    return sendError(res, "Could not load transactions. Please try again.", 500);
  }
});

export default adminRouter;
