// This file handles user profile reading and updating (and auth/login sync if needed).
// Endpoints: GET /api/users/profile, PATCH /api/users/profile, POST /api/users/register, POST /api/users/login

/*
Easy Logic Example (Step by Step):
// Step 1: For GET /api/users/profile -> read userId from req.user (set by checkLogin)
// Step 2: Find user in "users" collection (hide password field)
// Step 3: If user not found, return { success: false, message: "User not found" }
// Step 4: Return { success: true, data: userProfile }
*/
