# Recommended Reading Order

This reading order is staged to build confidence quickly and then deepen understanding of concurrency and correctness.

## Stage 1 — Start with entry points

- `src/app/board/[boardId]/page.tsx`
  - Why first: in 7 lines it shows the whole read path - `getSessionUser()`, `loadBoardSnapshot()`, and the snapshot handed to `BoardSurface` as `initialBoard`.
  - What to learn: server component data fetching, typed props, minimal orchestration.
- `src/app/api/boards/[boardId]/route.ts`
  - Why second: it shows the simplest HTTP read endpoint and how the board service is reused by UI and API paths.
  - What to learn: request→service→DB shape and error propagation expectations.

Checkpoint: After Stage 1, you should understand how a board read starts and what shape reaches the client.

## Stage 2 — Understand data contracts and persistence

- `src/lib/db/schema.ts`
  - Why now: these models explain what the app is actually storing and what invariants it can enforce.
  - What to learn: IDs, relations, board event history, and versioning fields.
- `src/lib/db/index.ts`
  - Why now: this anchors where the service layer and handlers connect to actual persistence.
  - What to learn: environment wiring and central DB export pattern.

Checkpoint: After Stage 2, you should understand what data exists and how services read/write it.

## Stage 3 — Learn service-level domain behavior

- `src/lib/services/board-service.ts`
  - Why now: most business behavior and side effects are centralized here.
  - What to learn: transactions, version checks, permission checks, and event generation.

Checkpoint: After Stage 3, you should be able to trace one command from input to DB state transitions.

## Stage 4 — Learn realtime orchestration

- `src/lib/socket/actions.ts`
  - Why now: this is the real-time command router and conflict reporting hub.
  - What to learn: event payload contracts, room-based broadcast, and async service delegation.
- `src/hooks/useBoardSocket.ts`
  - Why now: this is the client bridge that sends/receives socket events.
  - What to learn: reconnect behavior, local version tracking, and handler wiring.

Checkpoint: After Stage 4, you should understand how one user action becomes a shared state event.

## Stage 5 — Understand optimistic UI flow and interaction complexity

- `src/components/board/BoardSurface.tsx`
  - Why last: this is where conflicts, optimistic moves, presence display, and user-visible state updates come together.
  - What to learn: optimistic rendering, remote event application, and reconciliation strategies.

Checkpoint: After Stage 5, you should understand why UI can feel immediate even when server updates are asynchronous.

## Stage 6 — Explore observability and background side effects

- `src/lib/outbox/dispatcher.ts`
  - Why now: it decouples core mutations from webhook delivery and teaches retry/backoff tradeoffs.
  - What to learn: at-least-once assumptions and failure accounting.
- `src/lib/presence/manager.ts`
  - Why now: this file shows a lightweight in-memory collaborative state model.
  - What to learn: heartbeat lifecycle, expiry windows, and eventual cleanup.

Checkpoint: After Stage 6, you should understand the support systems around the happy path.

## Tracing exercises

1. Trace a card move:
   - UI drag end in `BoardSurface` (`BoardSurface.tsx:179-228`) → `useBoardSocket` `emit` (`useBoardSocket.ts:98-100`) → `board:move-card` handler (`actions.ts:191-247`) → `moveCard` (`board-service.ts:325-441`) → card UPDATE + `appendBoardEvent(tx)` → `board:event` to the room → `applyRemoteEvent` on other clients (`BoardSurface.tsx:66-78`).
2. Trace permission-influenced read:
   - API/route or page load → `loadBoardSnapshot` → `getBoardRoleForUser` → membership lookup.
3. Trace one stale-client recovery:
   - Socket `board:join` with `boardVersion` (`src/lib/socket/actions.ts:152-155`) → snapshot load → `listAuditLog` delta query → `board:events-delta` → `onDelta` in `src/hooks/useBoardSocket.ts:66-70` → `applyRemoteEvent`.
   - What you should find: the replay changes nothing. The rows carry `type: "card_moved"` while `applyRemoteEvent` matches `"card:moved"` (`src/components/board/BoardSurface.tsx:68`). Write down why, then compare with exercise 14 in `astraupskill/05-PRACTICE.md`.
4. Trace webhook side effect:
   - `appendBoardEvent` writes outbox rows (`board-service.ts:111-133`) → interval in `server.ts:48-50` → `dispatchOutboxEvents` (`src/lib/outbox/dispatcher.ts:9-56`) → POST, then `deliveredAt` or a retry schedule.

