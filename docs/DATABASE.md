# BANQUORA Database Design (MongoDB)

**Database Name:** `banquora`

Each feature has its own clean MongoDB collection. Below is a simple explanation of every collection and its fields.

---

## 1. `users` Collection
Stores all registered accounts (customers, managers, admins).

```json
{
  "_id": "ObjectId",
  "fullName": "Rahim Ahmed",
  "email": "rahim@example.com",
  "passwordHash": "hashed_password_here",
  "role": "customer",
  "phone": "01700000000",
  "address": "Dhaka, Bangladesh",
  "createdAt": "2026-12-26T10:00:00.000Z"
}
```
- `role` values: `"customer"` (default), `"manager"`, `"admin"`.

---

## 2. `categories` Collection
Stores catering event types (Wedding, Corporate, Birthday, Family Dinner).

```json
{
  "_id": "ObjectId",
  "categoryName": "Wedding Catering",
  "slug": "wedding-catering",
  "description": "Full menu service for wedding events",
  "createdAt": "2026-12-26T10:00:00.000Z"
}
```

---

## 3. `packages` Collection
Stores catering packages that customers can browse and book.

**Price Tier Rule:**
- Standard tiers: **USD 12**, **20**, **32**, **45** per person.
- Filter range supported: **10 to 50**.

```json
{
  "_id": "ObjectId",
  "packageName": "Royal Banquet Package",
  "category": "Wedding Catering",
  "pricePerPerson": 32,
  "minGuests": 20,
  "maxGuests": 500,
  "menuItems": ["Welcome Drink", "Appetizer", "Main Course", "Dessert"],
  "imageUrl": "https://example.com/royal.jpg",
  "description": "Complete premium catering for weddings and big events.",
  "isAvailable": true,
  "createdAt": "2026-12-26T10:00:00.000Z"
}
```

---

## 4. `bookings` Collection
Stores every catering order placed by a customer.

**Booking Rules:**
- `bookingId` format: `BK-xxxx` (example: `BK-1001`).
- `totalAmount` = `pricePerPerson * totalGuests` (calculated on server).
- `bookingStatus` flow: `Pending` -> `Confirmed` -> `Preparation` -> `In Progress` -> `Completed` (or `Cancelled` only while `Pending`).
- `paymentStatus`: `"Unpaid"` until Stripe payment succeeds after `Completed`, then `"Paid"`.

```json
{
  "_id": "ObjectId",
  "bookingId": "BK-1001",
  "userId": "user_object_id",
  "customerName": "Rahim Ahmed",
  "customerEmail": "rahim@example.com",
  "packageId": "package_object_id",
  "packageName": "Royal Banquet Package",
  "pricePerPerson": 32,
  "totalGuests": 100,
  "totalAmount": 3200,
  "eventDate": "2027-01-15",
  "eventAddress": "Gulshan 2, Dhaka",
  "bookingStatus": "Pending",
  "paymentStatus": "Unpaid",
  "createdAt": "2026-12-26T10:00:00.000Z"
}
```

---

## 5. `payments` Collection
Stores Stripe payment records.

**Payment Rule:**
- Payment is allowed **ONLY** when `bookingStatus === "Completed"`.
- No advance payment, no partial payment, no manual "mark as paid".

```json
{
  "_id": "ObjectId",
  "bookingId": "BK-1001",
  "userId": "user_object_id",
  "amountUsd": 3200,
  "stripePaymentIntentId": "pi_3xxxxxxx",
  "paymentStatus": "Paid",
  "paidAt": "2027-01-16T12:00:00.000Z"
}
```

---

## 6. `reviews` Collection
Stores customer ratings and comments for packages.

```json
{
  "_id": "ObjectId",
  "packageId": "package_object_id",
  "userId": "user_object_id",
  "customerName": "Rahim Ahmed",
  "rating": 5,
  "comment": "Food quality and service were great!",
  "createdAt": "2027-01-17T09:00:00.000Z"
}
```
