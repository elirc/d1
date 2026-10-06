# D1 collaborative Kanban: safe board mutations

This course follows the D1 Next/Socket.IO board from the project source. The central rule is that identity, board authorization, room membership, and database mutation are separate boundaries. A socket is allowed to join a room only after `loadBoardSnapshot(boardId)` succeeds for the current session user. The card patch boundary then preserves the difference between an omitted property and an explicit `null`.

Read the chapters in order: [01 map](01-CODEBASE-MAP.md), [02 concepts](02-CONCEPTS.md), [03 worked change](03-WORKED-CHANGE.md), [04 testing](04-TESTING-AND-DEBUGGING.md), [05 practice](05-PRACTICE.md), [06 solutions](06-SOLUTIONS-AND-REVIEW.md), [07 trace lab](07-TRACE-LAB.md), and [VERIFICATION](VERIFICATION.md). There are two runnable test files (12 `test(...)` cases, both listed in `package.json` `scripts.test`): `tests/socket-actions.test.ts` (4 cases) uses a `FakeSocket` that records handlers, rooms, presence, broadcasts, and errors without opening a server or database connection, and also exercises `buildCardUpdateSet` as the exact Drizzle `.set(...)` argument builder; `tests/card-move-position.test.ts` (8 cases) exercises `resolveMoveInsertionPoint` against an in-memory repository fake.

The implementation also checks move destinations against the board and rejects neighbors outside the destination column. Board event version allocation increments the board row atomically (`appendBoardEvent`, `src/lib/services/board-service.ts:84-136`); it runs on the transaction connection in `createCard`, `moveCard` and `updateCardDetails`, but `archiveCard`, `restoreCard`, `createTemplate`, `applyTemplate` and `updateRole` still pass the shared `db` handle with no enclosing transaction (lines 521, 572, 615, 646, 678). Those changes improve the source contract, but the checks do not certify PostgreSQL isolation, Redis presence, an outbox dispatcher, or a production authentication provider. `getSessionUser` remains an integration boundary: Next HTTP requests use getSessionUser to read headers; the custom socket server passes handshake headers to getSessionUserFromHeaders. The unit test injects a deterministic user. These demo headers are not authenticated cookies or a production session verifier. No real credentials or project data belong in these exercises.

## Before you start

**Prerequisites.** Comfortable TypeScript (generics you can *read*, `async`/
`await`, object spread). You do not need prior Socket.IO, Drizzle or LexoRank
knowledge - all three are defined below. You do need Node 22.x and `npm ci`.
No PostgreSQL and no Redis are required for any test in this course; the
tests inject fakes and only a syntactically valid `DATABASE_URL` is needed for
the module to construct.

**Time estimate (about a full day; this is the hardest course in its batch).**

| Chapter | Budget |
|---|---|
| 01-CODEBASE-MAP | 30 min |
| 02-CONCEPTS | 60 min |
| 03-WORKED-CHANGE | 60 min |
| 04-TESTING-AND-DEBUGGING (incl. the failure lab) | 60 min |
| 05-PRACTICE (14 exercises; 11-14 are code-reading reviews of open defects) | 3-4 h |
| 06-SOLUTIONS-AND-REVIEW | 45 min |
| 07-TRACE-LAB + VERIFICATION | 45 min |

## Vocabulary

| Term | What it means here |
|---|---|
| **LexoRank** | A string ordering scheme: every card carries an `orderKey` string, and a card is placed *between* two others by generating a string that sorts between their keys (`rankBetween`, `src/lib/lexorank/index.ts`). It means a reorder writes one row instead of renumbering the whole column. |
| **Presence** | Who is currently looking at a board, kept in memory per process (`touchPresence`, `removePresence`, `listPresence`). It is not persisted, and it is not authorization. |
| **Room** | A Socket.IO broadcast group. `socket.join("board:board-a")` makes this socket receive that board's events. Joining a room *is* getting the data, which is why authorization has to happen first. |
| **Optimistic version** | An integer on the row. A writer says "I expect version 7"; the UPDATE only matches if the row is still at 7. A mismatch is a conflict, not an overwrite. |
| **Outbox** | A table row written in the same transaction as the change, which a separate dispatcher later turns into an external effect. It exists here; no dispatcher is exercised. |
| **Transaction executor** | Either the shared `db` handle or the `tx` handle inside `db.transaction(...)`. Which one a function receives decides whether its writes are part of the enclosing transaction. |
| **DI seam** | `registerBoardSocket(socket, dependencies)` takes its service functions as an argument, so a test can pass fakes to the *real* registration function instead of re-implementing it. |
| **Omitted vs null** | `{}` means "do not touch this column"; `{description: null}` means "set this column to NULL". Any code that maps one onto the other loses a user intention. |

## Two setup traps in this repository

- `package.json` used to carry `"seed": "tsx prisma/seed.ts"`. There is no
  `prisma/` directory - this project uses Drizzle (`src/lib/db/schema.ts`,
  `drizzle.config.ts`, `npm run db:generate` / `db:migrate`). The dead script
  has been removed.
- `next.config.ts` and `next.config.mjs` both exist. Next 14.2.30 does **not**
  read a TypeScript config (that arrived in Next 15), so only
  `next.config.mjs` takes effect. `next.config.ts` now carries a `// NOT USED`
  banner. Edit the `.mjs` file.
