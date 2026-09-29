# `src/lib/db/index.ts`

## What This File Is For
This file bootstraps the Drizzle ORM database client and exports a singleton `db` instance used across services and handlers.

## Why This File Matters
It centralizes database connectivity and schema binding, which prevents duplicated connection logic and keeps service code focused on business behavior.

## Key Exports / Main Units
- `db`
  - A Drizzle client created from a Node Postgres `Pool` and app schema.

## How It Works
- Reads `DATABASE_URL` from environment.
- Throws a hard error if missing to fail fast on startup.
- Creates `Pool({ connectionString: url })`.
- Calls `drizzle(pool, { schema })` where `schema` is imported from `./schema`.

## How It Connects To Other Files
- All service modules import `db` for query and transaction execution (`src/lib/services/*`, socket handlers, dispatcher, etc.).
- Imports table/type definitions from `src/lib/db/schema.ts`.
- Uses environment contract from deployment/runtime configuration.

## Important Design Choices
- Fails fast when DB config is missing, which avoids silently running with undefined persistence.
- Uses shared schema object for type safety and consistent table mappings.
- Uses singleton export because most app modules assume one primary connection object.

## Things A Junior Dev Should Notice
- This file assumes process-level singleton lifetime; repeated usage in serverless contexts can behave differently than long-running servers.
- Any schema evolution requires coordination between this file and generated migration/build scripts.

## Code Review Lens
- Correctness risks: none in logic, but startup failure mode should be intentional.
- Edge cases: stale pool state in long-lived dev server or after network changes.
- Testability: hard global can complicate integration tests without dependency injection.
- Security: DB URL comes from env and should not be logged.

## Common Change Scenarios
- Add read-replica support
  - Need separate pools and explicit read/write routing.
- Add ORM plugin options
  - Ensure migrations and generated types remain in sync.
- Switch to different driver
  - Rework query APIs and transaction assumptions across services.

## Suggested Exercises
- Write down all places in code that import `db`; identify if any can run before boot and what error would appear.
- Simulate missing `DATABASE_URL` and observe startup behavior.
- Add a small initialization guard/log that also verifies schema import succeeded.

## Observed Facts vs Inference
- Observed from code: the app has one global database client and no retry wrapper here.
- Inference / likely intent: this is tuned for a simple deployment model where DB configuration and startup are controlled by environment.

