// This file handles admin-only dashboard stats and user role management.
// Endpoints: GET /api/admin/stats, GET /api/admin/users, PATCH /api/admin/users/:id/role

/*
Easy Logic Example (Step by Step):
// Step 1: Protect all routes with checkLogin and checkRole(["admin"])
// Step 2: For GET /api/admin/stats -> count total users, services, bookings, and paid revenue
// Step 3: For PATCH /api/admin/users/:id/role -> check valid role ("customer", "manager", "admin")
// Step 4: Update user role in "users" collection and return { success: true, data: updatedUser }
*/
