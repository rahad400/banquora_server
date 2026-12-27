# BANQUORA Server — Step-by-Step Build Order (12 Commits)

We will build one small piece at a time so every file is easy to read, test, and understand.
Before coding each step, we will review a 3–5 step plan first.

---

## 12-Commit Build Plan

| Commit # | What We Build | Main Files |
| :--- | :--- | :--- |
| **Commit 1** | Project folder structure, placeholder files, and docs | All folders, `.env.example`, `.gitignore`, `README.md`, `docs/*` |
| **Commit 2** | Express server setup, CORS (`localhost:3000` + Vercel, `credentials: true`), health route `GET /`, response helper | `index.js`, `utils/sendResponse.js`, `package.json` |
| **Commit 3** | MongoDB connection to `"banquora"` database | `db.js`, `index.js` |
| **Commit 4** | User register, login, JWT token creation, and `checkLogin` + `checkRole` middleware | `routes/users.js`, `middleware/checkLogin.js`, `middleware/checkRole.js` |
| **Commit 5** | User profile read & update (`GET /api/users/profile`, `PATCH /api/users/profile`) | `routes/users.js` |
| **Commit 6** | Categories CRUD (`GET`, `POST`, `DELETE /api/categories`) | `routes/categories.js` |
| **Commit 7** | Services CRUD + price tier filter (`12/20/32/45`, filter `10-50`) | `routes/services.js` |
| **Commit 8** | Bookings create (`BK-xxxx`, server total = `pricePerPerson * totalGuests`) & list | `routes/bookings.js` |
| **Commit 9** | Booking status flow (`Pending` -> `Confirmed` -> `Preparation` -> `In Progress` -> `Completed`) & cancel only while `Pending` | `routes/bookings.js` |
| **Commit 10** | Stripe payments (ONLY after `Completed`, no advance/partial/manual paid) | `routes/payments.js` |
| **Commit 11** | Customer reviews (`GET`, `POST`, `DELETE /api/reviews`) + Admin stats & role control (`routes/admin.js`) | `routes/reviews.js`, `routes/admin.js` |
| **Commit 12** | Gemini AI Catering Assistant (`POST /api/ai-assistant`) + final testing & Vercel deploy config | `routes/ai.js`, `README.md` |

---

## Reminder Before Every Commit

1. Keep functions short and clear.
2. Use `async/await` with `try/catch` in every route.
3. Test the route before moving to the next commit.
4. Make a clean git commit after each step works.
