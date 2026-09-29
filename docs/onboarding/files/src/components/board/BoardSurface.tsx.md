# `src/components/board/BoardSurface.tsx`

## What This File Is For
This is the main interactive board UI component. It renders board columns/cards, handles drag/drop, optimistic moves, socket event application, filtering, presence display, and undo/redo UX.

## Why This File Matters
It is the highest-leverage place to understand perceived state vs authoritative state and how optimistic UI can diverge and reconcile.

## Key Exports / Main Units
- `BoardSurface({ initialBoard, boardId })`
  - Default component for all interactive board behavior.
- `applyBoardMove`, `applyRemoteEvent`
  - Pure functions that mutate board snapshots locally for optimistic and remote event updates.
- Internal state:
  - `baseBoard`, `optimisticBoard`, `presence`, `conflictMessage`, `filter`, `boardVersion`.
- Socket handlers and command stack usage via `useBoardSocket`, `useCommandStack`.

## How It Works
- Initializes with `initialBoard` from server and uses `useOptimistic` for client-side immediate moves.
- Drag end flow:
  - compute source and target,
  - apply optimistic move locally,
- push command to local stack,
  - emit `board:move-card` with expected versions.
- Receives remote socket events and applies them with `applyRemoteEvent` to `baseBoard`.
- Replaces local board when full snapshot arrives through `onBoardState`.
- Refreshes from API on conflict notifications.
- Maintains URL filters and applies them per-column using `applyBoardFilters`.
- Displays presence count and optional conflict message.

## How It Connects To Other Files
- Receives data from `src/app/board/[boardId]/page.tsx`.
- Uses socket connection from `src/hooks/useBoardSocket.ts`.
- Uses command stack from `src/hooks/useCommandStack.ts` for undo/redo.
- Uses board presentation child components (columns/cards).
- Works with socket event payload shapes produced by `src/lib/socket/actions.ts`.

## Important Design Choices
- `useOptimistic` gives immediate feedback while deferring reconciliation to server.
- Keeping `baseBoard` and optimistic view separate avoids mutating authoritative response data directly.
- Undo/redo is command-stack based but mapped to socket emits rather than local state reversal only.
- Filtering is view-level only, meaning underlying board state remains unchanged.

## Things A Junior Dev Should Notice
- Undo/redo payloads are simplified; they do not restore additional card fields, only move command shape.
- Conflict response currently triggers full refresh instead of replay-only merge.
- In event application, only `card:moved` is handled explicitly; many event types may require extension later.
- There are two representations of board state (`baseBoard` and optimistic), which can be confusing if not tracked carefully.

## Code Review Lens
- Correctness risks: local optimistic updates can produce false success when service rejects.
- Edge cases: moving to empty columns, stale filter state while refreshing, and disconnected socket behavior.
- Maintainability: high cognitive complexity if more board event types are added; extract reducer pattern early.
- Missing validation: `onDragEnd` assumes board columns/IDs are still consistent after async state changes.
- State consistency: boardVersion state drives outgoing versioning and must remain synced with applied events.

## Common Change Scenarios
- Add card details editing from the board surface
  - Ensure event type and reducer handling are added in both outbound and inbound flows.
- Add reorder within filtered view
  - Make sure filtered subsets don’t break source/target indexes.
- Improve undo/redo semantics
  - Distinguish semantic inverse commands and server state reconciliation boundaries.

## Suggested Exercises
- Add instrumentation to count how often local optimistic moves get corrected.
- Add handling for `card:updated` remote events and trace visible behavior.
- Replace stringly-typed event checks with a reducer map and compare readability.
- Write a scenario where two quick moves happen quickly and observe version values.

## Observed Facts vs Inference
- Observed from code: this component applies optimistic board moves immediately and handles conflicts by forcing a refresh.
- Inference / likely intent: prioritizing responsiveness and learning-oriented simplicity over strict guaranteed determinism in all edge collision cases.

