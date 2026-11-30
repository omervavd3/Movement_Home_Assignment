# BookIt – Progress

Tick items as they are done. After each part, add the completion date and note anything that differed from [PLAN.md](PLAN.md).

## 1. Tracking docs + backend scaffold
- [x] `PLAN.md` and `PROGRESS.md` created
- [x] Root `.gitignore` (node_modules, dist, .env)
- [x] `backend/package.json` with scripts: `dev`, `build`, `start`, `typecheck`, `test` (`migrate` and `seed` are added in parts 3 and 4, once Prisma exists)
- [x] Strict `tsconfig.json` (+ `tsconfig.build.json` that leaves tests out of `dist/`)
- [x] `config/env.ts`: zod-validated `NODE_ENV`, `PORT`, `LOG_LEVEL`, `DATABASE_URL`, `DB_POOL_MAX`, `JWT_SECRET`, `JWT_EXPIRES_IN`; fails fast with a readable message
- [x] pino logger, created in the composition root (not a singleton), with secret redaction (`password`, `passwordHash`, `token`, `Authorization`, `Cookie`)
- [x] `createApp(container)` in `app.ts`, `container.ts` composition root, `server.ts` bootstrap
- [x] `server.ts`: startup log, `unhandledRejection` / `uncaughtException` handlers, graceful shutdown on SIGTERM/SIGINT with a 10 s timeout
- [x] `GET /health`
- [x] Jest with `ts-jest` (`src/**/*.test.ts`; one `npm test` runs all): 8 tests passing
- [x] **User:** `git init` + first commit

Done: 2026-11-30 · Notes:
- `jest.config.js` instead of `jest.config.ts` (a `.ts` config would need `ts-node` as an extra dependency).
- `backend/.env.example` created now, because `npm run dev` needs it; the root `.env.example` for compose comes in part 9.
- TypeScript pinned to 5.x: ts-jest doesn't support the new native TypeScript 7 compiler.
- Moved from the logging review: redaction, process-level handlers and startup/shutdown logs are done here.
- Verified: typecheck, tests, build, the built server answers `/health`, and bad config exits with code 1. Graceful shutdown on a real SIGTERM gets verified in Docker (part 9); Git Bash on Windows can't send real signals to `node.exe`.
- `npm audit`: moderate `glob` advisory inside Jest 30's own dependencies, dev only; the suggested fix would downgrade Jest, so left as is.

## 2. Middlewares (required)
- [x] `requestLogger`: `X-Correlation-Id` reused or generated, set on response; logs method, path, status, duration
- [x] `errorHandler`: `AppError` → its status; zod → 400; anything else → generic 500 Problem Details, full error logged server-side
- [x] `notFound` → 404
- [x] `AppError` classes: BadRequest, Unauthorized, Forbidden, NotFound, Conflict
- [x] Tests: sync throw, async throw, correlation header, no stack trace in the body
- [ ] Commit

Done: 2026-11-30 · Notes:
- Also from the logging review: a per-request child logger (`req.log`), so every log line written during a request carries its correlation ID.
- An incoming `X-Correlation-Id` is reused only if it is 1–128 plain characters (`A-Z a-z 0-9 . _ -`); anything else is replaced, so callers can't inject junk into the logs.
- Completion log level follows the status: info for 2xx/3xx, warn for 4xx, error for 5xx; clients that disconnect early are logged as aborted.
- Error handler also covers malformed JSON (400) and oversized bodies (413) from the body parser, and thrown non-Error values (500).
- Errors are RFC 9457 Problem Details (`application/problem+json`) and include `correlationId`, so a user can report it and it can be found in the logs.
- Test helpers live in `src/test-utils/` and are excluded from the build.
- Verified: typecheck clean, 29 tests passing, built server returns the correlation header and a 404 Problem Details, with one log line per request.

## 3. Database
- [ ] `schema.prisma`: User, Business, Service, Appointment; enums Role, AppointmentStatus
- [ ] `Decimal(10,2)` price, `timestamptz` times
- [ ] Appointment `endTime` + `businessId`
- [ ] Exclusion constraint (`btree_gist`) against overlapping non-cancelled bookings per business, added to the migration SQL
- [ ] Indexes on filter and foreign-key columns
- [ ] `infra/db.ts`: `PrismaClient` with the pg adapter and pool config, created once in `container.ts`
- [ ] Graceful shutdown: `server.close()` → `prisma.$disconnect()`
- [ ] Commit

Done: — · Notes: —

## 4. Seed
- [ ] 5 owners, 5 clients, 20 businesses, ~50 services, ~200 appointments (past/future, mixed statuses, no overlaps)
- [ ] Deterministic (fixed faker seed)
- [ ] Idempotent (skips when data already exists)
- [ ] Shared documented password, hashed with async bcrypt
- [ ] Commit

Done: — · Notes: —

## 5. Auth
- [ ] `POST /api/auth/register` (duplicate email → 409)
- [ ] `POST /api/auth/login` (bad credentials → 401), JWT with `sub` + `role`
- [ ] `authenticate` (401) and `authorize(...roles)` (403) middleware
- [ ] `validate(schema)` middleware for body, query, params
- [ ] Login rate limit (→ 429)
- [ ] Every route except auth and `/health` requires a JWT
- [ ] `AuthService` unit tests
- [ ] Commit

Done: — · Notes: —

## 6. Businesses
- [ ] `GET /api/businesses` paginated: `page` (default 1), `pageSize` (default 20, max 100)
- [ ] Optional `category` filter (exact, case-insensitive)
- [ ] Optional `search` on name (case-insensitive contains)
- [ ] `total` = count of all matching businesses (`findMany` + `count` in one `$transaction`)
- [ ] Response `{ items, page, pageSize, total, totalPages }`
- [ ] `GET /api/businesses/:id/services` (404 if no such business)
- [ ] DTOs
- [ ] `BusinessService` unit tests
- [ ] Commit

Done: — · Notes: —

## 7. Appointments
- [ ] `POST /api/appointments` (Client only): service exists (404), past start → 400, overlap → 409, status `Pending`
- [ ] `GET /api/appointments?from&to&status`: Client sees own, Owner sees their businesses'
- [ ] Service and business names in one query (no N+1), mapped to `AppointmentDto`
- [ ] `PATCH /api/appointments/:id/status`: owner confirms or cancels, client cancels own (403 otherwise)
- [ ] `AppointmentService` unit tests
- [ ] Commit

Done: — · Notes: —

## 8. Business summary
- [ ] `GET /api/businesses/:id/summary`: 404 if missing, 403 if not the owner
- [ ] One SQL `GROUP BY` query: upcoming count + expected revenue per service (services with 0 included)
- [ ] Unit tests
- [ ] Commit

Done: — · Notes: —

## 9. Docker
- [ ] `backend/Dockerfile` (multi-stage; migrate deploy → seed → server)
- [ ] `docker-compose.yml`: `postgres:16` with healthcheck and volume; api waits for a healthy db
- [ ] `.env.example`
- [ ] Commit

Done: — · Notes: —

## 10. Postman
- [ ] Collection with `{{baseUrl}}`, login stores the token automatically
- [ ] One request per endpoint, plus 401 and 403 examples
- [ ] Commit

Done: — · Notes: —

## 11. README
- [ ] Run with compose, and with the assignment's `docker run` + npm
- [ ] Seeded login credentials
- [ ] Endpoint list and design decisions
- [ ] Connection-pool answer (2–3 sentences)
- [ ] Commit

Done: — · Notes: —

## Final verification
- [ ] `npm test` passes
- [ ] `docker compose up --build` starts cleanly; a restart doesn't duplicate seed data
- [ ] Manual checks: 401, 403, 409, 400, 429, pagination `total`, summary numbers, correlation header, generic 500
