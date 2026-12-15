# IMS — Network Hardware Inventory System

Production-ready, zero-cost network hardware inventory portal built for **Vercel (Free Tier)** + **MongoDB Atlas (M0 Free Tier)**.

Tracks **MikroTik**, **AP**, **Switch**, and **Other** equipment across **Central Warehouse**, **50–100+ Camps**, and **Faulty** units using an immutable append-only movement ledger (`movements`) and materialized current balances (`stock_balances`) updated inside MongoDB ACID transactions.

---

## Stack

- **Framework:** Next.js 15 (App Router, TypeScript)
- **Database:** MongoDB Atlas M0 (`mongodb` driver with global cached singleton, `maxPoolSize: 5`)
- **Validation & Auth:** Zod, Edge-safe HTTP-only JWT cookies (`jose`), `bcryptjs`
- **Design System:** Warm Utility theme (`IBM Plex Sans`, `Fraunces`, `IBM Plex Mono`)

---

## Local Development

```bash
npm install
cp .env.example .env
# Fill MONGODB_URI, ADMIN_EMAIL, ADMIN_PASSWORD_HASH, JWT_SECRET in .env
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

---

## Core Collections (`camp_ims`)

- `locations`: `WAREHOUSE`, `CAMP`, `FAULTY` (unique `normalizedName`; auto-seeds `Central Warehouse` & `Faulty`)
- `items`: Equipment models (`MIKROTIK`, `AP`, `SWITCH`, `OTHER`, optional `sku`, `minStockAlert`)
- `stock_balances`: Unique `{ locationId, itemId }` balances (`quantity >= 0`)
- `movements`: Append-only audit ledger (`STOCK_IN`, `DISPATCH`, `TRANSFER`, `RETURN`, `FAULTY`, `ADJUSTMENT`) with `idempotencyKey` protection

---

## Vercel Deployment

1. Push repository to GitHub (`.env` is gitignored).
2. Import project in Vercel (Root Directory: `./`).
3. Add environment variables in Vercel Project Settings:
   - `MONGODB_URI`
   - `MONGODB_DB_NAME=camp_ims`
   - `ADMIN_EMAIL`
   - `ADMIN_PASSWORD_HASH` (raw `$2a$10$...` hash)
   - `JWT_SECRET`
4. Deploy. `npm run build` compiles cleanly with zero external backend required.
