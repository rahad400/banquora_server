// This file handles catering packages (view, filter, create, update, delete).
// Endpoints: GET /api/packages, GET /api/packages/:id, POST /api/packages, PATCH /api/packages/:id, DELETE /api/packages/:id

/*
Easy Logic Example (Step by Step):
// Step 1: Read query filters (category, minPrice, maxPrice from 10-50, search)
// Step 2: Build simple MongoDB filter object using if statements
// Step 3: Fetch matching packages from "packages" collection
// Step 4: Return { success: true, data: packageList }
// Step 5: If error happens in catch, return { success: false, message: "..." }
*/
