import 'dotenv/config';
import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: '../Database/schema.prisma',
  migrations: {
    path: '../Database/migrations',
    seed: 'prisma db execute --file ../Database/seed/seed.sql',
  },
  // Not env(): `prisma generate` must work before DATABASE_URL is configured.
  datasource: { url: process.env.DATABASE_URL ?? '' },
});
