# `src/lib/services/board-service.ts`

## What This File Is For
This is the main domain service for board behavior. It handles reads and writes for boards, columns, and cards, including permissions, conflict detection, and audit/outbox side effects.

## Why This File Matters
Most correctness and business semantics live here. If this file is wrong, the whole product state (UI and persistence) becomes inconsistent.

## Key Exports / Main Units
- `DomainConflictError`
  - Carries `serverVersion` and `clientVersion` for conflict reporting.
- `loadBoardSnapshot(boardId, actorId)`
  - Reads board, columns, and cards as ordered aggregates.
- `createBoard`, `createCard`, `moveCard`, `updateCardDetails`, `archiveCard`, `restoreCard`
  - Main mutation primitives with role checks.
- `createTemplate`, `applyTemplate`
  - Template persistence and cloning path.
- `listAuditLog`
  - Returns events since optional version for replay.
- `appendBoardEvent` (internal)
  - Increments board version and writes event + outbox records.
- `createTemplate` etc.

## How It Works
- All mutating operations check actor role via `getBoardRoleForUser` and dedicated assertions (`canEdit`, `canMove`).
- `createBoard`, `createCard`, `moveCard` and `updateCardDetails` use `db.transaction`; `archiveCard`, `restoreCard`, `createTemplate`, `applyTemplate` and `updateRole` do not, and pass the shared `db` to `appendBoardEvent` (lines 521, 572, 615, 646, 678).
- Mutations mostly:
  - verify membership/targets
  - compute ordering (`rankAfter`, `rankBetween`)
  - write entity row(s)
  - write event row and maybe outbox records via `appendBoardEvent`.
- Concurrency handling is version-based:
  - expected card version can throw `DomainConflictError` when stale. The expected *board* version check (lines 350-364) compares the client's board version with `card.version`, a different counter - treat it as a known defect, not a working guard.
  - Move/update returns conflict errors instead of silent overwrite.
- `loadBoardSnapshot` composes list queries and rehydrates columns + cards in memory.

## How It Connects To Other Files
- Called by route handlers and socket handlers.
- Uses schema tables from `src/lib/db/schema.ts` and DB client from `src/lib/db/index.ts`.
- Uses permissions helpers in `src/lib/services/permissions.ts` and membership lookup in `src/lib/services/membership.ts`.
- Outbox writes integrate with `src/lib/outbox/dispatcher.ts` via rows.
- UI receives mutation effects indirectly through socket handlers.

## Important Design Choices
- Strong split between role checks and mutation logic.
- Event-driven side effects with explicit append-only board event history.
- Optimistic concurrency via versions (`boardEvents.version`, `cards.version`) instead of row locking.
- `rankAfter` and `rankBetween` allow stable ordering in drag/drop without full renumbering.

## Things A Junior Dev Should Notice
- `appendBoardEvent` (lines 84-136) increments the board version with `version + 1 ... RETURNING` and inserts the event and outbox rows on whatever executor it is given. Version and history stay in sync only on the three transactional paths.
- `moveCard` delegates neighbor lookup to `resolveMoveInsertionPoint` (`card-move-position.ts`), which rejects a neighbor outside the destination column, and guards the UPDATE with `eq(cards.version, card.version)` (line 410).
- `restoreCard` accepts an `overrideColumnId` without checking it belongs to the board (lines 546-548), and neither archive nor restore bumps `cards.version`.
- `restoreCard` defaults to first available column if original target is missing.
- `toCardPayload` uses `unknown` to avoid forcing strict event payload typing.

## Code Review Lens
- Correctness risks: missing permission checks on any new mutation path.
- Edge cases: moving/archiving deleted columns or cards across stale local state.
- Maintainability: broad service file with many branches; consider extracting command handlers as operations grow.
- Missing validation: no explicit Zod validation before writes in this layer.
- Race conditions: verify both transaction and version checks cover all callers.
- State consistency: clients must reconcile board version carefully after event replay.

## Common Change Scenarios
- Add WIP limit enforcement
  - Add check in `moveCard`/`createCard` and ensure event payload includes rejected reason.
- Add label updates
  - Extend schema, payload typing, and event handling contracts together.
- Add hard delete
  - Decide event representation and whether `isArchived` remains as soft-delete path.
- Refactor version strategy
  - Evaluate impact on all `expected*Version` branches.

## Suggested Exercises
- Trace one call to `moveCard` from socket payload to final board version returned.
- Write down the invariants `DomainConflictError` protects and why blind overwrites are prevented.
- Add a test case where expected card version mismatches.
- Simulate stale boardVersion in `moveCard` and verify the error shape includes both versions.

## Observed Facts vs Inference
- Observed from code: all board mutations are centralized here with explicit conflict errors.
- Inference / likely intent: this module intentionally doubles as both domain model and command handler to keep behavior explicit before scaling into more formal CQRS.

