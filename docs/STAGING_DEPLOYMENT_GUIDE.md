# TentKart — DEV/STAGING Deployment Guide (GitHub + MongoDB Atlas + Render + Vercel)

> **Scope & Safety Notice:** This guide deploys **TentKart Phases 1–6 + Demo Mode (`APP_ENV=staging`)** cleanly on Render, Vercel, and MongoDB Atlas. **Phase 7 (Razorpay checkout, webhooks, refunds, settlements) remains postponed.** Never commit database URIs, passwords, JWT secrets, or encryption keys into Git.

---

## 1. Architecture Overview (Staging)

- **Frontend (`tentkart-staging` on Vercel):** Compiled React + Vite SPA (`client/dist`), configured via root [`vercel.json`](../vercel.json).
  - `/api/*` is proxied via Vercel external rewrite to `https://tentkart-staging-api.onrender.com/api/*` so `tentkart_refresh_token` (`HttpOnly`, `Secure`, `SameSite=Strict`) and `csrf_token` remain **first-party cookies** on the Vercel HTTPS domain.
  - All SPA routes (`/`, `/login`, `/register`, `/search`, `/vendors/:slug`, `/cart`, `/checkout`, `/bookings`, `/bookings/:id`, `/quotations`, `/vendor/*`, `/admin/*`) rewrite cleanly to `/index.html` after static assets and `/api/*`.
  - Real-time Socket.IO connects directly to Render (`VITE_SOCKET_URL=https://tentkart-staging-api.onrender.com`) using [`socketClient.ts`](../client/src/lib/socketClient.ts) rather than Vercel rewrites so persistent `wss://` WebSocket upgrades remain reliable.
- **Backend (`tentkart-staging-api` on Render):** Node.js + Express + Socket.IO + Mongoose compiled bundle (`server/dist/server.js`), configured via root [`render.yaml`](../render.yaml).
  - Runs with `NODE_ENV=production` AND `APP_ENV=staging`, enabling the `DEMO_MODE_ENABLED=true` safety policy strictly for allowlisted non-production databases (`tentkart_staging`, `tentkart_demo`) while disabling `/api/docs` unless explicitly opted in (`ENABLE_SWAGGER_DOCS=false`).
  - Configured on Render **`starter`** (Always-On) so the 30s `holdSweeper`, 60s `bookingExpirationSweeper`, and 5s `outboxWorker` remain active continuously (`SweeperLock` distributed coordination prevents duplicate sweeps across instances). Render Free tier sleeps after 15 minutes of inactivity and is **not suitable** for timed workers.
- **Database (`tentkart_staging` on MongoDB Atlas):** Replica-set Atlas cluster enforcing `ALLOW_STANDALONE_MONGO_FALLBACK=false` and startup index verification (`ensureCriticalIndexes`).

---

## 2. Step-by-Step Operator Deployment Procedure

### Step 1: Push the `staging` Branch to GitHub
The local Git repository has been initialized on branch `staging` with remote `origin` set to `https://github.com/freelagopi/tentkart.git`, `.gitignore` hardened, and zero leaked secrets verified.

From a terminal with your authorized GitHub SSH/HTTPS credentials:

```powershell
git push -u origin staging
```

### Step 2: Configure MongoDB Atlas (`tentkart_staging`)
1. Open MongoDB Atlas (`Cluster0`) → **Database Access**:
   - Create or confirm a dedicated staging user scoped with minimum required privileges (`readWrite` on database `tentkart_staging`, rather than cluster-wide admin).
2. Open **Network Access**:
   - Whitelist Render's static outbound IP addresses (or temporarily restrict to authorized staging ingress) and avoid open `0.0.0.0/0` in genuine production.
3. Format your `MONGO_URI` with the explicit database path `/tentkart_staging` (critical because `seedDemo.ts` and `isDemoModeAllowed()` verify the explicit database name against `DEMO_ALLOWED_DB_NAMES` and reject empty or `prod`/`live` database names):
   ```text
   mongodb+srv://<username>:<password>@<cluster-host>/tentkart_staging?retryWrites=true&w=majority&appName=Cluster0
   ```

### Step 3: Deploy Render Web Service (`tentkart-staging-api`)
1. Connect GitHub repository `freelagopi/tentkart` (branch: `staging`) in Render → **New Blueprint** (reads [`render.yaml`](../render.yaml)) or **New Web Service**:
   - **Root Directory:** `.`
   - **Plan:** `Starter` (Always-On required for 30s/60s/5s sweepers)
   - **Build Command:** `npm ci && npm run build --workspace=@tentkart/server`
   - **Start Command:** `npm run start --workspace=@tentkart/server`
   - **Health Check Path:** `/api/v1/health/ready`
2. Set the required **`sync: false` secrets** in Render Environment Variables (generate strong CSPRNG 64+ hex strings for JWT/cookie/encryption secrets; **never reuse dev secrets**):
   - `MONGO_URI` = `<Atlas URI pointing to /tentkart_staging>`
   - `JWT_ACCESS_SECRET` = `<CSPRNG >= 32 chars>`
   - `JWT_REFRESH_SECRET` = `<CSPRNG >= 32 chars>`
   - `COOKIE_SECRET` = `<CSPRNG >= 32 chars>`
   - `KYC_ENCRYPTION_KEY` = `<CSPRNG >= 32 chars>`
   - `DEMO_CUSTOMER_PASSWORD` = `<strong password matching policy>`
   - `DEMO_VENDOR_PASSWORD` = `<strong password matching policy>`
   - `DEMO_ADMIN_PASSWORD` = `<strong password matching policy>`
   - Optional (leave empty for fail-closed KYC handling): `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`
3. Deploy and verify `https://tentkart-staging-api.onrender.com/api/v1/health/ready` returns `200 OK` with `"supportsTransactions": true`, `"topology": "replica_set"`, `"indexesVerified": true`, `"environment": "staging"`, `"demoModeEnabled": true`, and `"workersEnabled": true`.

### Step 4: Seed Staging Demo Data on Render Shell
Open Render Service → **Shell** (or run against Atlas URI safely with `APP_ENV=staging`) **only once or when resetting**:

```bash
npm run seed:demo:dist --workspace=@tentkart/server
```

To safely reset **only** demo fixtures (`*.demo@tentkart.test`, `deccan-heritage-demo`, `TK-DEMO-*`, `TKQ-DEMO-*`):

```bash
npm run seed:demo:dist --workspace=@tentkart/server -- --reset
```

*(Never configure `seed:demo` in `startCommand` or `buildCommand` so deployments never wipe live staging edits automatically.)*

### Step 5: Deploy Vercel Frontend (`tentkart-staging`)
1. Connect GitHub repository `freelagopi/tentkart` (branch: `staging`) in Vercel → Project Name: `tentkart-staging`.
2. Confirm Vercel Project Settings match [`vercel.json`](../vercel.json):
   - **Root Directory:** `.`
   - **Framework Preset:** `Vite`
   - **Install Command:** `npm ci`
   - **Build Command:** `npm run build --workspace=@tentkart/client`
   - **Output Directory:** `client/dist`
3. Configure **non-secret** Vercel Environment Variables (never place passwords, `MONGO_URI`, or JWT keys in `VITE_*`):
   - `VITE_API_BASE_URL` = `/api/v1`
   - `VITE_APP_ENV` = `staging`
   - `VITE_SOCKET_URL` = `https://tentkart-staging-api.onrender.com`
4. If your deployed Vercel domain differs from `https://tentkart-staging.vercel.app`, update `CORS_ORIGIN` on Render to include the exact `https://<your-vercel-domain>.vercel.app` origin (comma-separated if testing preview URLs).
5. Deploy and verify `https://tentkart-staging.vercel.app/login` displays **"Explore TentKart Demo"** and **"Demo Environment"**.

---

## 3. Post-Deploy Live Staging Verification Checklist

Once public HTTPS URLs are live, verify:
1. **SPA Deep Links:** Refresh `/`, `/login`, `/search`, `/vendors/deccan-heritage-demo`, `/checkout`, `/bookings`, `/quotations`, `/vendor/bookings`, and `/admin/bookings` directly — all must return `200` and render cleanly.
2. **HTTPS Cookie + CSRF Rotation:** Log in as `customer.demo@tentkart.test` on Vercel, open DevTools → Network/Application, reload the page to confirm `POST /api/v1/auth/refresh` succeeds (`200`) with first-party `HttpOnly` `tentkart_refresh_token` and `X-CSRF-Token`, then verify **Sign Out** revokes the session cleanly.
3. **Socket.IO WSS Check:** From `/vendor` or `/` while signed in, confirm `createAuthenticatedSocket()` connects cleanly to `wss://tentkart-staging-api.onrender.com` with JWT auth and rejects unauthorized `room:join`.
4. **Booking, Concurrency & Sweeper Workers:** Create a short 1-minute hold or booking on Vercel, wait > 15m (or verify `SweeperLock` updated `sweeper_locks` timestamps in Atlas every 30s/60s) to confirm Render's Always-On sweepers release expired holds/unpaid bookings automatically.
5. **Cloudinary Fail-Closed Check:** Without `CLOUDINARY_*` configured, attempting a KYC upload displays a clear error without storing documents publicly (`503`).
