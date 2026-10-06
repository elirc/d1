# `src/lib/services/auth.ts`

## What This File Is For
This file resolves the current user identity from request headers and persists/updates a local `users` record when needed.

## Why This File Matters
It is the single function that other paths rely on for actor identity, so it directly affects access control assumptions and user attribution in events.

## Key Exports / Main Units
- `AuthenticatedUser` type
  - Defines the fields expected by the rest of the app when a user identity is resolved.
- `getSessionUser()`
  - Reads request headers, resolves user, upserts a DB record if needed, and returns normalized user object.

## How It Works
- Reads optional headers like `x-user-id`, `x-user-email`, `x-user-name`, `x-user-avatar`.
- If `x-user-id` exists, queries `users` and returns existing row if found.
- If missing, falls back to creating/updating a user row using fallback email and ID values.
- Uses `onConflictDoUpdate` on `users.id` to keep identity fields fresh.
- Returns a header-built fallback object only if the upsert returns no rows (lines 56-63); a failed insert throws rather than falling back.

## How It Connects To Other Files
- `getSessionUser` (reads `next/headers`) is imported by the page and route handlers and is the default identity in `src/lib/socket/actions.ts`; `server.ts` imports `getSessionUserFromHeaders` directly and injects it, because a socket callback has no Next request context.
- `board-service` depends on it indirectly because higher layers pass actor IDs into service methods.
- Uses `src/lib/db/schema.ts` table `users`.

## Important Design Choices
- Header-based identity model favors integration/testing scenarios where reverse proxy injects identity headers.
- Fallback creation logic enables smooth local/developer flows when identity headers are incomplete.
- Upsert prevents stale avatars/names from drifting when headers change.

## Things A Junior Dev Should Notice
- This is a trust boundary: if headers are user-controlled, this is insecure.
- It can create a DB user when none exists, which changes data integrity assumptions.
- A hardcoded fallback ID/email pattern exists and may accidentally collide if not governed carefully.

## Code Review Lens
- Security risk: verify source and validation of identity headers.
- Identity collapse: with no `x-user-id`, every caller becomes the same all-zero UUID user (line 37), and the upsert overwrites that user's name/email on each request.
- Edge cases: duplicate IDs or malicious header values.
- Maintainability: identity contract is implicit; consumers should know required header names.

## Common Change Scenarios
- Add OAuth/JWT verification
  - Ensure all entry points validate consistently and remove risky trust assumptions.
- Add role or tenant fields
  - Propagate through `AuthenticatedUser` and service permission lookups.
- Change fallback identity behavior
  - Audit who created these accounts and whether they should be upserted.

## Suggested Exercises
- Add defensive validation for email format and reject impossible values.
- Trace where `getSessionUser` return values are written into audit rows.
- Propose an alternative with secure cookie/session tokens and compare complexity.
- Add unit cases for missing headers and existing user updates.

## Observed Facts vs Inference
- Observed from code: identity is resolved from headers and persisted in Postgres on first use.
- Inference / likely intent: this is a lightweight dev-leaning auth bridge that is intentionally minimal today and likely to be replaced.

