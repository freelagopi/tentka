# TentKart — Multi-Vendor Tent House & Event Equipment Rental Marketplace

TentKart is a responsive MERN + TypeScript modular monolith marketplace enabling customers to discover nearby tent house vendors, verify date-based equipment availability, and book event infrastructure online.

## Prerequisites (Windows 11 / Local Development)

- **Node.js LTS:** v20.11+ or v22+ (`node -v`)
- **npm:** v10+ (`npm -v`)
- **MongoDB Community Server:** v7.0+ or v8.0+ running locally on `127.0.0.1:27017`
  > **Replica Set Note:** Multi-document ACID transactions require a MongoDB Replica Set in production (`ALLOW_STANDALONE_MONGO_FALLBACK=false`). In local Windows development, if your local `mongod` runs standalone, `ALLOW_STANDALONE_MONGO_FALLBACK=true` allows Phase 1 startup, while automated Vitest suites use `mongodb-memory-server` (`MongoMemoryReplSet`) to exercise real replica-set transactions and rollbacks.

## Environment Setup

1. Copy environment templates:
   ```powershell
   Copy-Item server\.env.example server\.env
   Copy-Item client\.env.example client\.env
   ```
2. External integration keys (`RAZORPAY_*`, `CLOUDINARY_*`, `GOOGLE_MAPS_*`) are **not required** for Phase 1.

## Common Commands

```powershell
# Install workspace dependencies
npm install

# Run Frontend (http://localhost:5173) + Backend (http://localhost:5000) concurrently
npm run dev

# Run ESLint across client and server
npm run lint

# Run TypeScript strict type checking
npm run typecheck

# Run automated Vitest tests (API + MongoMemoryReplSet transactions + Client UI)
npm run test

# Production build
npm run build
```

## Phase 1 Endpoints

- **Web App (Customer / Vendor / Admin Shells):** `http://localhost:5173`
- **API Liveness:** `http://localhost:5000/api/v1/health`
- **API Readiness:** `http://localhost:5000/api/v1/health/ready`
- **Swagger OpenAPI Docs:** `http://localhost:5000/api/docs`

## Documentation Index

See `docs/` for the full architecture, database schema, booking/concurrency engine, security model, and 9-phase implementation plan.
