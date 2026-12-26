// This file handles customer reviews for catering packages.
// Endpoints: GET /api/reviews, POST /api/reviews, DELETE /api/reviews/:id

/*
Easy Logic Example (Step by Step):
// Step 1: Read packageId, rating (1-5), and comment from req.body
// Step 2: Check if rating is valid (between 1 and 5)
// Step 3: Attach logged-in user name and email from req.user
// Step 4: Save review in "reviews" collection
// Step 5: Return { success: true, data: savedReview }
*/
