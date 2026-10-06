# `src/app/board/[boardId]/page.tsx`

## What This File Is For
This is a page-level server component for an individual board route. It loads the current user, fetches the board snapshot by ID, and renders `BoardSurface`.

## Why This File Matters
It is a clean example of server-first composition in App Router and shows where server authority starts before handing control to an interactive client component.

## Key Exports / Main Units
- `default async function BoardPage(props: { params: Promise<{ boardId: string }> })`
  - Resolves route params, loads session user, loads board data, and returns a typed component prop.

## How It Works
- Types `params` as a `Promise` and awaits it. That is the Next 15 convention; on the installed Next 14.2.30 `params` is a plain object, and `await` on a non-promise simply returns it, so the code works on both.
- Calls `getSessionUser()` from service layer.
- Calls `loadBoardSnapshot(boardId, user.id)` from domain service.
- Renders `<BoardSurface initialBoard={snapshot} boardId={...} />` so the page can render immediately with server-fetched state.

## How It Connects To Other Files
- Upstream: invoked when routing to `/board/{boardId}`.
- Downstream: passes data into `src/components/board/BoardSurface.tsx`.
- Dependencies: `src/lib/services/auth.ts`, `src/lib/services/board-service.ts`.

## Important Design Choices
- Keeps heavy logic in services rather than component-level code.
- Uses server data fetching so the first paint has data. Note that `useBoardSocket` then sends `board:join`, which loads the snapshot a second time and replaces it via `board:state`.
- Relies on per-request user resolution in a helper instead of React context.

## Things A Junior Dev Should Notice
- Data enters the UI from a trusted server call only; user edits then flow back through socket/API.
- This file is tiny intentionally: small route files with narrow responsibility are easier to reason about.
- If user loading fails, this route inherits failure behavior from `getSessionUser`/`loadBoardSnapshot` rather than custom UI fallback.

## Code Review Lens
- Correctness risks: missing error boundaries for unauthorized users.
- Edge cases: nonexistent board IDs and stale params; these are handled indirectly by service errors.
- State consistency: snapshot version is passed down and seeds the client-side reconciliation system.
- Testability: difficult to mock if you don’t isolate service calls.
- Validation: no boardId format validation here; assumes service handles it.

## Common Change Scenarios
- Add query-driven filters to initial board load
  - Also update client search-param behavior to avoid server/client mismatch.
- Add loading/permission-specific error page copy
  - Confirm where errors are thrown and how they bubble.
- Change from server component to client component
  - Revisit auth strategy and initial fetch latency.

## Suggested Exercises
- Add a safe fallback message for not-found or permission-denied errors from `loadBoardSnapshot`.
- Trace what happens if `loadBoardSnapshot` throws versus returning `null`.
- Add a typed helper around the board param to make invalid IDs explicit.

## Observed Facts vs Inference
- Observed from code: this page fetches data server-side and renders a client component with initial props.
- Inference / likely intent: this is optimized for SEO/faster first paint and avoids an initial empty-state flash on the board page.

