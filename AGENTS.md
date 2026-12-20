# SkyCinema — Agent Guide

React 19 SPA (`apps/web`) + 3 Express 5 / PG 17 SOA services (`services/{core,payment,notification}`) + Zod 4 contracts (`packages/contracts`) + shared runtime kit (`packages/service-kit`).

## Token-Hygiene Rules (Follow Strictly)

- **Skip noise:** Never read `package-lock.json`, `coverage/`, `dist/`, `README.md`, or `docs/*` unless the task explicitly asks for docs/design tokens (`docs/design.md` only for UI styling).
- **Targeted reads:** Outline or grep before reading files >300 lines; read only needed line ranges.
- **Quiet checks:** Run targeted `npx vitest run <file> --reporter=dot` or `npm run test:quiet` instead of full `test:coverage` (which generates ~900k tokens of HTML). Use `-w @skycinema/<pkg>` for single-workspace `typecheck`/`build`.

## Commands

- Dev: `npm run dev` (web `:5173` proxies `/api` -> core `:3001`) | Docker: `docker compose up --build -d --wait`
- Checks: `npm run check:quiet` (`typecheck` + `lint --quiet` + `test:quiet`), `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm run test:quiet` (`npm test` full), `npm run build`
- DB: `npm run check:migrations` | `npm run db:migrate -w @skycinema/<svc>` (separate step in prod; never `db:seed` in prod CMD) / `db:seed` / `db:reset-demo -w @skycinema/core`
- Integration/E2E: `test:e2e`, `test:payment:integration`, `test:notification:integration`

## Code Map

- `packages/contracts/src/` — `auth`, `bookings`, `cinemas`, `movies`, `scheduling`, `payment`, `notifications`, `reports`, `demo-email`, `payment-signature` (Node-only!)
- `packages/service-kit/src/` — `createBaseApp`, `createKnexPool`, `AppError`, `validateRequest`, `startGracefulServer` (503 drain), W3C `traceparent` telemetry, Prometheus `/metrics`
- `services/core/src/modules/` — `auth` (refresh rotation, 0s live revocation, admin users), `movies`, `cinemas` (+ `scheduling`), `bookings` (decomposed `seat-hold`/`booking-checkout`/`booking-lookup`/`booking-payment` services, SSE `seat-stream`, `hold-reaper-worker`, refund RBAC), `notifications` (outbox worker), `reports` (KPIs, Recharts series, CSV)
- `services/payment/src/` — transactions API, refund API, `PaymentGatewayAdapter`, simulator, HMAC callback worker
- `services/notification/src/` — Mailpit demo-email + transactional email API (AES-256-GCM + QR templates + retry worker)
- `apps/web/src/features/` — `auth`, `admin-users`, `movies`, `cinemas`, `bookings` (SSE + live combos), `payments` (preview gated by `DEV`/`VITE_ENABLE_PREVIEW`), `assistant` (live public-only helper), `reports` (dashboard & analytics)
- `tests/` — Vitest unit/integration tests (`tests/cinemas/` split) + `tests/e2e/` (Playwright + `@axe-core/playwright`) + `tests/helpers/` (`core-db-test-helper.ts` re-exporting `pg-test-db.ts` & `in-memory-bookings-repo.ts`)

## Rules & Stack

- **Stack:** React 19, Vite 8, React Router 7 (Data Router), TanStack Query 5, Tailwind 4, RHF, Zod 4, Recharts | Node >=22, Express 5, TS ESM, PG 17, Knex 3, OpenAPI 3.1
- **Invariants:** Integer VND server-side pricing (`Asia/Ho_Chi_Minh`); never commit `.env`/secrets; no secrets in `VITE_*`; cross-service calls via authenticated HTTP only.
