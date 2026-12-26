// This file starts the BANQUORA Express server and connects all routes.
// Endpoints: GET / (health check), and mounts all /api/* routes.
// Also sets up CORS (http://localhost:3000 + Vercel domain, credentials: true).

/*
Easy Logic Example (Step by Step):
// Step 1: Load environment variables from .env
// Step 2: Create Express app and add middleware (cors, express.json)
// Step 3: Connect to MongoDB database ("banquora")
// Step 4: Add health check route -> GET / returns { success: true, message: "BANQUORA server is running" }
// Step 5: Connect all route files (/api/packages, /api/bookings, etc.)
// Step 6: Start server on PORT from .env
*/
