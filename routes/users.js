// This file handles user registration, login, and user profile routes.
// Endpoints: POST /api/users/register, POST /api/users/login

import express from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { getDatabase } from "../db.js";
import { sendSuccess, sendError } from "../utils/sendResponse.js";

const usersRouter = express.Router();

// Helper 1: Create a signed JWT token for a user
function createAuthToken(userData) {
  const jwtSecret = process.env.JWT_SECRET;

  if (!jwtSecret) {
    throw new Error("JWT_SECRET is missing in .env file");
  }

  const tokenPayload = {
    userId: userData._id.toString(),
    email: userData.email,
    role: userData.role,
  };

  return jwt.sign(tokenPayload, jwtSecret, { expiresIn: "7d" });
}

// Helper 2: Remove passwordHash before sending user data to frontend
function buildSafeUser(userData) {
  return {
    _id: userData._id,
    fullName: userData.fullName,
    email: userData.email,
    role: userData.role,
    phone: userData.phone || "",
    address: userData.address || "",
    createdAt: userData.createdAt,
  };
}

// Route 1: Register a new user -> POST /api/users/register
usersRouter.post("/register", async (req, res) => {
  try {
    // Step 1: Read user inputs from request body
    const { fullName, email, password, phone, address } = req.body;

    if (!fullName || !email || !password) {
      return sendError(res, "Full name, email, and password are required", 400);
    }

    if (password.length < 6) {
      return sendError(res, "Password must be at least 6 characters", 400);
    }

    // Step 2: Clean email and check if user already exists
    const cleanEmail = email.trim().toLowerCase();
    const database = getDatabase();
    const usersCollection = database.collection("users");

    const existingUser = await usersCollection.findOne({ email: cleanEmail });

    if (existingUser) {
      return sendError(res, "An account with this email already exists", 409);
    }

    // Step 3: Hash the password safely
    const passwordHash = await bcrypt.hash(password, 10);

    // Step 4: Create new user object with default role "customer"
    const newUser = {
      fullName: fullName.trim(),
      email: cleanEmail,
      passwordHash: passwordHash,
      role: "customer",
      phone: phone ? phone.trim() : "",
      address: address ? address.trim() : "",
      createdAt: new Date(),
    };

    const insertResult = await usersCollection.insertOne(newUser);
    const savedUser = {
      ...newUser,
      _id: insertResult.insertedId,
    };

    // Step 5: Create JWT token and send safe user response
    const jwtToken = createAuthToken(savedUser);
    const safeUser = buildSafeUser(savedUser);

    return sendSuccess(res, { token: jwtToken, user: safeUser }, 201);
  } catch (error) {
    return sendError(res, "Registration failed: " + error.message, 500);
  }
});

// Route 2: Log in an existing user -> POST /api/users/login
usersRouter.post("/login", async (req, res) => {
  try {
    // Step 1: Read email and password from request body
    const { email, password } = req.body;

    if (!email || !password) {
      return sendError(res, "Email and password are required", 400);
    }

    // Step 2: Find user by email in database
    const cleanEmail = email.trim().toLowerCase();
    const database = getDatabase();
    const usersCollection = database.collection("users");

    const foundUser = await usersCollection.findOne({ email: cleanEmail });

    if (!foundUser) {
      return sendError(res, "Invalid email or password", 401);
    }

    // Step 3: Compare password with saved passwordHash
    const isPasswordCorrect = await bcrypt.compare(
      password,
      foundUser.passwordHash
    );

    if (!isPasswordCorrect) {
      return sendError(res, "Invalid email or password", 401);
    }

    // Step 4: Create JWT token and send safe user response
    const jwtToken = createAuthToken(foundUser);
    const safeUser = buildSafeUser(foundUser);

    return sendSuccess(res, { token: jwtToken, user: safeUser }, 200);
  } catch (error) {
    return sendError(res, "Login failed: " + error.message, 500);
  }
});

export default usersRouter;
