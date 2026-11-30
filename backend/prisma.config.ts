// Prisma CLI configuration (migrate, generate, seed).
// The CLI does not read .env by itself; dotenv loads it for local runs.
// In Docker there is no .env file and the variables come from the environment.
import 'dotenv/config';
import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    // Used by `prisma migrate reset` and `prisma db seed`. dotenv (above) has
    // already loaded .env into this process, and the seed inherits it.
    seed: 'tsx src/seed/run.ts',
  },
  datasource: {
    url: process.env['DATABASE_URL'],
  },
});
