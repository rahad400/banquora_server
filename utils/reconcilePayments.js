// Payment reconcile: checkout-e taka kata hoyeche kintu success page-e
// verify call na hole (404 / page bondho) booking Unpaid theke jeto.
// Tai booking/payment list porar age ekhane check hoy:
//   Step 1: payment record Paid thakle booking-e Paid sync
//   Step 2: record Pending thakle gateway-ke jiggesh koro session paid kina
//   Step 3: paid hole record + booking duitai Paid, amount miliye
// Gateway check fail hole list atke jabe na, ager data-i ferot jabe.

import { ObjectId } from "mongodb";

async function getPaymentClient() {
  const secretKey = process.env.STRIPE_SECRET_KEY;
  if (!secretKey) return null;
  const stripeModule = await import("stripe");
  return new stripeModule.default(secretKey);
}

// Ekta booking Paid kore dao (DB + haate thaka object duitai)
async function markBookingPaid(db, booking, transactionId, paidAt) {
  const when = paidAt || new Date();
  await db.collection("bookings").updateOne(
    { _id: booking._id, paymentStatus: { $ne: "Paid" } },
    { $set: { paymentStatus: "Paid", transactionId, paidAt: when, updatedAt: new Date() } }
  );
  booking.paymentStatus = "Paid";
  booking.transactionId = transactionId;
  booking.paidAt = when;
}

// Booking list-er unpaid gula reconcile koro, list-tai ferot dao
export async function reconcileBookings(db, bookings) {
  try {
    const unpaid = bookings.filter(
      (b) => b.paymentStatus !== "Paid" && b.bookingStatus === "Completed"
    );
    if (unpaid.length === 0) return bookings;

    const ids = unpaid.map((b) => String(b._id));
    const records = await db
      .collection("payments")
      .find({ bookingId: { $in: ids }, status: { $in: ["Paid", "Pending"] } })
      .sort({ createdAt: -1 })
      .toArray();
    if (records.length === 0) return bookings;

    let paymentClient = null;
    let clientTried = false;

    for (const booking of unpaid) {
      const own = records.filter((r) => r.bookingId === String(booking._id));

      // Step 1: record already Paid -> booking sync
      const paidRecord = own.find((r) => r.status === "Paid");
      if (paidRecord) {
        await markBookingPaid(db, booking, paidRecord.transactionId, paidRecord.paidAt);
        continue;
      }

      // Step 2: Pending record-er session gateway-te paid kina
      if (!clientTried) {
        clientTried = true;
        paymentClient = await getPaymentClient().catch(() => null);
      }
      if (!paymentClient) continue;

      for (const record of own) {
        try {
          const session = await paymentClient.checkout.sessions.retrieve(record.transactionId);
          if (session.payment_status !== "paid") continue;
          // Amount + booking milte hobe, nahole Paid bosbe na
          if (session.amount_total !== Math.round(booking.totalAmount * 100)) continue;
          const metaBooking = session.metadata ? session.metadata.bookingId : "";
          if (metaBooking && metaBooking !== String(booking._id)) continue;

          // Step 3: record + booking Paid
          const when = new Date();
          await db.collection("payments").updateOne(
            { transactionId: record.transactionId },
            { $set: { status: "Paid", paidAt: when, updatedAt: when } }
          );
          record.status = "Paid";
          record.paidAt = when;
          await markBookingPaid(db, booking, record.transactionId, when);
          break;
        } catch {
          // Ekta session check fail hole porer-ta try hobe
        }
      }
    }
  } catch (error) {
    console.error("Reconcile payments error:", error);
  }
  return bookings;
}

// Payment list-er Pending record gula reconcile koro.
// Booking dhore reconcile korle record-o Paid hoye jay.
export async function reconcilePaymentRecords(db, paymentList) {
  try {
    const pendingIds = [
      ...new Set(
        paymentList
          .filter((p) => p.status === "Pending" && ObjectId.isValid(p.bookingId))
          .map((p) => p.bookingId)
      ),
    ];
    if (pendingIds.length === 0) return paymentList;

    const bookings = await db
      .collection("bookings")
      .find({ _id: { $in: pendingIds.map((id) => new ObjectId(id)) } })
      .toArray();
    await reconcileBookings(db, bookings);

    // Haate thaka list-eo Paid boshao
    const paidByBooking = {};
    for (const booking of bookings) {
      if (booking.paymentStatus === "Paid") paidByBooking[String(booking._id)] = booking;
    }
    for (const payment of paymentList) {
      const booking = paidByBooking[payment.bookingId];
      if (booking && payment.transactionId === booking.transactionId) {
        payment.status = "Paid";
        payment.paidAt = booking.paidAt;
      }
    }
  } catch (error) {
    console.error("Reconcile payment records error:", error);
  }
  return paymentList;
}
