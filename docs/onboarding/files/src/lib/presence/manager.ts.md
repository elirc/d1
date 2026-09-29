# `src/lib/presence/manager.ts`

## What This File Is For
This module tracks active users and cursor/hover metadata per board in process memory.

## Why This File Matters
Presence behavior often looks simple in UI but is timing-sensitive in realtime apps. This file shows in-memory state models and expiration logic.

## Key Exports / Main Units
- `touchPresence(payload)`
  - Creates/updates presence and marks user active.
- `setPresenceInactive(boardId, userId)`
  - Marks a user inactive after heartbeat timeout.
- `removePresence(boardId, userId)`
  - Removes user from a board map.
- `listPresence(boardId)`
  - Returns current snapshot of known users.
- `purgeInactivePresence()`
  - Scans all boards, marks stale users inactive, returns changed entries.

## How It Works
- Keeps a module-level `states: { [boardId]: Map<userId, BoardPresence> }`.
- `touchPresence` stores last seen timestamp, cursor, and hover context.
- `purgeInactivePresence` compares `lastSeenAt` against `INACTIVITY_MS` and flips `isActive`.
- Socket layer emits `presence:change` from join/leave/heartbeat and purge loops.

## How It Connects To Other Files
- Imported and used only in `src/lib/socket/actions.ts`.
- Types are based on `BoardPresence` in `src/lib/types.ts`.
- UI consumption happens via socket events in `src/components/board/BoardSurface.tsx`.

## Important Design Choices
- In-memory approach minimizes complexity and DB hits.
- Separate `isActive` from removal: users remain listed but with inactive flag.
- Stale threshold is fixed constant (`INACTIVITY_MS`).

## Things A Junior Dev Should Notice
- State is ephemeral: restarting the process loses presence instantly.
- `setPresenceInactive` updates but does not emit directly; caller is expected to emit.
- `touchPresence` merges missing fields from existing state, preserving cursor/hover continuity.
- Removal and inactivity are two different semantics (gone vs present-but-idle).

## Code Review Lens
- Correctness risks: stale `lastSeenAt` string format and timezone handling in comparisons.
- Edge cases: concurrent updates across Node worker threads/processes not represented.
- Performance: full scan of all boards each purge call can grow with scale.
- Security: server trusts payload-provided names/avatars.
- Maintainability: fixed constants reduce configurability.

## Common Change Scenarios
- Add board-specific inactivity thresholds
  - Thread thresholds through board settings and keep defaults backward compatible.
- Add presence persistence
  - Introduce Redis and replace process-local map with shared store.
- Add explicit user roles in presence payload
  - Ensure both join and delta payloads include role semantics.

## Suggested Exercises
- Trace from `board:heartbeat` to rendered status in `BoardSurface`.
- Simulate two tabs same user and one stale heartbeat path.
- Add a debug list of inactive users and reason about user experience tradeoffs.

## Observed Facts vs Inference
- Observed from code: presence state is not persisted and is global per process.
- Inference / likely intent: this is an optimization for collaborative UX before cross-instance synchronization becomes a hard requirement.

