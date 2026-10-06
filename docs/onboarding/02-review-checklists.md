# Code Review Checklists

Each section pairs a review question with what this codebase actually does today, with a `file:line` you can open. Items marked **open** are real defects in the current code; use them as calibration - if your review of a similar change would not have caught them, adjust your checklist. Verified against the source on 2026-10-06.

## Services and transactions

- **Do related writes share one transaction?** `createCard`, `moveCard` and `updateCardDetails` wrap the entity write and `appendBoardEvent(tx, ...)` in `db.transaction` (`src/lib/services/board-service.ts:288`, `401`, `474`). **Open:** `archiveCard`, `restoreCard`, `createTemplate`, `applyTemplate` and `updateRole` issue separate statements on `db` (calls at 521, 572, 615, 646, 678). A failure after the first write leaves state with no event.
- **Is work done outside the transaction that the transaction depends on?** **Open:** `createCard` reads the last `orderKey` (279-286) before opening its transaction (288), so two concurrent creates in one column can compute the same key. Its last-card query also does not exclude archived cards.
- **Is every version check comparing like with like?** **Open:** `moveCard` compares `expectedBoardVersion` with `card.version` (350-353). The card-version predicate in the UPDATE (410) is the check that actually works.
- **Does every mutation bump the version it should?** **Open:** `archiveCard` and `restoreCard` change the card without touching `cards.version` (510-519, 559-570), so an edit made against the pre-archive version still succeeds.
- **Is every id scoped to the board?** `createCard` and `moveCard` verify the column belongs to the board (272-277, 377-382) and `resolveMoveInsertionPoint` rejects foreign neighbors. **Open:** `restoreCard` accepts `overrideColumnId` unchecked (546-548).

## HTTP routes

- **Do errors map to the right status?** None of the routes catch service errors. `GET /api/boards/:id` (`src/app/api/boards/[boardId]/route.ts:5-10`) lets "Board access denied" escape, so a non-member gets a 500 rather than a 403/404.
- **Is input validated before the service?** `POST /api/boards` checks only `payload?.title` (`src/app/api/boards/route.ts:8-10`). `?afterVersion=abc` on the events route becomes `Number("abc")` = `NaN` (`events/route.ts:11`), which is falsy, so `listAuditLog` silently returns the whole history.
- **Are list endpoints bounded?** `listAuditLog` has no `limit` (`board-service.ts:242-258`); the full event history of a busy board is returned on every reconnect delta.

## Socket handlers

- **Is the payload validated at the boundary?** Only `card:update` uses Zod (`src/lib/socket/actions.ts:19-23`, `255`). `card:create`, `card:archive`, `card:restore`, both template events and `permissions:update` pass raw fields to services (288-366). A missing `boardId` there reaches `getBoardRole` as `undefined`.
- **Are authorization and transport ordered correctly?** Yes for join: snapshot first, then `socket.join` (128-137). Heartbeat requires prior membership (175). Mutations rely on the service-level role check, which runs on every call.
- **Is the client told the truth?** `onAsync` turns any thrown error into a generic `board:error` (103-111) - good for not leaking database text. But `board:move-card` swallows non-conflict errors without emitting anything (235-246: the `catch` only emits for `DomainConflictError`, then `return`s), so the client's optimistic move is never corrected.
- **Is anyone listening?** **Open:** `board:event:ack` is emitted seven times and never subscribed to in `src/hooks` or `src/components`.

## Client state

- **Are remote events applied faithfully?** **Open:** `applyRemoteEvent` handles only `card:moved` and inserts at the end of the column (`src/components/board/BoardSurface.tsx:66-78`); create, update, archive, restore and permission events are ignored until a refresh.
- **Does reconnect replay work?** **Open:** the delta is raw audit rows with `type: "card_moved"` in descending version order (`board-service.ts:242-258`); the client matches `"card:moved"` (`BoardSurface.tsx:68`).
- **Is the version sent the version meant?** `useBoardSocket`'s `emit` overwrites any `boardVersion` in the payload with its own ref (`src/hooks/useBoardSocket.ts:99`), which is 0 until the first `board:state`.
- **Is every error a conflict?** All `board:error` events, including validation errors, go to `onConflict`, which shows "Conflict: ..." and refetches the board (`BoardSurface.tsx:138-141`).
- **Does undo carry concurrency info?** Undo/redo re-emit `board:move-card` without `expectedCardVersion` (251-257, 277-283), so they bypass the card-version check and always win.

## Identity and permissions

- **Where does identity come from?** Request headers only: `x-user-id`, `x-user-email`, `x-user-name`, `x-user-avatar` (`src/lib/services/auth.ts:14-17`). Anyone who can reach the server can claim any user id.
- **What happens with no identity?** The code upserts a user with the all-zero UUID (`auth.ts:36-54`), so every anonymous caller shares one account - and becomes `owner` of any board it creates.
- **Can a non-owner change roles?** No - `updateRole` requires `owner` (`board-service.ts:663-664`). But an owner can demote themselves or the last owner; nothing prevents a board with no owner.
- **Is the socket server open cross-origin?** `cors: { origin: "*" }` (`server.ts:26`). Combined with header-based identity, any page can drive the API if it can set those headers (browsers will not set custom headers on a plain WebSocket upgrade, but the polling transport and non-browser clients can).

## Background work

- **Can two instances deliver the same webhook?** Yes. `dispatchOutboxEvents` selects due rows with no lock (`src/lib/outbox/dispatcher.ts:13-17`); with two server processes (the setup the Redis adapter is for), both POST the same row. Delivery is at-least-once; receivers must dedupe on the `id` field.
- **Do retries stop?** No maximum attempts and no dead-letter state; backoff caps at 10 minutes (line 45). Non-2xx responses are treated as failures (32-34). There is no request timeout, so one hanging endpoint delays the rest of the batch.
- **Do intervals overlap?** `setInterval` in `server.ts:48-50` fires every 5 s whether or not the previous dispatch finished.
- **Is presence shared?** No - module-level map (`src/lib/presence/manager.ts:8`); behind a load balancer each instance sees only its own sockets' users.

## Tests

- **What is covered?** 12 cases: socket handler ordering and patch semantics with a `FakeSocket` (`tests/socket-actions.test.ts`), and move-position scoping with an in-memory fake (`tests/card-move-position.test.ts`).
- **What is not?** Anything that needs PostgreSQL: transactions, the version predicate, `appendBoardEvent`, `restoreCard` scoping, the dispatcher. Also the client (`applyRemoteEvent` is not exported, so it cannot be unit-tested without a small refactor). Every **open** item above is untested.
