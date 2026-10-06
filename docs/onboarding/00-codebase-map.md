# Codebase Map

A real-time collaborative Kanban board: Next.js 14.2 App Router for pages and a few HTTP routes, a custom Node server that mounts Socket.IO on the same port, Drizzle ORM over PostgreSQL, and optional Redis for the Socket.IO adapter. About 2,600 lines of TypeScript; two test files, no database needed to run them.

## Entry points

| Entry | File | What it does |
|---|---|---|
| Process | `server.ts:16-57` | `next({ dev })`, one `http.createServer`, Socket.IO at path `/api/socket.io` with `cors: { origin: "*" }` (line 26), Redis adapter only when `REDIS_URL` is set (29-33), a presence purge loop (46) and an outbox dispatch interval (48-50). `npm run dev` runs `tsx watch server.ts`, not `next dev`. |
| Socket connection | `server.ts:35-44` | Copies handshake headers into a `Headers` object and calls `registerBoardSocket(socket, { getSessionUser: () => getSessionUserFromHeaders(headers) })`. |
| Board page | `src/app/board/[boardId]/page.tsx:5-11` | Server component: `getSessionUser()` then `loadBoardSnapshot()`, renders `BoardSurface`. |
| HTTP routes | `src/app/api/boards/route.ts` (POST creates a board), `src/app/api/boards/[boardId]/route.ts` (GET snapshot, DELETE returns 501), `src/app/api/boards/[boardId]/events/route.ts` (GET audit log, `?afterVersion=`), `src/app/api/auth/route.ts` (placeholder message) | All mutations other than board creation go over the socket, not HTTP. |

## Layers and the files that own them

- **Client** - `src/components/board/BoardSurface.tsx` keeps a `baseBoard` plus a `useOptimistic` overlay (lines 92-93), emits moves on drag end (179-228), and applies remote events with `applyRemoteEvent` (66-78). `src/hooks/useBoardSocket.ts` owns the socket lifecycle, a 15 s heartbeat (28-38), and a board-version ref that it stamps onto every outgoing payload (99).
- **Transport** - `src/lib/socket/actions.ts`: `registerBoardSocket` wires 11 client events plus `disconnect`. Only `card:update` validates its payload with Zod (19-23, 255); the other mutation handlers pass payload fields straight to services.
- **Domain** - `src/lib/services/board-service.ts` (687 lines): `createBoard`, `loadBoardSnapshot`, `listAuditLog`, `createCard`, `moveCard`, `updateCardDetails`, `archiveCard`, `restoreCard`, `createTemplate`, `applyTemplate`, `updateRole`. Every one starts with `getBoardRoleForUser` (66-70). Two pure helpers were extracted for testing: `card-update-set.ts` and `card-move-position.ts`.
- **Permissions** - `src/lib/services/permissions.ts` (owner/editor may edit and move; all three roles may "comment", though nothing calls `canComment`) and `membership.ts` (role lookup).
- **Identity** - `src/lib/services/auth.ts`: identity comes from `x-user-*` request headers; there is no session verification. See the review checklist.
- **Persistence** - `src/lib/db/index.ts` throws at import time if `DATABASE_URL` is missing (5-8), which is why tests set a dummy URL before importing. `src/lib/db/schema.ts` defines 15 tables; the services touch `users`, `boards`, `board_members`, `columns`, `cards`, `board_events`, `outbox`, `webhook_subscriptions` and `board_templates`. Labels, assignees, checklist items, comments and attachments exist in the schema only.
- **Background work** - `src/lib/outbox/dispatcher.ts` polls undelivered `outbox` rows and POSTs them; `src/lib/presence/manager.ts` is a module-level in-memory map.

## How data flows

- **Read:** page or `GET /api/boards/:id` -> `loadBoardSnapshot` (`board-service.ts:175-236`) -> role check, board row, non-archived columns, non-archived cards -> cards grouped by column in memory.
- **Mutation (move):** drag end (`BoardSurface.tsx:179`) -> `emit("board:move-card")` -> handler (`actions.ts:191-247`) reloads the snapshot to find the source column -> `moveCard` (`board-service.ts:325-441`) -> card UPDATE guarded by `version` + `appendBoardEvent(tx)` in one transaction -> `board:event` to the room, `board:event:ack` to the sender.
- **Version allocation:** `appendBoardEvent` (`board-service.ts:84-136`) runs `UPDATE boards SET version = version + 1 RETURNING version`, inserts a `board_events` row, and inserts one `outbox` row per webhook subscription.
- **Reconnect:** `board:join` with a `boardVersion` lower than the snapshot's -> `listAuditLog(afterVersion)` -> `board:events-delta`. The client does not currently understand those rows (see the checklist).
- **Webhooks:** every `OUTBOX_DISPATCH_INTERVAL_MS` (default 5 s) -> `dispatchOutboxEvents` -> POST `{ id, payload }` -> mark delivered, or bump `attempts` and push `nextAttemptAt` out by `min(attempts*30s, 10min)` (`dispatcher.ts:45`).
- **Presence:** join/heartbeat -> `touchPresence` -> `presence:change` to the room; every 15 s `purgeInactivePresence` marks users idle after 30 s without a heartbeat (`manager.ts:7`, `actions.ts:377-385`).

## Invariants the code actually enforces

- A socket joins a board room only after `loadBoardSnapshot` succeeds for that user (`actions.ts:128-137`).
- Card edits and moves use optimistic concurrency on `cards.version`: the UPDATE includes `eq(cards.version, <read version>)` (`board-service.ts:410`, `479`) and an empty result becomes `DomainConflictError`.
- Card order is a LexoRank string (`src/lib/lexorank/index.ts`, `rankBetween` at line 84), so a move writes one row.
- Omitted patch fields stay untouched; explicit `null` clears (`card-update-set.ts:17-20`).

## Invariants people assume but the code does not enforce

- "Every mutation is transactional" - false for archive, restore, template and role paths (they call `appendBoardEvent(db, ...)`).
- "The board-version check catches stale clients" - `moveCard` compares a board version with a card version (`board-service.ts:350-353`).
- "Remote clients converge" - only `card:moved` is applied remotely, and always at the end of the target column (`BoardSurface.tsx:68-75`).
- "Presence works across instances" - the Redis adapter shares rooms, but presence state is per-process memory (`manager.ts:8`).

## Where to go next

[01-reading-order](01-reading-order.md) for a guided path, [02-review-checklists](02-review-checklists.md) for verified review findings, and the hands-on course in [`astraupskill/`](../../astraupskill/README.md).
