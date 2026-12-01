# BookIt – Appointment Booking API: implementation plan

## Context

Home assignment (backend developer): build the BookIt API with Node.js 20, Express, TypeScript and PostgreSQL, in roughly 4–6 hours, followed by a 45-minute code walkthrough. The working folder `c:\Users\omerv\Desktop\Movement_Home_Assignment` is empty and is not yet a git repository.

Decisions already made in this conversation:

- Plain **Express** (not Nest), TypeScript, **Prisma**.
- Bonus items in scope: **docker-compose**, **zod** validation, **unit tests for all services**, **rate limiting on login**. Refresh tokens are out of scope.
- **Connection pool:** done the standard production way. Prisma's pg driver adapter creates and owns the pool from our config (`connectionString`, `max`). We do not hand-manage a separate `pg.Pool`. One `PrismaClient` per process, created once in the composition root.
- Frontend (React + antd) is **postponed**; only an empty `frontend/` placeholder is not needed now. Backend lives in `backend/`.
- Clean separation: routes → controllers → services → repositories. Tests sit inside each module; one `npm test` runs them all.
- Postgres credentials live in `docker-compose.yml` and are committed (local dev only).
- Booking rules, confirmed by the user: reject bookings in the past (400) and reject overlapping bookings at the same business (409).
- Tests use **Jest** (with `ts-jest`), as the user asked.
- A small status-change endpoint is included (proposed, not objected to).

Git: the user runs `git init` and makes the first commit themselves after part 1. I do not initialise the repository. The assignment grades commit history, so from part 2 on every part ends with at least one commit.

## Stack

Node 20 · Express 5 · TypeScript · Prisma (+ `@prisma/adapter-pg`) · zod · bcryptjs (async API only) · jsonwebtoken · express-rate-limit · pino · Jest (`ts-jest`)

Express 5 forwards rejected promises from async handlers to the error middleware; a test proves this.

## Folder structure

```
/
├─ docker-compose.yml          # db + api
├─ .env.example
├─ .gitignore
├─ README.md
├─ docs/
│  ├─ PLAN.md                  # this plan
│  └─ PROGRESS.md              # checklist of parts, ticked off as they are done
├─ postman/BookIt.postman_collection.json
└─ backend/
   ├─ Dockerfile
   ├─ package.json · tsconfig.json · jest.config.ts
   ├─ prisma/  schema.prisma · migrations/ · seed.ts
   └─ src/
      ├─ server.ts             # bootstrap: build container, listen, graceful shutdown
      ├─ app.ts                # createApp(container) → express app, no globals
      ├─ container.ts          # composition root: PrismaClient → repos → services
      ├─ config/env.ts         # env vars validated with zod, fail fast
      ├─ infra/                # db.ts (PrismaClient + pool config), db-errors.ts
      ├─ common/
      │  ├─ auth/              # roles, JWT token service
      │  ├─ errors/            # AppError + NotFound, Forbidden, Conflict, Unauthorized, BadRequest, TooManyRequests
      │  ├─ middleware/        # requestLogger, errorHandler, notFound,
      │  │                     # auth (authenticate + authorize + currentUser), loginRateLimit
      │  ├─ security/          # password hasher
      │  └─ logger.ts
      └─ modules/
         ├─ auth/          auth.routes · auth.service · auth.schemas · tests
         ├─ users/         users.repository · users.dto
         ├─ businesses/    routes · service · repository · schemas · dto · tests
         └─ appointments/  routes · service · repository · schemas · dto · tests
```

Layer rules:

- **routes** (routes + controllers in one file): wire middleware, validate the request with zod, call a service, send the response. No business logic.
- **services**: business rules. No Express, no Prisma imports; they receive repositories through factory functions (`createAppointmentService({ appointmentRepo, serviceRepo, clock })`).
- **repositories**: the only code that touches Prisma.

## Endpoints

| Method | Path | Access |
|---|---|---|
| POST | `/api/auth/register` | public |
| POST | `/api/auth/login` | public, rate-limited |
| GET | `/api/businesses?page&pageSize&category&search` | any authenticated user → `{ items, page, pageSize, total, totalPages }` |
| GET | `/api/businesses/:id/services` | any authenticated user |
| GET | `/api/businesses/:id/summary` | owner of that business, otherwise 403 |
| POST | `/api/appointments` | Client only (403 for owners) |
| GET | `/api/appointments?from&to&status` | caller's own (Client: theirs; Owner: their businesses') |
| PATCH | `/api/appointments/:id/status` | owner: confirm/cancel · client: cancel own |
| GET | `/health` | public |

## Parts (build order; stop after part 1 so the user can `git init`, then commit after each part)

### 1. Tracking docs + backend scaffold
First, before any code, in the project root:
- `PLAN.md`: a copy of this plan, so it lives with the project.
- `PROGRESS.md`: a checklist with one section per part (1–11) and its sub-tasks as `- [ ]` items. After finishing each part I tick its items, add the date, and note anything that differed from the plan. This is the file to follow during the work.

Then the scaffold:
Root `.gitignore` (node_modules, dist, .env) so it exists before the first commit.
`package.json` scripts (`dev`, `build`, `start`, `test`, `migrate`, `seed`), strict `tsconfig`, `config/env.ts` (zod: `DATABASE_URL`, `DB_POOL_MAX`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `PORT`), pino logger, `createApp`, `/health`, Jest with `ts-jest` (`testMatch: src/**/*.test.ts`, so one `npm test` runs every module's tests).

### 2. Middlewares (required part)
- `requestLogger`: reuse or generate `X-Correlation-Id`, set it on the response, log method, path, status and duration on `res.on('finish')`.
- `errorHandler` (4-arg, registered last): `AppError` → its status; zod error → 400; anything else → generic 500 Problem Details (`application/problem+json`), full error logged server-side with the correlation ID, nothing internal sent to the client.
- `notFound` → 404.
- Tests with a throwaway app: sync throw, async throw, correlation header present, no stack in the body.

### 3. Database
- `schema.prisma`: `User`, `Business`, `Service`, `Appointment`; enums `Role`, `AppointmentStatus`; `Decimal(10,2)` price; `timestamptz` times.
- `Appointment` also stores `endTime` and `businessId` so Postgres can enforce no overlapping non-cancelled bookings per business with an exclusion constraint (`btree_gist`, added by hand to the generated migration SQL). The Postgres error `23P01` maps to 409.
- Indexes: `Business(category)`, `Business(ownerId)`, `Service(businessId)`, `Appointment(clientId, startTime)`, `Appointment(businessId, startTime)`.
- `infra/db.ts`: `new PrismaClient({ adapter: new PrismaPg({ connectionString, max: env.DB_POOL_MAX }) })`. Created once in `container.ts`; `server.ts` calls `prisma.$disconnect()` on SIGTERM/SIGINT after `server.close()`.
- Follow the conventions of the Prisma version that gets installed (config file, generator output).

### 4. Seed
`prisma/seed.ts`, deterministic (faker with a fixed seed): 5 owners, 5 clients, 20 businesses, ~50 services, ~200 appointments (mixed past/future, mixed statuses, no overlaps). Idempotent: exits early if users already exist. One shared documented password, hashed with async bcrypt.

### 5. Auth
- `AuthService`: register (unique email → 409), login (generic 401 on bad credentials), JWT with `sub` and `role`.
- `authenticate` (401), `authorize(...roles)` (403), `validate(schema)` for body/query/params, `loginRateLimit` (express-rate-limit, e.g. 5 attempts per minute per IP).
- All routes except auth and `/health` sit behind `authenticate`.
- Unit tests for `AuthService` with fake repo, hasher and token signer.

### 6. Businesses
`GET /api/businesses?page=1&pageSize=20&category=Barber&search=cut`

- **Pagination:** `page` (default 1, min 1) and `pageSize` (default 20, max 100), validated with zod; implemented with `skip`/`take` and a stable `orderBy` (name, then id).
- **Optional filters**, combined with AND when both are given:
  - `category`: exact match, case-insensitive.
  - `search`: free text on the business name, case-insensitive `contains`.
- **Total count:** `findMany` and `count` use the same `where` and run in one `$transaction`, so `total` is the number of all matching businesses, not the page length.
- **Response shape:**
  ```json
  { "items": [ { "id": "...", "name": "...", "category": "..." } ],
    "page": 1, "pageSize": 20, "total": 37, "totalPages": 2 }
  ```
- Also: services of a business (404 if the business does not exist).
- DTOs + unit tests (defaults, filters passed to the repo, `totalPages` maths, empty result).

### 7. Appointments
- Create: service exists (404); start time in the past → 400; `endTime = start + durationMinutes`; status `Pending`; overlap with another non-cancelled appointment at the same business → 409 (enforced by the database constraint from part 3, so it holds under concurrent requests).
- List: where-clause by role (`clientId = me` or `business.ownerId = me`) plus `from`/`to`/`status`; one query with nested `select` for service and business names (no N+1); mapped to `AppointmentDto`.
- Status change with ownership checks (403) and allowed transitions.
- Unit tests.

### 8. Business summary
Ownership check first (404 if missing, 403 if not the owner). Then one `$queryRaw`:

```sql
SELECT s.id, s.name, s.price,
       COUNT(a.id)::int                 AS upcoming_count,
       (COUNT(a.id) * s.price)          AS expected_revenue
FROM "Service" s
LEFT JOIN "Appointment" a
       ON a."serviceId" = s.id AND a."startTime" > now() AND a.status <> 'Cancelled'
WHERE s."businessId" = $1
GROUP BY s.id, s.name, s.price
ORDER BY s.name;
```

Unit tests for the service (repo faked).

### 9. Docker
- `backend/Dockerfile`: multi-stage build; start command runs `prisma migrate deploy` → seed → `node dist/server.js`.
- `docker-compose.yml`: `db` (`postgres:16`, credentials inline, `pg_isready` healthcheck, named volume) and `api` (build `./backend`, `depends_on: db: condition: service_healthy`, port 3000).
- `.env.example` for running without compose.

### 10. Postman
Collection with `{{baseUrl}}`; the login request stores the token in a collection variable; one request per endpoint plus 401 and 403 examples.

### 11. README
Run with compose; run with the assignment's `docker run` command + `npm`; seeded credentials; endpoint list; design decisions (booking rules, exclusion constraint, pagination shape); the connection-pool answer (one `PrismaClient` created at startup in the composition root, its adapter keeps a pool of connections that all requests share through the injected repositories, closed on shutdown; avoids a connection handshake per request and caps connections to Postgres).

## Verification

1. `npm test` in `backend/`: all unit tests pass.
2. `docker compose up --build`: db becomes healthy, api migrates, seeds, and listens.
3. Restart the stack: seed does not duplicate data.
4. With curl or the Postman collection:
   - no token → 401; client on `/summary` → 403; owner on another owner's business → 403
   - login as a seeded client, list businesses with `search`/`category`/paging and check `total`
   - book an appointment, book the same slot again → 409, book in the past → 400
   - list appointments as client and as owner with `from`/`to`/`status`
   - owner summary numbers match a manual SQL count
   - 6th rapid login attempt → 429
   - every response carries `X-Correlation-Id`; a forced error returns generic 500 JSON with no stack
5. `git log --oneline` shows the user's initial commit after part 1 and one or more commits for each later part.
