# `src/app/api/boards/[boardId]/route.ts`

## What This File Is For
This API route exposes board snapshot reads for a board ID and returns the current board aggregate in JSON.

## Why This File Matters
It is one of the main HTTP integration points and demonstrates consistency between page rendering and API responses.

## Key Exports / Main Units
- `GET(req, context)`
  - Loads boardId from route params and current user from headers/session helper.
  - Returns `loadBoardSnapshot` payload as JSON.
- `DELETE()` stub
  - Currently returns `501 Not Implemented`, making intent explicit for future expansion.

## How It Works
- Reads route params asynchronously.
- Resolves authenticated actor via `getSessionUser()`.
- Delegates all business logic to `loadBoardSnapshot` in board service.
- Delegates permission validation to service-level checks.
- Wraps result in `NextResponse.json(board)`.

## How It Connects To Other Files
- Delegates to `src/lib/services/board-service.ts` for query logic and permission checks.
- Delegates session resolution to `src/lib/services/auth.ts`.
- Shares output contract with `src/components/board/BoardSurface.tsx` initial state and other fetch callers.

## Important Design Choices
- Keep route surface thin and push business logic into services.
- Keep error behavior consistent with read calls from other entry points.
- Explicitly returning `501` for unimplemented delete avoids accidental silent acceptance.

## Things A Junior Dev Should Notice
- Query param context includes Promise-based route params.
- The API and page loader can return the same shape, which is useful for client refresh behavior.
- Unimplemented actions should be explicit, not hidden.

## Code Review Lens
- Correctness risks: check for accidental overexposure of board data fields.
- Edge cases: stale snapshots when a client relies on version reconciliation and does not pass version.
- Maintainability: avoid adding mutation logic in this file because it bypasses centralized versioning and conflict checks.
- Security: ensure permission checks remain in service layer, and route never trusts query params alone.

## Common Change Scenarios
- Add support for archive/listing cards filter query parameters
  - Keep schema validation and enforce query defaults.
- Add pagination for very large boards
  - Ensure response shape updates remain backward compatible.
- Implement `DELETE`
  - Add explicit authorization checks and side-effect strategy.

## Suggested Exercises
- Compare this response shape against `loadBoardSnapshot` type and identify any serialization caveats.
- Add a test scenario where an unauthorized user calls GET and verify service-level denial.
- Add one optional query param and document supported defaults.

## Observed Facts vs Inference
- Observed from code: only GET is implemented; DELETE is a placeholder.
- Inference / likely intent: this route is expected to remain read-focused now and may later gain destructive operations intentionally.

