# BANQUORA Server (CaterPro Catering Platform)

Simple backend server for **BANQUORA** (Assignment 10 — CaterPro catering platform).
Built with **Express**, **MongoDB**, and **JWT**.

## Folder Structure (One File = One Job)

- `index.js` — Starts the Express server, sets up CORS, and connects all routes.
- `db.js` — Connects to MongoDB and gives access to the `banquora` database.
- `routes/` — One file per feature (services, bookings, payments, users, reviews, categories, admin, ai).
- `middleware/` — Checks login token (`checkLogin.js`) and user role (`checkRole.js`).
- `utils/` — Small helper functions like sending clean responses (`sendResponse.js`).
- `docs/` — Simple guides for APIs, database collections, auth flow, and build order.

## Core Business Rules

1. **Booking Flow:** `Pending` -> `Confirmed` -> `Preparation` -> `In Progress` -> `Completed`.
   - A booking can be cancelled **only** while its status is `Pending`.
2. **Payment Rule:** Payment is allowed **ONLY after** booking status is `Completed`.
   - No advance payment, no partial payment, and no manual paid status.
3. **Price & Total Calculation:**
   - `totalAmount = pricePerPerson * totalGuests` (always calculated on the server, never trusted from client).
   - Price tiers: USD **12**, **20**, **32**, **45** per person. Filter range: **10–50**.
4. **Booking ID & Response Shape:**
   - Booking ID format: `BK-xxxx` (for example: `BK-1001`).
   - Success response: `{ success: true, data: ... }`
   - Error response: `{ success: false, message: "..." }`
5. **CORS:** Allows `http://localhost:3000` and the live Vercel frontend domain, with `credentials: true`.

## How to Run (After Setup)

1. Copy `.env.example` to `.env` and fill in your real values.
2. Install packages:
   ```bash
   npm install
   ```
3. Start the server:
   ```bash
   node index.js
   ```
4. Open `http://localhost:5000/` in your browser to check the health route.

## Documentation

- [API Endpoints](docs/API.md)
- [Database Collections](docs/DATABASE.md)
- [Authentication & Roles](docs/AUTH.md)
- [Step-by-Step Build Order](docs/BUILD_ORDER.md)
