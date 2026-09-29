# `src/lib/socket/actions.ts`

## What This File Is For
This file registers all Socket.IO board-event handlers and translates socket messages into service calls and broadcasts.

## Why This File Matters
It is the realtime command boundary where optimistic client actions become authoritative server-side mutations and where conflict responses are distributed to collaborators.

## Key Exports / Main Units
- `registerBoardSocket(socket)`
  - Installs handlers for board join/leave/heartbeat, moves, updates, create/archive/restore, templates, and permission updates.
- `roomName(boardId)`
  - Canonical room identifier helper.
- `startPresencePurgeLoop(io)`
  - Starts periodic inactive-presence updates.

## How It Works
- On connection, resolves actor using `getSessionUser()`.
- `board:join`
  - Joins room, updates presence, emits `board:state`, `presence:change`, and optional `board:events-delta` if client reports older version.
- `board:move-card`, `card:update`, `card:create`, `card:archive`, `card:restore`
  - Delegate to board service and broadcast `board:event` with payloads; also emit `board:event:ack`.
- On `DomainConflictError`, emits `board:error` with both server/client version numbers.
- `board:heartbeat`
  - Updates presence with cursor/hover state and broadcasts presence to room.
- `board:leave` and disconnect
  - Remove presence and notify room changes.

## How It Connects To Other Files
- Uses `src/lib/services/board-service.ts` for mutations and snapshots.
- Uses `src/lib/presence/manager.ts` for real-time user presence state.
- Uses auth from `src/lib/services/auth.ts`.
- Emits/receives events handled by `src/hooks/useBoardSocket.ts`.

## Important Design Choices
- Keeps socket contract typed with `ClientToServerPayloads` for predictable inputs.
- Uses room-scoped broadcast to limit updates to relevant collaborators.
- Sends both immediate ack and broadcast so sender can reconcile quickly.
- Emits presence changes on join/leave/heartbeat plus periodic purge.

## Things A Junior Dev Should Notice
- `board:join` sends both snapshot and delta in the same connect flow.
- `board:error` is only emitted for domain conflicts in move path; other service errors can bubble differently.
- `fromOrder` is emitted as empty string in move events created here, so consumer code should avoid depending on it.
- `board:move-card` loads snapshot first to validate source column membership before service call.

## Code Review Lens
- Correctness risks: payload validation is implicit; malformed payloads could reach service functions.
- Edge cases: disconnect cleanup depends on finally-like disconnect event firing reliably.
- Maintainability: large handler map can grow; extract handlers as separate functions when adding features.
- Error handling: not all branches uniformly return after conflict handling.
- Security: role checks are service-level, but payload IDs and board IDs still need sanity constraints.

## Common Change Scenarios
- Add a new board event (e.g., comment created)
  - Add input type, auth/membership checks, persistence, and broadcast shape together.
- Harden heartbeat payload
  - Add schema validation and backpressure for high-frequency updates.
- Improve error payloads
  - Include operation codes but keep user-facing and internal fields separate.
- Add audit logs for socket failures
  - Add contextual logs with boardId and actorId.

## Suggested Exercises
- Trace conflict handling from `board:move-card` through `DomainConflictError` and client refresh path.
- Add a guard for malformed `cardId`/`boardId` before hitting service methods.
- Identify all events that mutate state and group them for a permissions audit.
- Compare emitted payload fields against expected reducer logic in client handlers.

## Observed Facts vs Inference
- Observed from code: this handler file both validates session state and orchestrates broadcasting through Socket.IO.
- Inference / likely intent: consistency over strict event schema validation to keep implementation speed high while the protocol is still stabilizing.

