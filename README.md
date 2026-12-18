# Bechedaw.com — Community Buy & Sell Marketplace (Backend API)

Modular Express.js + TypeScript + MongoDB backend powering **Bechedaw.com** — a verified, moderated community buy-and-sell marketplace for pre-owned goods.

- **Live Frontend URL:** https://bechedaw-client.vercel.app
- **Live API URL:** https://bechedaw-server-eight.vercel.app
- **Frontend Repository:** https://github.com/faisal-lipu/bechedaw-client

---

## Core Architecture & Features

- **BetterAuth + MongoDB Adapter + JWT (`better-auth`, `@better-auth/mongo-adapter`, `jose`):**
  - Role-based signup (`Buy` -> active `user`, `I want to Sell` -> `seller` with `pending` status) and password strength enforcement.
  - JWKS-verified JWT Bearer middleware (`verifyAuth`, `requireRole`, `requireApprovedSeller`).
- **Modular Marketplace APIs:**
  - `categories`, `listings` (MongoDB regex search, filters, sorting, pagination, soft-delete order safety, price-drop alerts), `users` (profile, wishlist, admin ban/promote), `sellerApplications`, `orders`, `payments` (Stripe Checkout & SSLCommerz init + server-side verification), `reviews` (1 verified review per delivered order), and `notifications`.
- **MongoDB Aggregation Analytics (`/api/analytics/*`):**
  - Backend pipelines using `$match`, `$group`, `$lookup`, `$sort`, and `$project` for User, Seller, and Admin dashboards.
- **Bechedaw Assistant (`/api/ai/chat`):**
  - Server-side Google Gemini API (`@google/genai`) grounded strictly on live public catalog data.

---

## Test Credentials (Seeded via `npm run seed`)

| Role | Email | Password |
| :--- | :--- | :--- |
| **Admin** | `admin@bechedaw.com` | `Admin123` |
| **Seller (Approved)** | `seller@bechedaw.com` | `Seller123` |
| **Seller (Pending)** | `pending.seller@bechedaw.com` | `Seller123` |
| **User (Buyer)** | `buyer@bechedaw.com` | `Buyer123` |

---

## NPM Packages Used

- `express`, `cors`, `helmet`, `morgan`, `dotenv`, `zod`
- `mongodb`, `better-auth`, `@better-auth/mongo-adapter`, `jose`
- `stripe`, `@google/genai`
- `typescript`, `tsx`

---

## Local Setup & Seeding

1. Copy `.env.example` to `.env` and fill in `MONGODB_URI`, `BETTER_AUTH_SECRET`, `GEMINI_API_KEY`, and `STRIPE_SECRET_KEY` (or `SSLCOMMERZ_STORE_ID` / `SSLCOMMERZ_STORE_PASSWORD`).
2. Install & seed demo data:
   ```bash
   npm install
   npm run seed
   npm run dev
   ```
