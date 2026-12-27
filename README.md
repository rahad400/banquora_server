# BANQUORA Server

Backend API for **BANQUORA** — a premium catering service management platform.
This is the server side of **Assignment 10 (CAT_0015, CaterPro Catering Platform)**,
built for a worldwide audience with USD pricing.

- Live client: https://banquora-phi.vercel.app
- Client repo: https://github.com/rahad400/banquora
- Server repo: https://github.com/rahad400/banquora_server
- Server live URL: not deployed yet (runs locally on port 8000)

## Tech Stack

- Node.js + Express 5
- MongoDB (official driver, database name: `banquora`)
- JWT authentication with role-based access (Admin, Catering Manager, Customer)
- bcryptjs for password hashing
- Stripe for card payment (test mode)
- Google Gemini API for the AI catering assistant

## Key Features

- Register / login with JWT; new users are Customers by default
- Admin promotes a customer to Catering Manager (no role selector on register)
- Catering package CRUD with menu items inside each package
- Package search, category filter, and price filter (USD 10–50)
- Booking with server-calculated total: `pricePerPerson × totalGuests`
- Booking workflow: `Pending → Confirmed → Preparation → In Progress → Completed`
- **Pay after service completion only** — full amount in one payment,
  no quotation, no negotiation, no advance, no partial payment,
  and nobody can mark a booking Paid by hand
- Payment verification on the server before a booking becomes Paid
- Reviews only after a completed event, one review per booking
- Category management by admin
- Admin dashboard stats, user management, all bookings and transactions
- AI catering assistant that recommends only real packages from the database

## Folder Structure (One File = One Job)

- `index.js` — starts the server, sets CORS, connects all routes
- `db.js` — MongoDB connection, selects the `banquora` database
- `routes/users.js` — register and login
- `routes/services.js` — catering packages
- `routes/bookings.js` — bookings and status workflow
- `routes/payments.js` — checkout session, payment verification, history
- `routes/categories.js` — event categories
- `routes/reviews.js` — customer reviews
- `routes/admin.js` — admin stats, users, bookings, transactions
- `routes/ai.js` — AI catering assistant
- `routes/dashboard.js` — customer/manager dashboard stats and profile
- `middleware/checkLogin.js` — verifies the JWT token
- `middleware/checkRole.js` — allows only the given roles
- `utils/sendResponse.js` — consistent success/error JSON responses
- `docs/` — API, database, auth, and build-order guides

## API Endpoints

All responses use one shape:

```json
{ "success": true, "data": {} }
{ "success": false, "message": "Error message" }
```

Protected routes need this header:

```text
Authorization: Bearer <token>
```

### Users

| Method | Endpoint | Access | Purpose |
| --- | --- | --- | --- |
| POST | `/api/users/register` | Public | Create account (default role: customer) |
| POST | `/api/users/login` | Public | Login and receive JWT token |

### Services (Catering Packages)

| Method | Endpoint | Access | Purpose |
| --- | --- | --- | --- |
| GET | `/api/services` | Public | List packages with search, category, price filter |
| GET | `/api/services/:id` | Public | Package details with menu items |
| POST | `/api/services` | Manager, Admin | Create package ($12 / $20 / $32 / $45 per person) |
| PATCH | `/api/services/:id` | Manager, Admin | Update package |
| DELETE | `/api/services/:id` | Admin | Delete package |

### Bookings

| Method | Endpoint | Access | Purpose |
| --- | --- | --- | --- |
| POST | `/api/bookings` | Customer | Book a package (total calculated on server) |
| GET | `/api/bookings` | Login | Customer: own, Manager: own packages, Admin: all |
| GET | `/api/bookings/:id` | Login | Booking details (owner, manager, or admin) |
| PATCH | `/api/bookings/:id/status` | Manager, Admin | Move booking through the workflow |
| PATCH | `/api/bookings/:id/cancel` | Customer | Cancel while status is Pending |

### Payments

| Method | Endpoint | Access | Purpose |
| --- | --- | --- | --- |
| POST | `/api/payments/create-checkout-session` | Customer | Start payment for a Completed booking |
| POST | `/api/payments/verify` | Customer | Verify payment on the server, then mark Paid |
| GET | `/api/payments/my` | Customer | Own payment history |
| GET | `/api/payments/manager` | Manager | Received payments and total |

### Categories, Reviews, Admin, AI

| Method | Endpoint | Access | Purpose |
| --- | --- | --- | --- |
| GET | `/api/categories` | Public | Category list |
| POST / PATCH / DELETE | `/api/categories` | Admin | Category management |
| GET | `/api/reviews?serviceId=` | Public | Package reviews and average rating |
| POST | `/api/reviews` | Customer | Review a completed booking |
| GET | `/api/admin/stats` | Admin | Dashboard numbers and popular packages |
| GET | `/api/admin/users` | Admin | All users with role/search filter |
| PATCH | `/api/admin/users/:id/role` | Admin | Change user role |
| GET | `/api/admin/bookings` | Admin | All bookings with filters |
| GET | `/api/admin/transactions` | Admin | All payment records |
| POST | `/api/ai/chat` | Public | AI assistant package recommendations |
| GET | `/api/dashboard/customer` | Customer | Customer stats and recent bookings |
| GET | `/api/dashboard/manager` | Manager | Manager stats and monthly revenue |
| GET / PATCH | `/api/dashboard/profile` | Login | View and update own profile |

## Business Rules

1. Booking total is always calculated on the server from the database price.
   The frontend cannot change the price or total.
2. Price tiers are USD **12, 20, 32, 45** per person. Price filter range: **10–50**.
3. Booking status moves step by step with no skipping:
   `Pending → Confirmed → Preparation → In Progress → Completed`
   (a Pending booking can also be `Rejected` by the manager or `Cancelled` by the customer).
4. When a booking becomes Completed and is not paid,
   its payment status is `Awaiting Payment`.
5. Payment is allowed only after Completed, for the full amount, in one transaction.
   Duplicate payment is blocked, and Paid is set only after server verification.
6. A review is allowed only after the event is Completed, one review per booking.
7. The AI assistant recommends only real database packages and never invents
   a price or availability. If Gemini is unavailable, it answers from the database.

## Environment Variables

Copy `.env.example` to `.env` and fill in your own values.
Never commit `.env` or share secret values.

```text
PORT=
MONGODB_URI=
BETTER_AUTH_URL=https://banquora-phi.vercel.app
CLIENT_URL=
GEMINI_API_KEY=
STRIPE_SECRET_KEY=
```

- `PORT` — server port (default 8000)
- `MONGODB_URI` — MongoDB Atlas connection string
- `BETTER_AUTH_URL` — frontend URL; server verifies Better Auth JWT via its JWKS public key (no JWT_SECRET needed)
- `CLIENT_URL` — frontend URL for CORS and payment return pages
- `GEMINI_API_KEY` — Google Gemini key for the AI assistant (server only)
- `STRIPE_SECRET_KEY` — Stripe test secret key (server only)

## How to Run Locally

```bash
npm install
npm start
```

Then open `http://localhost:8000/` — you should see:

```json
{ "success": true, "data": { "message": "BANQUORA server is running", "status": "ok" } }
```

## NPM Packages

- `express` — web server and routing
- `mongodb` — database driver
- `cors` — allow the frontend to call this API
- `dotenv` — read `.env` values
- `jsonwebtoken` — create and verify login tokens
- `bcryptjs` — hash passwords
- `stripe` — card payment checkout and verification

## Documentation

- [API Endpoints](docs/API.md)
- [Database Collections](docs/DATABASE.md)
- [Authentication and Roles](docs/AUTH.md)
- [Step-by-Step Build Order](docs/BUILD_ORDER.md)
