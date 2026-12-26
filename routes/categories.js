// This file handles catering event categories (Wedding, Corporate, Birthday, etc.).
// Endpoints: GET /api/categories, POST /api/categories, DELETE /api/categories/:id

/*
Easy Logic Example (Step by Step):
// Step 1: For GET /api/categories -> fetch all categories from "categories" collection
// Step 2: Return { success: true, data: categoryList }
// Step 3: For POST /api/categories -> check admin role first, then save new category
*/
