# TentKart — DEV/STAGING Deployment Verification Report

**Date:** 2026-12-12  
**Target Stack:** Vercel (`tentkart-staging`) + Render (`tentkart-staging-api`) + MongoDB Atlas (`tentkart_staging`) + GitHub (`staging` branch)  
**Phase 7 Status:** Strictly postponed (zero simulated payments or payment-gate bypasses added).

---

## 1. Deployment Preparation Summary

All codebase and infrastructure-as-code updates required to run TentKart Phases 1–6 safely under `NODE_ENV=production` + `APP_ENV=staging` have been implemented and verified locally:

1. **Staging vs Production Policy Separation (`APP_ENV=staging`):**
   - [`server/src/config/env.ts`](../server/src/config/env.ts): Added `APP_ENV`, `ENABLE_SWAGGER_DOCS`, `getEffectiveDeploymentEnv()`, `isAllowedDemoDatabase()`, `isDemoModeAllowed()`, and `isSwaggerDocsEnabled()`. Demo mode now operates cleanly under `NODE_ENV=production` **only when** `APP_ENV=staging` + `DEMO_MODE_ENABLED=true` + allowlisted non-production DB name (`tentkart_staging` / `tentkart_demo`), and remains strictly disabled in genuine `APP_ENV=production`.
   - [`server/src/modules/health/health.controller.ts`](../server/src/modules/health/health.controller.ts): Reports `environment`, `nodeEnv`, `demoModeEnabled`, and `workersEnabled` with zero secrets.
   - [`server/src/config/db.ts`](../server/src/config/db.ts): Updated `serverSelectionTimeoutMS: 10000` for resilient Atlas SRV lookups while keeping `ALLOW_STANDALONE_MONGO_FALLBACK=false` enforced in production/staging.
   - [`server/src/config/swagger.ts`](../server/src/config/swagger.ts) & [`server/src/app.ts`](../server/src/app.ts): Updated Swagger globs to support compiled `dist/` JS, disabled `/api/docs` when `APP_ENV=production` or `ENABLE_SWAGGER_DOCS=false` in staging, and added `Cache-Control: no-store` on `/api/v1/auth`.
   - [`server/src/scripts/seedDemo.ts`](../server/src/scripts/seedDemo.ts) & [`server/package.json`](../server/package.json): Enabled compiled `npm run seed:demo:dist --workspace=@tentkart/server` under `APP_ENV=staging` + `tentkart_staging`, while blocking `APP_ENV=production` and unapproved DB names.
2. **Client Staging Compatibility, Vercel SPA + Proxy Routing & Direct Render WSS:**
   - [`client/src/features/auth/authApi.ts`](../client/src/features/auth/authApi.ts), [`DemoModeBadge.tsx`](../client/src/components/shared/DemoModeBadge.tsx), [`LoginPage.tsx`](../client/src/features/auth/LoginPage.tsx): Replaced `import.meta.env.PROD` blocks with `VITE_APP_ENV !== 'production'` + server `/health` `environment !== 'production'` verification so Vite production builds on Vercel Staging render Demo Login cards and **"Demo Environment"** badges while genuine production builds hide them.
   - [`client/src/lib/socketClient.ts`](../client/src/lib/socketClient.ts) & [`client/.env.example`](../client/.env.example): Configured direct Render WSS endpoint via `VITE_SOCKET_URL` to avoid Vercel HTTP rewrite WebSocket instability.
   - [`vercel.json`](../vercel.json): Configured workspace install/build/output (`npm ci`, `npm run build --workspace=@tentkart/client`, `client/dist`), `/api/:path*` proxy rewrite to `https://tentkart-staging-api.onrender.com/api/:path*` preceding SPA fallback rewrites, and security headers.
   - [`render.yaml`](../render.yaml): Configured Always-On `starter` Node Web Service (`tentkart-staging-api`) on branch `staging` with `/api/v1/health/ready`, `APP_ENV=staging`, `ALLOW_STANDALONE_MONGO_FALLBACK=false`, and `sync: false` secret placeholders.
   - [`.gitignore`](../.gitignore): Hardened exclusions for `.env*` (preserving `.env.example`), `*.pem`, `*.key`, `*.p12`, `.ssh/`, `tmp/`, `uploads/`, `server/dist/`, `client/dist/`.

---

## 2. Local Verification Matrix (Executed After Final Edits)

| Verification Step | Result | Observed Evidence |
| --- | --- | --- |
| Formatting (`npm run format`) | **PASS** | Prettier clean (`unchanged` across all workspace TS/TSX/CSS files) |
| Linting (`npm run lint`) | **PASS** | `eslint .` exited `0` (`0` errors, `0` warnings) |
| TypeScript (`npm run typecheck`) | **PASS** | `@tentkart/server` `tsc --noEmit` & `@tentkart/client` `tsc -b` exited `0` |
| Automated Tests (`npm run test`) | **PASS** | **55/55** server tests across 7 files (`MongoMemoryReplSet`, including new `APP_ENV=staging`, DB allowlist, & Swagger protection tests) + **22/22** client tests (**77/77 total**) |
| Production Build (`npm run build`) | **PASS** | Server `tsc` + Vite build (`dist/assets/index-CYVk4nX4.js` `318.25 kB` / `105.74 kB` gzip, `0` warnings) |
| Compiled Staging Runtime Probe (`NODE_ENV=production` + `APP_ENV=staging`) | **PASS** | Executed `seed:demo:dist` against `tentkart_staging` on local `rs0`; booted `node server/dist/server.js` -> `/api/v1/health/ready` `200` (`environment: "staging"`, `nodeEnv: "production"`, `demoModeEnabled: true`, `workersEnabled: true`, `supportsTransactions: true`), `/api/docs.json` `404`, and `Origin: https://tentkart-staging.vercel.app` login/refresh/logout `200/200/200` |
| Git Staging Branch & Secret Scan | **PASS** | Initialized Git repo on `staging` with remote `https://github.com/freelagopi/tentkart.git`; `.env` files excluded; repo-wide regex scan found zero real credentials or private keys |

---

## 3. Blocked External / Live Infrastructure Steps (Operator Action Required)

Per truth-reporting rules, live external infrastructure actions **were NOT executed** inside this offline/sandboxed environment and are explicitly marked **BLOCKED**:

| External Target | Status | Blocker Reason | Exact Operator Action Required |
| --- | --- | --- | --- |
| GitHub Push (`https://github.com/freelagopi/tentkart.git`, `staging`) | **BLOCKED** | Sandbox lacks outbound network access and GitHub SSH/HTTPS auth credentials (`gh` CLI not installed; `.ssh` restricted) | Run `git push -u origin staging` locally with authorized GitHub credentials |
| MongoDB Atlas Staging (`tentkart_staging`) | **BLOCKED** | Outbound network disabled in sandbox | Confirm `/tentkart_staging` in Atlas URI, minimum-privilege DB user, and Render network access in Atlas dashboard |
| Render Service (`tentkart-staging-api`) | **BLOCKED** | No connected Render plugin/CLI or outbound network in sandbox | Connect `freelagopi/tentkart` (`staging` branch) via [`render.yaml`](../render.yaml), set `sync: false` secrets, deploy, and run `npm run seed:demo:dist --workspace=@tentkart/server` in Render Shell |
| Vercel Project (`tentkart-staging`) | **BLOCKED** | No connected Vercel plugin/CLI (`vercel` absent) or outbound network in sandbox | Import `freelagopi/tentkart` (`staging` branch) with [`vercel.json`](../vercel.json), set `VITE_API_BASE_URL=/api/v1`, `VITE_APP_ENV=staging`, `VITE_SOCKET_URL=https://tentkart-staging-api.onrender.com`, and deploy |
| Live Browser E2E (`npm run test:e2e`) | **BLOCKED** | `@playwright/test` absent from `node_modules/` and Chromium blocked in sandbox | Execute live browser verification on deployed HTTPS URLs using [`STAGING_DEPLOYMENT_GUIDE.md`](./STAGING_DEPLOYMENT_GUIDE.md) and [`DEMO_TESTING_CHECKLIST.md`](./DEMO_TESTING_CHECKLIST.md) |
| Live Cloudinary KYC Upload | **BLOCKED** | No Cloudinary credentials provisioned | Fails closed (`503`) cleanly until `CLOUDINARY_*` secrets are supplied on Render |

---

## 4. Next Steps

Follow [`STAGING_DEPLOYMENT_GUIDE.md`](./STAGING_DEPLOYMENT_GUIDE.md) from Step 1 (`git push -u origin staging`) through Step 5 (Vercel deploy), seed `tentkart_staging`, and run the live HTTPS Customer, Vendor, Super Admin, Socket.IO WSS, and Always-On worker checks.
