# syntax=docker/dockerfile:1

# BookIt API image. Three stages so the final image holds only what runs:
#   build     → all dependencies, Prisma client generation, TypeScript compile
#   prod-deps → production dependencies only
#   runtime   → compiled app + production dependencies, runs as a non-root user

# Alpine: small, and its base already ships OpenSSL 3, which Prisma's native
# schema engine (used by `migrate deploy`) needs. No package install required.
FROM node:20-alpine AS base
WORKDIR /app
# The schema and Prisma config must exist before `npm ci`: its postinstall runs `prisma generate`.
COPY package.json package-lock.json prisma.config.ts ./
COPY prisma ./prisma

# ---- build ----
FROM base AS build
RUN npm ci
COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN npm run build

# ---- prod-deps ----
FROM base AS prod-deps
RUN npm ci --omit=dev && npm cache clean --force

# ---- runtime ----
FROM base AS runtime
ENV NODE_ENV=production
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist

USER node
EXPOSE 3000

# Liveness: the image has no curl, so use Node's built-in fetch.
HEALTHCHECK --interval=10s --timeout=3s --start-period=30s --retries=3 \
  CMD node -e "fetch('http://localhost:'+(process.env.PORT||3000)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

# On every start: apply pending migrations, seed if the database is empty,
# then start the server. `exec` makes Node the main process, so it receives
# SIGTERM from `docker stop` directly and shuts down gracefully.
CMD ["sh", "-c", "./node_modules/.bin/prisma migrate deploy && node dist/seed/run.js && exec node dist/server.js"]
