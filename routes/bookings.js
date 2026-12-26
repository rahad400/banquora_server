// This file handles customer bookings, status updates, and cancellation.
// Endpoints: POST /api/bookings, GET /api/bookings, GET /api/bookings/:id, PATCH /api/bookings/:id/status, PATCH /api/bookings/:id/cancel

/*
Easy Logic Example (Step by Step):
// Step 1: Get package from database using packageId
// Step 2: Calculate totalAmount = packagePrice * totalGuests on the server
// Step 3: Generate bookingId like "BK-1001" and set bookingStatus = "Pending"
// Step 4: Save booking in "bookings" collection
// Step 5: For cancel -> check if bookingStatus === "Pending"; if not, reject with clear message
*/
