// This middleware checks if the logged-in user has the required role.
// Roles supported: customer, manager, admin.

/*
Easy Logic Example (Step by Step):
// Step 1: Receive allowed roles (example: ["admin"] or ["manager", "admin"])
// Step 2: Check req.user.role (set earlier by checkLogin)
// Step 3: If user role is not in allowedRoles, return 403 -> { success: false, message: "Access denied" }
// Step 4: If role matches, call next()
*/
