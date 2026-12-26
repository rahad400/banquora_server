// This file connects the server to MongoDB and exports the "banquora" database.
// Used by all route files to read and save data in collections.

// Step 1: Import MongoClient from the mongodb package
import { MongoClient } from "mongodb";

// Step 2: Keep client and database references in simple variables
let mongoClient = null;
let banquoraDatabase = null;

// Step 3: Connect to MongoDB and select the "banquora" database
export async function connectDatabase() {
  try {
    // If already connected, return the existing database
    if (banquoraDatabase) {
      return banquoraDatabase;
    }

    // Read MongoDB connection string from .env
    const mongoUri = process.env.MONGODB_URI;

    if (!mongoUri) {
      throw new Error("MONGODB_URI is missing in .env file");
    }

    // Create MongoClient and connect
    mongoClient = new MongoClient(mongoUri);
    await mongoClient.connect();

    // Select the "banquora" database
    banquoraDatabase = mongoClient.db("banquora");
    console.log("Connected to MongoDB database: banquora");

    return banquoraDatabase;
  } catch (error) {
    console.error("MongoDB connection failed:", error.message);
    throw error;
  }
}

// Step 4: Helper function so route files can get the connected database
export function getDatabase() {
  if (!banquoraDatabase) {
    throw new Error("Database is not connected yet. Call connectDatabase() first.");
  }

  return banquoraDatabase;
}
