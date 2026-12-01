# BookIt – Appointment Booking API

Backend for BookIt: business owners list their services, clients book appointments with them.

**Stack:** Node.js 20 · Express 5 · TypeScript · PostgreSQL 16 · Prisma 7 · zod · Jest

---

## Quick start (Docker Compose)

```bash
docker compose up --build
```

That starts Postgres and the API. On every start the API applies pending migrations, seeds the database if it is empty, then listens on **http://localhost:3000**. Check it with `curl http://localhost:3000/health`.

```bash
docker compose down      # stop, keep the data
docker compose down -v   # stop and delete the database
```

Optional overrides go in a `.env` file next to `docker-compose.yml` (see [.env.example](.env.example)): `API_PORT` and `JWT_SECRET`. Without one, local defaults are used.

## Seeded logins

Every seeded user has the password **`BookIt123!`**

| Role | Emails | Notes |
|---|---|---|
| BusinessOwner | `owner1@bookit.test` … `owner5@bookit.test` | each owns 4 businesses, one per category (owner1 owns *Sharp Cuts*) |
| Client | `client1@bookit.test` … `client5@bookit.test` | |

Seed data: 10 users, 20 businesses in 5 categories (Barber, Physiotherapy, Tutoring, Beauty, Fitness), 50 services, 200 appointments (80 past, 120 upcoming, mixed statuses). Dates are relative to the day the seed runs, so there are always upcoming appointments.

## Running locally without Compose

1. Start Postgres with the command from the assignment:

   ```bash
   docker run --name bookit-db -e POSTGRES_PASSWORD=bookit -e POSTGRES_DB=bookit \
     -p 5432:5432 -d postgres:16
   ```

   If a local PostgreSQL already uses port 5432, publish another port (`-p 5433:5432`) and change the port in `DATABASE_URL` in step 2.

2. Configure, migrate, seed and run the API (Node.js 20+):

   ```bash
   cd backend
   cp .env.example .env    # ready to use as is (includes a local-only JWT_SECRET)
   npm install             # also generates the Prisma client
   npm run db:deploy       # apply migrations
   npm run db:seed         # seed (skipped if data exists)
   npm run dev             # http://localhost:3000, restarts on file changes
   ```

Other scripts: `npm run build` + `npm start` (compiled), `npm run typecheck`, `npm run db:reset` (wipe, migrate, re-seed).

## Tests

```bash
cd backend
npm test                        # all 18 test files (183 tests)
npm test -- appointments        # one module
npm test -- -t "overlapping"    # tests whose name matches
```

Every service has unit tests that run without HTTP or a database (repositories are in-memory fakes, the clock is injected). Middleware and routes are tested over HTTP with supertest.

**Postman:** import [postman/BookIt.postman_collection.json](postman/BookIt.postman_collection.json) and run it top to bottom. Logins store the tokens and later requests reuse ids from earlier responses. It covers every endpoint plus 401 / 403 / 409 / 400 / 404 / 429 examples, and asserts that every response has an `X-Correlation-Id` and every error is Problem Details. It also runs headless: `npx newman run postman/BookIt.postman_collection.json` (all 88 assertions pass).

---

## API

All `/api` routes except register and login need `Authorization: Bearer <token>`.

| Method | Path | Who | Notes |
|---|---|---|---|
| GET | `/health` | public | liveness probe |
| POST | `/api/auth/register` | public | `{ email, password, fullName, role }`; role `Client` or `BusinessOwner` |
| POST | `/api/auth/login` | public, rate-limited | returns `{ accessToken, tokenType, expiresIn, user }`; JWT claims `sub` (user id) and `role` |
| GET | `/api/auth/me` | any user | the caller's profile |
| GET | `/api/businesses?page&pageSize&category&search` | any user | paginated: `{ items, page, pageSize, total, totalPages }` |
| GET | `/api/businesses/:id/services` | any user | services to book |
| GET | `/api/businesses/:id/summary` | owner of that business | per service: upcoming appointments and expected revenue |
| POST | `/api/appointments` | Client | `{ serviceId, startTime }` (ISO 8601 with timezone) |
| GET | `/api/appointments?from&to&status&page&pageSize` | any user | clients see their own; owners see their businesses' |
| PATCH | `/api/appointments/:id/status` | owner / client of that appointment | `{ status: "Confirmed" \| "Cancelled" }` |

**Status codes:** 400 invalid input (with field `errors`), 401 not authenticated, 403 authenticated but not allowed, 404 not found, 409 conflict (taken email, double booking, invalid status change), 429 too many failed logins, 500 unexpected. Every error body is [RFC 9457 Problem Details](https://www.rfc-editor.org/rfc/rfc9457) (`application/problem+json`) and includes the request's `correlationId`.

**Rules worth knowing**
- Pagination: `page` from 1, `pageSize` 1–100 (default 20). `total` counts all matches, not just the page.
- Businesses: `category` is an exact, case-insensitive match; `search` is a case-insensitive substring of the name. Both optional, combined with AND.
- Booking: the start must be in the future; `endTime` = start + service duration; overlapping a non-cancelled appointment of the same business → 409 (back-to-back slots are fine).
- Appointment list: `from` / `to` take a date or a date-time and are inclusive; a date-only `to` covers that whole day (UTC).
- Status changes: the owner can confirm or cancel, the client can cancel. Cancelled is final, and past appointments can't change.

---

## Design

### Structure

```
backend/src/
├─ server.ts          bootstrap: config, container, DB check, listen, graceful shutdown
├─ app.ts             createApp(container): middleware order and routers, no globals
├─ container.ts       composition root: creates every long-lived object once
├─ config/env.ts      environment validated with zod at startup
├─ infra/             database client and Postgres error mapping
├─ common/            middleware, errors, auth (JWT, roles), password hashing, pagination, logger
├─ modules/
│  ├─ auth/           routes · service · schemas
│  ├─ users/          repository · dto
│  ├─ businesses/     routes · service · repository · schemas · dto
│  └─ appointments/   routes · service · repository · schemas · dto
└─ seed/              deterministic seed data + idempotent runner
```

Each module has three layers:
- **Routes** (routes and controllers in one file) only do HTTP work: validate input with zod, call the service, send the response.
- **Services** hold the business rules and import neither Express nor Prisma.
- **Repositories** are the only code that talks to the database.

Every piece is built by a factory that receives its dependencies (`createAppointmentService({ appointments, businesses, now })`), and `container.ts` wires them together once. That is what lets services be unit tested with fakes, without HTTP.

### Database client and connection pool

> The connection pool is created exactly once, at startup, in [`src/infra/db.ts`](backend/src/infra/db.ts), which only the composition root ([`src/container.ts`](backend/src/container.ts)) calls: Prisma's pg driver adapter builds a node-postgres pool from `DATABASE_URL` with at most `DB_POOL_MAX` connections (default 10). The resulting Prisma client is injected into every repository, so all requests share that one pool: each query borrows an open connection and returns it, instead of paying a TCP and authentication handshake per request, and the `max` caps how many connections this process can open against Postgres. On shutdown (SIGTERM) the server stops accepting requests, lets in-flight ones finish, then closes the pool.

### Middleware

Custom middleware in [`src/common/middleware/`](backend/src/common/middleware/), in this order:
1. **Request logger** (`request-logger.ts`): reuses a safe incoming `X-Correlation-Id` or generates a UUID, returns it in the response header, gives the request a child logger (`req.log`) so every log line carries the ID, and logs method, path, status code and duration once per request.
2. **Authentication** (`auth.ts`): verifies the bearer JWT for everything under `/api` except register and login (401), plus `authorize(role)` for role checks (403). Rules like "owner of *this* business" need data, so services enforce them.
3. **Login rate limit** (`login-rate-limit.ts`): counts only failed logins per IP (default 5 per minute) and answers 429 with `Retry-After`.
4. **Global error handler** (`error-handler.ts`, registered last): expected errors map to their status codes; anything unexpected becomes a generic 500. The client never sees messages or stack traces; the full error is logged with the correlation ID. Express 5 forwards errors from `async` handlers here automatically, and a test proves it.

Logs are structured JSON (pino) with passwords, tokens and the `Authorization` header redacted.

### Data integrity

- **No double booking, enforced by Postgres.** An `EXCLUDE` constraint (with `btree_gist`) forbids overlapping time ranges of non-cancelled appointments for the same business. A check in application code alone would race: two requests could both see the slot as free. The constraint holds even under concurrent requests (verified: two simultaneous bookings for one slot → one 201, one 409). Its error is mapped to a 409.
- A composite foreign key keeps the appointment's copied `business_id` consistent with its service. CHECK constraints guard durations, prices and time ranges. Prices are `DECIMAL(10,2)`, times `timestamptz` (UTC).
- Status changes use optimistic concurrency: the update applies only if the status is still the one that was read; otherwise 409.

### Queries

- **No N+1:** the appointment list selects service, business and client names in one Prisma query. Prisma loads each relation with a single batched `IN (...)` query, so a page costs 4 queries plus the count, whatever its size (verified with the query log).
- **Summary in the database:** one `LEFT JOIN … GROUP BY` query computes upcoming (future, non-cancelled) appointments and count × price per service. The filters sit in the join, so services with no bookings still appear with 0. It is raw SQL because Prisma's `groupBy` can't multiply by a joined table's column. Values are bind parameters.
- **Pagination:** the page and the total run as two queries in parallel with the same filter. Trade-off: a row written between them can make `total` differ by that row for that one response, which is normal for offset pagination.
- **Search:** user input is escaped for `LIKE`, so `%` and `_` match literally.

### Auth

- Passwords are hashed with bcrypt (cost 12) using the async API only.
- JWTs are HS256, with the algorithm pinned on verification and issuer/audience checked. They're valid for 1 hour.
- Login returns the same 401 for an unknown email and a wrong password. It also runs a dummy hash comparison for unknown emails, so response time doesn't reveal which emails exist.

### Async

All I/O is `async`/`await` end to end: database, bcrypt and JWT (callback APIs wrapped in promises). There are no synchronous APIs in request paths. Unhandled rejections and uncaught exceptions are logged and end the process.

### Docker

[`backend/Dockerfile`](backend/Dockerfile) is multi-stage (build → production dependencies → runtime) on Alpine and runs as a non-root user. Its start command is `migrate deploy` → seed → `exec node`, so Node receives SIGTERM directly and shuts down gracefully. [`docker-compose.yml`](docker-compose.yml) starts the API only once Postgres reports healthy and keeps the data in a named volume.

## Bonus items

| Item | Status |
|---|---|
| Unit tests for service classes | ✅ every service (Jest) |
| `docker-compose.yml` with API and Postgres | ✅ |
| Request validation with a schema library | ✅ zod (body, query, params, environment) |
| Rate limiting on login | ✅ failed attempts per IP |
| Refresh-token flow | not implemented |

## Known limitations

- **Stateless JWTs:** a token stays valid until it expires (1 h), even if the user is deleted. Revocation would need refresh tokens or a deny-list.
- **The rate limiter is in memory**, which is correct for one instance. Several instances would need a shared store such as Redis.
- **One calendar per business:** overlaps are checked per business, because the data model has no staff members.
- **`/health` is a liveness check only** and doesn't query the database. A readiness probe would add that.
- **No endpoints to create businesses or services:** they come from the seed, since the assignment doesn't ask for them.
