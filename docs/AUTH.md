# BANQUORA Authentication & Role Flow

This guide explains how login, JWT tokens, and user roles work in simple words.

---

## 1. How Login & JWT Works (Simple Words)

Think of a **JWT token** like an event entry pass:
1. User sends `email` and `password` to `POST /api/users/login`.
2. Server finds the user in the `users` collection and checks the password.
3. If correct, server creates a signed JWT token containing `{ userId, email, role }` using `JWT_SECRET`.
4. Server sends the token back to the frontend.
5. For every protected request (like booking or profile), the frontend sends that token in the header (`Authorization: Bearer <token>`) or cookie.

**Simple Step-by-Step Example:**
```js
// Step 1: Find user by email
// Step 2: Compare password with saved passwordHash
// Step 3: If wrong, return { success: false, message: "Invalid email or password" }
// Step 4: Create JWT token with { userId, email, role }
// Step 5: Return { success: true, data: { token, user } }
```

---

## 2. How `middleware/checkLogin.js` Works

Before a protected route runs, `checkLogin` checks if the user has a valid pass:
1. Read the token from the request.
2. If there is no token, stop and return `401` (`{ success: false, message: "Please log in first" }`).
3. Verify the token with `JWT_SECRET`.
4. If invalid or expired, stop and return `401` (`{ success: false, message: "Invalid or expired token" }`).
5. Save decoded info in `req.user` and call `next()`.

---

## 3. How `middleware/checkRole.js` Works

BANQUORA has **3 roles**:
- **`customer`** — Browse packages, create bookings, cancel while `Pending`, pay after `Completed`, write reviews.
- **`manager`** — Manage packages, view all bookings, move booking status (`Pending` -> `Confirmed` -> `Preparation` -> `In Progress` -> `Completed`).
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
