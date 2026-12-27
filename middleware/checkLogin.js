// This middleware checks if the user is logged in by verifying their JWT token.
// Used on protected routes before running the route logic.

import jwt from "jsonwebtoken";
import { sendError } from "../utils/sendResponse.js";

// Step 1: Verify JWT token from the Authorization header
export function checkLogin(req, res, next) {
  try {
    // Step 2: Read Authorization header (format: "Bearer <token>")
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return sendError(res, "Please log in first", 401);
    }

    // Step 3: Extract the token string after "Bearer "
    const token = authHeader.split(" ")[1];

    if (!token) {
      return sendError(res, "Please log in first", 401);
    }

    // Step 4: Verify token using JWT_SECRET from .env
    const jwtSecret = process.env.JWT_SECRET;

    if (!jwtSecret) {
      return sendError(res, "Server JWT_SECRET is not configured", 500);
    }

    const decodedUser = jwt.verify(token, jwtSecret);

    // Step 5: Save decoded user info on req.user and continue
    req.user = decodedUser;
    return next();
  } catch (error) {
    return sendError(res, "Invalid or expired token. Please log in again", 401);
  }
}
