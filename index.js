// This file starts the BANQUORA Express server and sets up middleware.
// Endpoints: GET / (health check)

// Step 1: Load environment variables from .env file
import "dotenv/config";

// Step 2: Import required packages and helpers
import express from "express";
import cors from "cors";
import { connectDatabase } from "./db.js";
import { sendSuccess, sendError } from "./utils/sendResponse.js";
import usersRouter from "./routes/users.js";
import servicesRouter from "./routes/services.js";
import bookingsRouter from "./routes/bookings.js";
import categoriesRouter from "./routes/categories.js";
import reviewsRouter from "./routes/reviews.js";
import adminRouter from "./routes/admin.js";
import paymentsRouter from "./routes/payments.js";
import aiRouter from "./routes/ai.js";
import dashboardRouter from "./routes/dashboard.js";

// Step 3: Create the Express app
const app = express();

// Step 4: Set up CORS (allow localhost:3000 and Vercel frontend with credentials)
const allowedOrigins = [
  "http://localhost:3000",
  "https://banquora-phi.vercel.app",
];

if (process.env.CLIENT_URL) {
  allowedOrigins.push(process.env.CLIENT_URL);
}

app.use(
  cors({
    origin: allowedOrigins,
    credentials: true,
  })
);

// Step 5: Allow Express to read JSON request bodies
app.use(express.json());

// Step 6: Health check route (GET /)
app.get("/", async (req, res) => {
  try {
    const serverInfo = {
      message: "BANQUORA server is running",
      status: "ok",
    };

    return sendSuccess(res, serverInfo, 200);
  } catch (error) {
    return sendError(res, "Server health check failed", 500);
  }
});

// Step 7: Connect MongoDB before API routes.
// On Vercel there is no long-running listen() server,
// so each API request first makes sure the database is connected.
app.use("/api", async (req, res, next) => {
  try {
    await connectDatabase();
    next();
  } catch (error) {
    return sendError(res, "Database connection failed", 500);
  }
});

// Step 8: Connect route files
app.use("/api/users", usersRouter);
app.use("/api/services", servicesRouter);
app.use("/api/bookings", bookingsRouter);
app.use("/api/categories", categoriesRouter);
app.use("/api/reviews", reviewsRouter);
app.use("/api/admin", adminRouter);
app.use("/api/payments", paymentsRouter);
app.use("/api/ai", aiRouter);
app.use("/api/dashboard", dashboardRouter);

// Step 9: Start listening only on local computer.
// Vercel uses the exported app directly, so listen() must not run there.
const serverPort = process.env.PORT || 8000;

async function startServer() {
  try {
    await connectDatabase();

    app.listen(serverPort, () => {
      console.log("BANQUORA server is running on port " + serverPort);
    });
  } catch (error) {
    console.error("Server failed to start:", error.message);
    process.exit(1);
  }
}

if (!process.env.VERCEL) {
  startServer();
}

// Step 10: Export app for Vercel serverless deployment
export default app;
