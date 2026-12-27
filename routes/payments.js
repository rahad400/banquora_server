// This file handles payment AFTER the event is completed.
// Assignment rules:
//   - Pay only after manager marks the booking Completed
//   - Full amount in one payment. No advance, no partial payment
//   - Amount always comes from the booking in the database,
//     never from the frontend
//   - Nobody can mark Paid by hand. Paid is set only after
//     this server verifies the payment with the gateway
//
// Endpoints:
//   POST /api/payments/create-checkout-session -> customer starts payment
//   POST /api/payments/verify                  -> server verifies payment
//   GET  /api/payments/my                      -> customer payment history
//   GET  /api/payments/manager                 -> manager received payments
//
// Secret key: STRIPE_SECRET_KEY in server .env (never in frontend/chat)

import express from "express";
import { ObjectId } from "mongodb";
import { getDatabase } from "../db.js";
import { checkLogin } from "../middleware/checkLogin.js";
import { checkRole } from "../middleware/checkRole.js";
import { sendSuccess, sendError } from "../utils/sendResponse.js";
import { reconcileBookings, reconcilePaymentRecords } from "../utils/reconcilePayments.js";

const paymentsRouter = express.Router();

// Live website address. Payment seshe customer ekhanei fire asbe.
const LIVE_CLIENT_URL = "https://banquora-phi.vercel.app";
const LOCAL_CLIENT_URL = "http://localhost:3000";

// Step helper: payment success/cancel URL-er jonno thik website address nao.
// CLIENT_URL env-e vul address (localhost / onno domain / seshe slash)
// thakle payment seshe 404 ashto, tai ekhane check kore thik kora hoy.
function getClientUrl(req) {
  // Step 1: frontend jekhan theke call koreche, seta amader site hole setai nao
  const requestOrigin = req.headers.origin;
  if (requestOrigin === LIVE_CLIENT_URL || requestOrigin === LOCAL_CLIENT_URL) {
    return requestOrigin;
  }

  // Step 2: env address check koro, sesher slash bad dao
  const envUrl = (process.env.CLIENT_URL || "").trim().replace(/\/+$/, "");
  const isProduction = Boolean(process.env.VERCEL) || process.env.NODE_ENV === "production";

  if (envUrl) {
    try {
      const parsedUrl = new URL(envUrl);
      const isLocalAddress =
        parsedUrl.hostname === "localhost" || parsedUrl.hostname === "127.0.0.1";
      // Production-e localhost ba vul domain thakle live site use koro
      if (isProduction && (isLocalAddress || parsedUrl.hostname === "banquora.vercel.app")) {
        return LIVE_CLIENT_URL;
      }
      return parsedUrl.origin;
    } catch {
      // Env address vul format hole niche fallback-e jabe
    }
  }

  // Step 3: env na thakle production-e live, local-e localhost
  return isProduction ? LIVE_CLIENT_URL : LOCAL_CLIENT_URL;
}

// Step helper: create the payment client only when a payment starts.
// This way the server still runs before the secret key is added.
async function getPaymentClient() {
  const secretKey = process.env.STRIPE_SECRET_KEY;

  if (!secretKey) {
    return null;
  }

  const stripeModule = await import("stripe");
  const Stripe = stripeModule.default;
  return new Stripe(secretKey);
}

// ------------------------------------------------------------
// POST /api/payments/create-checkout-session  (customer only)
// Frontend sends: { bookingId }
// Step 1: Find the booking, check it is this customer's booking
// Step 2: Booking must be Completed and not Paid yet
// Step 3: Create a checkout session with the database amount
// Step 4: Save a Pending payment record, send the checkout URL
// ------------------------------------------------------------
paymentsRouter.post(
  "/create-checkout-session",
  checkLogin,
  checkRole(["customer"]),
  async (req, res) => {
    try {
      const { bookingId } = req.body;

      if (!bookingId || !ObjectId.isValid(bookingId)) {
        return sendError(res, "Valid bookingId is required.", 400);
      }

      const db = getDatabase();

      // Step 1: find booking + owner check
      const booking = await db
        .collection("bookings")
        .findOne({ _id: new ObjectId(bookingId) });

      if (!booking) {
        return sendError(res, "Booking not found.", 404);
      }

      if (booking.customerId !== req.user.userId) {
        return sendError(res, "You can pay only for your own booking.", 403);
      }

      // Step 2: pay-after-completion rule + duplicate payment block
      if (booking.bookingStatus !== "Completed") {
        return sendError(
          res,
          "Payment is available only after the event is completed.",
          400
        );
      }

      // Taka kata hoye thakle age Paid sync, tarpor duplicate block
      await reconcileBookings(db, [booking]);

      if (booking.paymentStatus === "Paid") {
        return sendError(res, "This booking is already paid.", 409);
      }

      // Ekbar-i pay: payment record-e Paid thakleo notun checkout hobe na.
      // Booking-e Paid bosano baki thakle ekhane sync kore block koro.
      const paidRecord = await db
        .collection("payments")
        .findOne({ bookingId: bookingId, status: "Paid" });
      if (paidRecord) {
        await db.collection("bookings").updateOne(
          { _id: new ObjectId(bookingId), paymentStatus: { $ne: "Paid" } },
          {
            $set: {
              paymentStatus: "Paid",
              transactionId: paidRecord.transactionId,
              paidAt: paidRecord.paidAt || new Date(),
              updatedAt: new Date(),
            },
          }
        );
        return sendError(res, "This booking is already paid.", 409);
      }

      const paymentClient = await getPaymentClient();
      if (!paymentClient) {
        return sendError(
          res,
          "Payment is not configured yet. Please contact support.",
          500
        );
      }

      // Double click / duita tab: ager checkout session open thakle
      // notun session na baniye oitai ferot dao. Tai ek booking-e
      // ek somoye ekta-i payable checkout thakbe.
      const pendingRecord = await db
        .collection("payments")
        .find({ bookingId: bookingId, status: "Pending" })
        .sort({ createdAt: -1 })
        .limit(1)
        .next();
      if (pendingRecord) {
        try {
          const oldSession = await paymentClient.checkout.sessions.retrieve(
            pendingRecord.transactionId
          );
          if (oldSession.payment_status === "paid") {
            return sendError(
              res,
              "Payment already completed. Please refresh to see Paid status.",
              409
            );
          }
          if (oldSession.status === "open" && oldSession.url) {
            return sendSuccess(res, {
              checkoutUrl: oldSession.url,
              transactionId: oldSession.id,
              amount: booking.totalAmount,
            });
          }
          // Expired session ar use hobe na, record bondho kore notun hobe.
          await db.collection("payments").updateOne(
            { transactionId: pendingRecord.transactionId },
            { $set: { status: "Expired", updatedAt: new Date() } }
          );
        } catch {
          // Purono session check na hole niche notun session hobe.
        }
      }

      // Step 3: amount from database booking only.
      // Gateway wants cents, so $320 becomes 32000.
      const clientUrl = getClientUrl(req);
      const amountInCents = Math.round(booking.totalAmount * 100);

      const attemptCount = await db
        .collection("payments")
        .countDocuments({ bookingId: bookingId });
      const session = await paymentClient.checkout.sessions.create(
        {
          mode: "payment",
          line_items: [
            {
              price_data: {
                currency: "usd",
                product_data: {
                  name: booking.serviceName || "BANQUORA Catering",
                  description:
                    "Full payment for completed catering event " +
                    (booking.bookingId || ""),
                },
                unit_amount: amountInCents,
              },
              quantity: 1,
            },
          ],
          customer_email: req.user.email,
          metadata: {
            bookingId: bookingId,
            customerId: req.user.userId,
          },
          success_url:
            clientUrl +
            "/dashboard/customer/payments/success?session_id={CHECKOUT_SESSION_ID}",
          cancel_url: clientUrl + "/dashboard/customer/payments/cancel",
        },
        {
          // Same booking + same attempt-e double request ashle
          // gateway ekta-i session dibe, duita payment hobe na.
          idempotencyKey:
            "banquora-booking-" + bookingId + "-attempt-" + attemptCount,
        }
      );

      // Step 4: save Pending record. transactionId = session id (unique)
      const paymentRecord = {
        transactionId: session.id,
        bookingId: bookingId,
        bookingCode: booking.bookingId || "",
        serviceId: booking.serviceId,
        serviceName: booking.serviceName,
        customerId: req.user.userId,
        customerEmail: req.user.email,
        managerId: booking.managerId || "",
        managerEmail: booking.managerEmail || "",
        amount: booking.totalAmount,
        currency: "usd",
        status: "Pending",
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      // Double request-e same session ashle record ekta-i thakbe.
      await db
        .collection("payments")
        .updateOne(
          { transactionId: session.id },
          { $setOnInsert: paymentRecord },
          { upsert: true }
        );

      return sendSuccess(res, {
        checkoutUrl: session.url,
        transactionId: session.id,
        amount: booking.totalAmount,
      });
    } catch (error) {
      console.error("Create checkout session error:", error);
      return sendError(res, "Could not start payment. Please try again.", 500);
    }
  }
);

// ------------------------------------------------------------
// POST /api/payments/verify  (customer only)
// Frontend sends: { sessionId } after returning from checkout.
// Step 1: Ask the gateway directly: was this session paid?
// Step 2: Check booking owner and amount match the database
// Step 3: Mark payment record Paid + booking Paid (once only)
// ------------------------------------------------------------
paymentsRouter.post("/verify", checkLogin, checkRole(["customer"]), async (req, res) => {
  try {
    const { sessionId } = req.body;

    if (!sessionId) {
      return sendError(res, "sessionId is required.", 400);
    }

    const paymentClient = await getPaymentClient();
    if (!paymentClient) {
      return sendError(
        res,
        "Payment is not configured yet. Please contact support.",
        500
      );
    }

    const db = getDatabase();

    // Step 1: verify with the gateway, never trust the frontend
    const session = await paymentClient.checkout.sessions.retrieve(sessionId);

    if (session.payment_status !== "paid") {
      return sendError(res, "Payment is not completed yet.", 400);
    }

    const bookingId = session.metadata ? session.metadata.bookingId : "";

    if (!bookingId || !ObjectId.isValid(bookingId)) {
      return sendError(res, "Payment booking not found.", 400);
    }

    const booking = await db
      .collection("bookings")
      .findOne({ _id: new ObjectId(bookingId) });

    if (!booking) {
      return sendError(res, "Booking not found.", 404);
    }

    // Step 2: owner + amount check
    if (booking.customerId !== req.user.userId) {
      return sendError(res, "This payment belongs to another customer.", 403);
    }

    const expectedCents = Math.round(booking.totalAmount * 100);
    if (session.amount_total !== expectedCents) {
      return sendError(res, "Payment amount does not match the booking.", 400);
    }

    // Success page-e dekhanor details (customer name, BK, package, total, email)
    const receipt = {
      bookingId: bookingId,
      bookingCode: booking.bookingId || "",
      packageName: booking.serviceName || "BANQUORA Catering",
      customerName: booking.customerName || req.user.name || "BANQUORA Customer",
      customerEmail: booking.customerEmail || req.user.email,
      paymentStatus: "Paid",
      amount: booking.totalAmount,
      transactionId: sessionId,
    };

    // Already verified before? Return success, change nothing twice.
    if (booking.paymentStatus === "Paid") {
      return sendSuccess(res, {
        message: "Payment already verified.",
        ...receipt,
      });
    }

    // Step 3: ekbar-i Paid bosbe. Duita verify ek sathe ashle
    // prothom-ta-i booking update korbe, dwitiyo-ta already verified pabe.
    const bookingUpdate = await db.collection("bookings").updateOne(
      { _id: new ObjectId(bookingId), paymentStatus: { $ne: "Paid" } },
      {
        $set: {
          paymentStatus: "Paid",
          transactionId: sessionId,
          paidAt: new Date(),
          updatedAt: new Date(),
        },
      }
    );

    if (bookingUpdate.modifiedCount === 0) {
      return sendSuccess(res, {
        message: "Payment already verified.",
        ...receipt,
      });
    }

    await db.collection("payments").updateOne(
      { transactionId: sessionId },
      {
        $set: {
          status: "Paid",
          paidAt: new Date(),
          updatedAt: new Date(),
        },
        $setOnInsert: {
          bookingId: bookingId,
          bookingCode: booking.bookingId || "",
          serviceId: booking.serviceId,
          serviceName: booking.serviceName,
          customerId: req.user.userId,
          customerEmail: req.user.email,
          managerId: booking.managerId || "",
          managerEmail: booking.managerEmail || "",
          amount: booking.totalAmount,
          currency: "usd",
          createdAt: new Date(),
        },
      },
      { upsert: true }
    );

    return sendSuccess(res, {
      message: "Payment verified successfully.",
      ...receipt,
    });
  } catch (error) {
    console.error("Verify payment error:", error);
    return sendError(res, "Could not verify payment. Please try again.", 500);
  }
});

// ------------------------------------------------------------
// GET /api/payments/my  (customer only)
// Customer payment history, newest first.
// ------------------------------------------------------------
paymentsRouter.get("/my", checkLogin, checkRole(["customer"]), async (req, res) => {
  try {
    const db = getDatabase();

    const paymentList = await db
      .collection("payments")
      .find({ customerId: req.user.userId })
      .sort({ createdAt: -1 })
      .toArray();

    await reconcilePaymentRecords(db, paymentList);
    return sendSuccess(res, paymentList);
  } catch (error) {
    console.error("My payments error:", error);
    return sendError(res, "Could not load payments. Please try again.", 500);
  }
});

// ------------------------------------------------------------
// GET /api/payments/manager  (manager only)
// Payments for this manager's packages, newest first.
// ------------------------------------------------------------
paymentsRouter.get(
  "/manager",
  checkLogin,
  checkRole(["manager"]),
  async (req, res) => {
    try {
      const db = getDatabase();

      const paymentList = await db
        .collection("payments")
        .find({ managerId: req.user.userId })
        .sort({ createdAt: -1 })
        .toArray();

      await reconcilePaymentRecords(db, paymentList);

      // Total received = sum of Paid payments only
      let totalReceived = 0;
      for (const payment of paymentList) {
        if (payment.status === "Paid") {
          totalReceived = totalReceived + (payment.amount || 0);
        }
      }

      return sendSuccess(res, {
        payments: paymentList,
        totalReceived: totalReceived,
      });
    } catch (error) {
      console.error("Manager payments error:", error);
      return sendError(res, "Could not load payments. Please try again.", 500);
    }
  }
);

export default paymentsRouter;
