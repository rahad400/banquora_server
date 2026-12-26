// This file handles Stripe payments for completed bookings.
// Endpoints: POST /api/payments/create-intent, POST /api/payments/confirm, GET /api/payments/my

/*
Easy Logic Example (Step by Step):
// Step 1: Find booking from database using bookingId
// Step 2: Check if bookingStatus === "Completed" (payment ONLY after Completed!)
// Step 3: Check if booking is not already paid (no advance/partial/manual paid)
// Step 4: Create Stripe payment intent using server totalAmount
// Step 5: Save payment record and mark booking paymentStatus = "Paid" after Stripe confirms
*/
