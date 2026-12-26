// This middleware checks if the user is logged in by verifying their JWT token.
// Used on protected routes before running the route logic.

/*
Easy Logic Example (Step by Step):
// Step 1: Read token from Authorization header or cookie
// Step 2: If no token, return 401 -> { success: false, message: "Please log in first" }
// Step 3: Verify token using jwt.verify(token, process.env.JWT_SECRET)
// Step 4: Save decoded user info on req.user
// Step 5: Call next() to move to the next function
*/
