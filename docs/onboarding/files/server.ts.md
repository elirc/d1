# `server.ts`

## What This File Is For
This file is the runtime bootstrap for the app. It wires Next.js request handling, starts Socket.IO, optionally enables Redis adapter for multi-instance scaling, schedules background work, and starts the HTTP server.

## Why This File Matters
It defines how HTTP and realtime transport coexist in one process. Most architecture discussion depends on this topology: API routes are Next handlers, while realtime events arrive through Socket.IO on the same server socket.

## Key Exports / Main Units
- `start()` (internal async bootstrap)
  - Builds the app, creates HTTP server, wires Socket.IO, registers handlers, starts background loops.
- `app`, `handler`, `io`, `httpServer`
  - Internal instances for request handling and realtime channels.

## How It Works
- `next({ dev })` prepares Next.
- `createServer` wraps the Next request handler.
- `new SocketIOServer(httpServer, { path: "/api/socket.io", transports: [...] , cors })` enables browser connections from the app.
- If `REDIS_URL` exists, it creates pub/sub adapters so socket rooms can be shared across processes.
- On each socket connection (lines 35-44), copies handshake headers into a `Headers` object and calls `registerBoardSocket(socket, { getSessionUser: () => getSessionUserFromHeaders(requestHeaders) })`. If registration rejects (for example identity resolution fails), the socket is disconnected.
- `startPresencePurgeLoop(io)` begins periodic presence inactivity sweeps.
- `setInterval(..., OUTBOX_DISPATCH_INTERVAL_MS)` runs outbound webhook dispatch in the background.

## How It Connects To Other Files
- Imports and calls `registerBoardSocket` and `startPresencePurgeLoop` from `src/lib/socket/actions.ts`.
- Imports `dispatchOutboxEvents` from `src/lib/outbox/dispatcher.ts`.
- Relies on Next route handlers already defined in `src/app/*`.
- Reads runtime env vars used by multiple layers (PORT, SOCKET_PORT, REDIS_URL, OUTBOX_DISPATCH_INTERVAL_MS).

## Important Design Choices
- One process handles both SSR/API and socket I/O, which reduces infra complexity for development and small deployments.
- Redis adapter is conditional, preserving local simplicity while allowing horizontal scaling.
- Periodic dispatch loop in-process keeps architecture simple but introduces process-level coupling.

## Things A Junior Dev Should Notice
- If Redis is enabled, all instances must share Redis state for rooms.
- Any crash/restart can pause outbox retries until the next interval.
- Socket.IO `path` and `transports` are explicit, matching client connect options.

## Code Review Lens
- Correctness risks: the outbox interval (lines 48-50) is started in every process; with two instances (the Redis-adapter setup) both dispatch the same undelivered rows, because `dispatchOutboxEvents` selects without locking. The interval also does not wait for the previous run to finish.
- Security: `cors: { origin: "*" }` (line 26) accepts socket connections from any origin, and identity is whatever `x-user-*` headers the client sends.
- Edge cases: port environment collisions and missing env var defaults.
- Maintainability: background job and socket setup in one file may get noisy as more jobs are added.
- Error handling: bootstrap rejects stop app with non-zero exit; there is no internal restart logic.
- Testability: hard to unit-test due to global process/network setup.

## Common Change Scenarios
- Add a new background periodic job
  - Check frequency config and ensure work is idempotent across process restarts.
- Add a new Socket.IO namespace/namespace options
  - Verify client path/match and CORS policy consistency.
- Enable TLS or different host binding
  - Confirm deployment expectations and proxy headers.
- Introduce graceful shutdown
  - Add cleanup for intervals and active sockets.

## Suggested Exercises
- Trace how a card move event flows from browser to this file and back into socket listeners.
- Add a startup log for active adapters and discuss what you'd expect in local vs production.
- Think through what happens if outbox dispatch takes longer than the interval.
- Find where `startPresencePurgeLoop` emits updates and verify every emitted event reaches connected clients.

## Observed Facts vs Inference
- Observed from code: this file boots Next + Socket.IO in one process and always starts both presence purge and outbox intervals.
- Inference / likely intent: it prioritizes developer velocity and small-team deploy simplicity over strict process isolation for background work.

