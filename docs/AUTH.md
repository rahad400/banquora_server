# BANQUORA Authentication & Role Flow

This guide explains how login, JWT tokens, and user roles work in simple words.

---

## 1. How Login & JWT Works (Simple Words)

Think of a **JWT token** like an event entry pass:
1. User logs in with Better Auth on the frontend.
2. Frontend asks Better Auth for a JWT (`GET /api/auth/token`) containing `{ sub, email, name, role }`.
3. Better Auth signs the token with its own private key.
4. Frontend saves the token in the browser.
5. For every protected request (like booking or profile), the frontend sends that token in the header (`Authorization: Bearer <token>`) or cookie.

**Simple Step-by-Step Example:**
```js
// Step 1: Better Auth login on frontend
// Step 2: Frontend gets JWT from /api/auth/token
// Step 3: Frontend saves token as banquora_token
```

---

## 2. How `middleware/checkLogin.js` Works

Before a protected route runs, `checkLogin` checks if the user has a valid pass:
1. Read the token from the request.
2. If there is no token, stop and return `401` (`{ success: false, message: "Please log in first" }`).
3. Verify the token with Better Auth JWKS public key (`/api/auth/jwks`) using `jose`. No `JWT_SECRET` needed.
4. If invalid or expired, stop and return `401` (`{ success: false, message: "Invalid or expired token" }`).
5. Save decoded info in `req.user` and call `next()`.

---

## 3. How `middleware/checkRole.js` Works

BANQUORA has **3 roles**:
- **`customer`** — Browse services, create bookings, cancel while `Pending`, pay after `Completed`, write reviews.
- **`manager`** — Manage services, view all bookings, move booking status (`Pending` -> `Confirmed` -> `Preparation` -> `In Progress` -> `Completed`).
- **`admin`** — Everything manager can do + manage categories, view dashboard stats, change user roles.

**Simple Step-by-Step Example:**
```js
// Example route usage:
// router.get("/stats", checkLogin, checkRole(["admin"]), getAdminStats);

// Inside checkRole(allowedRoles):
// Step 1: Read userRole = req.user.role
// Step 2: Check if allowedRoles includes userRole
// Step 3: If not, return 403 { success: false, message: "You do not have permission" }
// Step 4: If yes, call next()
```
