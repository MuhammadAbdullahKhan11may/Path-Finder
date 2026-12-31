# Path Finder database

PostgreSQL, managed with Prisma 7. Run every command from `Back_End/`, where the Prisma CLI is configured (`prisma.config.ts`).

- `schema.prisma`: the models
- `migrations/`: applied in order; never edit one that has been applied
- `seed/seed.sql`: one demo student for local use, `demo@pathfinder.local` / `Demo@12345`

## First-time setup

1. Copy `Back_End/.env.example` to `Back_End/.env` if it does not exist, and fill in `DATABASE_URL`, `JWT_SECRET` and `GEMINI_API_KEY`.
2. `npm run setup` installs packages, creates the database if needed, applies migrations and builds the API.
3. `npm run db:seed` adds the demo student (optional).
4. `npm start` runs the API. Check http://localhost:3000/api/health.

## Changing the schema

Edit `schema.prisma`, then run `npm run db:migrate -- --name what_changed` and `npm run build`, which also updates the generated database client.

## Models

`User` has one `StudentProfile` and many `Assessment`, `Recommendation` and `ChatMessage` rows. A `Recommendation` belongs to the `Assessment` it was made from. Deleting a user deletes everything they own.

`studentId` in `Assessment` and `Recommendation` is the `User.id`, so a student can take the assessment before filling in a profile.

## Tests

`npm test` builds the API and tests it against `TEST_DATABASE_URL`, which must be a separate database with the migrations applied. The tests refuse to run without it, or if it is the same as `DATABASE_URL`. Tests remove the accounts they create. Gemini is replaced by a local stand-in, so no key is used.
