# BANQUORA API Endpoints

## How API Responses Work (Simple Rule)

Every API route in BANQUORA returns JSON in one of two simple shapes:

**When it works (Success):**
```json
{
  "success": true,
  "data": {}
}
```

**When something goes wrong (Error):**
```json
{
  "success": false,
  "message": "Clear error message here"
}
```

## CORS Rule

- Allowed origins: `http://localhost:3000` (local dev) and your live Vercel frontend URL (`CLIENT_URL`).
- `credentials: true` is enabled so cookies / auth headers work properly.

---

## All Endpoints Table

| Area | Method | Endpoint | Who Can Call | What It Does |
| :--- | :--- | :--- | :--- | :--- |
| Health | `GET` | `/` | Public | Check if server is running |
| Auth / Users | `POST` | `/api/users/register` | Public | Create new user account |
| Auth / Users | `POST` | `/api/users/login` | Public | Log in and get JWT token |
| Auth / Users | `GET` | `/api/users/profile` | Logged-in user | Get own profile info |
| Auth / Users | `PATCH` | `/api/users/profile` | Logged-in user | Update own name, phone, address |
| Categories | `GET` | `/api/categories` | Public | List all catering categories |
| Categories | `POST` | `/api/categories` | Admin | Add a new category |
| Categories | `DELETE` | `/api/categories/:id` | Admin | Delete a category |
| Packages | `GET` | `/api/packages` | Public | List packages (filter by category, price `10-50`, search) |
| Packages | `GET` | `/api/packages/:id` | Public | Get single package details |
| Packages | `POST` | `/api/packages` | Manager / Admin | Create a new package (price tiers: 12, 20, 32, 45) |
| Packages | `PATCH` | `/api/packages/:id` | Manager / Admin | Update package details |
| Packages | `DELETE` | `/api/packages/:id` | Admin | Delete a package |
| Bookings | `POST` | `/api/bookings` | Customer | Create booking (`BK-xxxx`, server calculates total) |
| Bookings | `GET` | `/api/bookings` | Logged-in user | Customer sees own bookings; Manager/Admin sees all |
| Bookings | `GET` | `/api/bookings/:id` | Logged-in user | Get one booking details |
| Bookings | `PATCH` | `/api/bookings/:id/status` | Manager / Admin | Move status forward step by step |
| Bookings | `PATCH` | `/api/bookings/:id/cancel` | Customer / Admin | Cancel booking (ONLY while `Pending`) |
| Payments | `POST` | `/api/payments/create-intent` | Customer | Start Stripe payment (ONLY when `Completed`) |
| Payments | `POST` | `/api/payments/confirm` | Customer | Save Stripe payment result and mark Paid |
| Payments | `GET` | `/api/payments/my` | Customer | View own payment history |
| Reviews | `GET` | `/api/reviews` | Public | Get reviews (all or by `packageId`) |
| Reviews | `POST` | `/api/reviews` | Customer | Add a review for a package |
| Reviews | `DELETE` | `/api/reviews/:id` | Owner / Admin | Delete a review |
| Admin | `GET` | `/api/admin/stats` | Admin | Dashboard totals (users, bookings, revenue) |
| Admin | `GET` | `/api/admin/users` | Admin | List all users |
| Admin | `PATCH` | `/api/admin/users/:id/role` | Admin | Change user role (`customer` / `manager` / `admin`) |
| AI Assistant | `POST` | `/api/ai-assistant` | Public / Logged-in | Ask Gemini AI for menu & package suggestions |

---

## Important Business Rules for Routes

1. **Price Calculation:** Client sends `packageId` and `totalGuests`. Server looks up `pricePerPerson` from database and calculates `totalAmount = pricePerPerson * totalGuests`.
2. **Price Filter:** Price tiers are USD **12, 20, 32, 45**. Filter range is **10 to 50**.
3. **Booking Status Order:** `Pending` -> `Confirmed` -> `Preparation` -> `In Progress` -> `Completed`.
4. **Cancel Rule:** Only bookings with status `Pending` can be cancelled.
5. **Payment Rule:** Only bookings with status `Completed` can be paid (no advance, no partial, no manual paid).
