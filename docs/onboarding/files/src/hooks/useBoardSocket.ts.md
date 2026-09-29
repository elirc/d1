# `src/hooks/useBoardSocket.ts`

## What This File Is For
This hook creates a Socket.IO client for a board, subscribes to server events, tracks a local board version, and exposes a typed `emit` helper.

## Why This File Matters
It demonstrates how client state integrates with realtime and why version tracking matters for conflict recovery.

## Key Exports / Main Units
- `useBoardSocket(boardId, handlers)`
  - Connects socket, emits join payload, listens for state/event/error messages.
- `emit(event, payload)`
  - Appends current `boardVersion` automatically to outgoing payloads.
- Handler map:
  - `onBoardState`, `onPresence`, `onEvent`, `onConflict`.

## How It Works
- On mount (or board change), creates a socket with path `/api/socket.io`.
- Sets up a heartbeat interval (15s) with null cursor and column markers.
- On `connect`, emits `board:join` with latest known version.
- Receives:
  - `board:state` to replace local snapshot and version.
  - `board:event` and `board:events-delta` to apply remote changes.
  - `presence:change` to update collaborator list.
  - `board:error` to surface conflict details.
- Cleans up listeners, emits `board:leave`, disconnects, and clears heartbeat on unmount.

## How It Connects To Other Files
- Socket server counterpart is `src/lib/socket/actions.ts`.
- Uses types from `src/lib/types.ts`.
- Consumed in `src/components/board/BoardSurface.tsx`.
- Supports route-level pages that provide boardId context.

## Important Design Choices
- Keeps board version in a ref instead of state to avoid frequent rerenders while still preserving current value for emits.
- Uses `useEffect` dependencies and handler object directly, so handler identity stability should be handled by caller.
- Emits conflict-aware payloads automatically for all outgoing messages.

## Things A Junior Dev Should Notice
- Dependency array includes `handlers` object, so caller should memoize to avoid excessive reconnect churn.
- Event listeners are attached once per hook lifecycle; interval cleanup is essential.
- Uses `as SocketEvent` casts in places where runtime shape is trusted.

## Code Review Lens
- Correctness risks: stale handler references if parent re-renders without stable callbacks.
- Edge cases: socket reconnect after tab switch may replay stale version incorrectly.
- Maintainability: mixed responsibilities (connection lifecycle + event mapping + conflict refresh triggers).
- Error handling: only high-level conflict handler receives errors; unknown errors may be silent.
- Testability: integration-style behavior is harder than unit-level validation.

## Common Change Scenarios
- Add new inbound event type
  - Extend `on` listeners and map to handlers and reducer logic.
- Improve typing on handlers
  - Replace `any` with discriminated unions from `SocketEvent`.
- Improve presence heartbeat payload
  - Coordinate payload contract with server and adjust frequency if needed.

## Suggested Exercises
- Modify emit flow to include a client-generated correlation ID and trace it end-to-end.
- Add a guard so events are ignored when `boardId` mismatches current tab state.
- Add a debug mode that logs event ordering for last 20 messages and analyze mismatches.

## Observed Facts vs Inference
- Observed from code: this hook performs socket setup/cleanup and event wiring in one effect.
- Inference / likely intent: this is intentionally lightweight to keep component ergonomics simple, sacrificing stricter typing in some branches.

