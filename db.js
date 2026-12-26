// This file connects the server to MongoDB and exports the "banquora" database.
// Used by all route files to read and save data in collections.

/*
Easy Logic Example (Step by Step):
// Step 1: Read MONGODB_URI from process.env
// Step 2: Create MongoClient with MONGODB_URI
// Step 3: Write connectDatabase() function using async/await and try/catch
// Step 4: Select database named "banquora" -> database = client.db("banquora")
// Step 5: Export connectDatabase and getDatabase helper functions
*/
