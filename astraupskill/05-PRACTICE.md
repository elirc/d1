# 05: practice exercises

Use the `FakeSocket`, `snapshot`, `register`, and Node `assert` imports from `tests/socket-actions.test.ts`. Each exercise is a small extension; keep the database dummy and do not start `server.ts`.

**1. Room safety.** Configure `loadBoardSnapshot` to reject `private` and accept `public`. Trigger a private join, a public join, then a rejected replacement. Assert the room list is exactly `['board:public']`, no leave happened during the rejected replacement, and exactly one presence record exists.

**2. Membership heartbeat.** Trigger heartbeat for `board:public` before joining and then after joining. Assert the first event is `board:error`, presence remains empty, and the second call adds a record containing the cursor. Trigger leave and assert subsequent heartbeat is rejected again.

**3. Patch semantics.** Inject `updateCardDetails` that captures patches. Send `{title:'A'}`, `{description:null,dueAt:null}`, and a valid ISO due date. Assert the first object has no own `dueAt`; the second has both nulls; the third has a `Date`. Send `{dueAt:'tomorrow'}` and `{title:'A',unexpected:true}` and assert neither invokes the service.

**4. Move validation.** Inject `loadBoardSnapshot` and `moveCard`; send a move with no `targetColumnId`, then a complete move. Assert the first emits `board:error` and the second invokes `moveCard` with the exact board, card, target column, and neighbor values. For the service layer, `tests/card-move-position.test.ts` now does this without a database: it builds a `FakeCardRepository`, asks it for the neighbors of one board+column, and asserts `resolveMoveInsertionPoint` rejects a neighbor id from another column. Extend it with a fourth scoping case of your own.

**5. Persistence argument.** Import `buildCardUpdateSet`. With a fixed date, build a title-only set and a null-clearing set. Assert exact keys and values, including `version: 8` and the same fixed `updatedAt` reference. Explain why the old `?? undefined` implementation would fail the null assertion.

**6. Error containment.** Make `updateCardDetails` throw `Error('database unavailable')`. Trigger `card:update`, await it, and assert one safe `board:error`; there must be no thrown rejection from `trigger` and no success broadcast. Record the error payload without exposing database text.

**7. Transaction reasoning.** Read `appendBoardEvent`. Identify the `UPDATE boards SET version = version + 1 RETURNING version`, event insert, and outbox insert. State exactly which operations share `tx` and which production guarantees still require PostgreSQL tests.

**8. Safe boundary.** Propose tests for the separate Next-header and Socket.IO-handshake adapters in an HTTP integration harness. There is no cookie session verifier in this demo. Mark them proposed: the finite D1 test injects the session function because a socket unit test has no request context.

**9. Neighbor edge.** Add a service fixture with two columns and a card in each. Move a card using a neighbor from the other column and assert the rejection leaves the fixture unchanged. This is now runnable: `tests/card-move-position.test.ts` ships the `FakeCardRepository` and the eight assertions (other column, other board, archived neighbor, bracketed insert, tail insert, no-anchor append, empty column, fixture unchanged after a rejection). Run `npm test` and read it, then add the case it does not cover: what should happen when `targetAfterCardId` names the moving card itself?

**10. Red-first failure lab.** Work through the three deliberate breakages in [04-TESTING-AND-DEBUGGING](04-TESTING-AND-DEBUGGING.md) ("Failure lab: make it red on purpose"). For each, record the assertion text and the file:line before restoring the code. Do not skip this because the tests already pass - watching them fail is the exercise.