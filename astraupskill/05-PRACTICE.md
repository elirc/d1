# 05: practice exercises

Exercises 1-10 extend the existing tests. Use the `FakeSocket`, `snapshot`, `register`, and Node `assert` imports from `tests/socket-actions.test.ts`, keep the database URL a dummy, and do not start `server.ts`. Exercises 11-14 are code-review exercises on defects that are still in the code today: the deliverable is a written finding plus a test design, and the **Check** is something you can confirm by reading or grepping the repository as it is.

Every exercise has a **Goal**, an optional **Hint**, and a **Check** you can run or confirm.

## Part A - extend the unit tests (easy to medium)

**1. Room safety.**
- Goal: Configure `loadBoardSnapshot` to reject `private` and accept `public`. Trigger a private join, a public join, then a rejected replacement.
- Check: `socket.joined` deep-equals `['board:public']`, `socket.left` is `[]` after the rejected replacement, and exactly one presence record exists. Compare with the first shipped test (`tests/socket-actions.test.ts:57-79`) - yours should pass for the same reason.

**2. Membership heartbeat.**
- Goal: Trigger heartbeat for `public` before joining and then after joining; then leave and heartbeat again.
- Hint: the gate is `joinedBoards.has(payload.boardId)` at `src/lib/socket/actions.ts:175`.
- Check: the first and last heartbeats each leave `socket.emitted.at(-1)?.event === "board:error"`; only the middle one adds a presence record, and that record's `cursor` equals what you sent.

**3. Patch semantics.**
- Goal: Inject `updateCardDetails` that captures patches. Send `{title:'A'}`, `{description:null,dueAt:null}`, and a valid ISO due date; then `{dueAt:'tomorrow'}` and `{title:'A',unexpected:true}`.
- Check: `Object.hasOwn(patches[0], 'dueAt') === false`; `patches[1]` deep-equals `{description:null,dueAt:null}`; `patches[2].dueAt instanceof Date`; the service call count stays at 3 after the two invalid sends (the strict Zod schema at `actions.ts:19-23` rejects both).

**4. Move validation at the handler.**
- Goal: Inject `loadBoardSnapshot` and `moveCard`; send a move with no `targetColumnId`, then a complete move. Assert the first emits `board:error` and the second invokes `moveCard` with the exact board, card, target column, and `targetAfterCardId`.
- Hint: the shipped `snapshot()` helper returns `columns: []`. The handler looks the card up in the snapshot *before* calling the service (`actions.ts:196-209`), so with the default snapshot the complete move emits "Card not found" and `moveCard` is never called. Your `loadBoardSnapshot` override must return a column that contains the card. A worked version is in [06](06-SOLUTIONS-AND-REVIEW.md).
- Check: `calls.length === 0` after the first trigger and `1` after the second, and `calls[0].targetAfterCardId` is the id you sent.
- Service half: `tests/card-move-position.test.ts` already does the scoping rule without a database (`FakeCardRepository` + `resolveMoveInsertionPoint`). Add one more scoping case of your own; Check: `npm test` reports `# tests 13`.

**5. Persistence argument.**
- Goal: Import `buildCardUpdateSet`. With a fixed date, build a title-only set and a null-clearing set. Assert exact keys and values, including `version: 8` and the same fixed `updatedAt` reference.
- Check: your assertions pass, and you can explain *both* failures the old `?? undefined` form produces (see failure lab 1 in [04](04-TESTING-AND-DEBUGGING.md) - the first one is not the one most people predict).

**6. Error containment.**
- Goal: Make `updateCardDetails` throw `Error('database unavailable')`. Trigger `card:update`.
- Check: `trigger` resolves (no rejection); the last emitted event is `board:error` with `error === "Unable to update card"` (the fixed message at `actions.ts:284`); `socket.broadcasts` is `[]`; the string `database unavailable` appears nowhere in `socket.emitted`.

## Part B - reasoning and design (medium)

**7. Transaction reasoning.**
- Goal: Read `appendBoardEvent` (`src/lib/services/board-service.ts:84-136`). Identify the atomic board-version update, the event insert, the subscription read and the outbox insert.
- Check: your answer lists, for every caller, whether it passes `tx` or `db`. The correct split is: `tx` in `createCard` (309), `moveCard` (426) and `updateCardDetails` (487); `db` in `archiveCard` (521), `restoreCard` (572), `createTemplate` (615), `applyTemplate` (646) and `updateRole` (678). `grep -n "appendBoardEvent(" src/lib/services/board-service.ts` must give you exactly those eight call sites plus the definition.

**8. Safe identity boundary.**
- Goal: Propose tests for the two identity adapters: Next request headers (`getSessionUser`, `src/lib/services/auth.ts:73-75`) and the socket handshake (`server.ts:36-43` building `Headers` for `getSessionUserFromHeaders`).
- Check: your test list includes (a) no `x-user-id` header at all - the code falls back to the all-zero UUID at `auth.ts:37` and *upserts* that user, so every anonymous caller shares one identity; and (b) a forged `x-user-id` of an existing member, which returns that member (`auth.ts:19-34`). Mark both as proposed integration tests: they need a real `users` table.

**9. Neighbor edge.**
- Goal: Read the eight cases in `tests/card-move-position.test.ts`, then decide what should happen when `targetAfterCardId` names the moving card itself.
- Hint: within the same column the moving card is still in `neighbors` (the query at `board-service.ts:384-394` does not exclude it), so `resolveMoveInsertionPoint` brackets it between its own key and the next one.
- Check: write the test that pins your chosen behaviour; `npm test` shows it passing (if you keep current behaviour) or failing until you change `card-move-position.ts` (if you choose rejection).

**10. Red-first failure lab.**
- Goal: Work through the three deliberate breakages in [04](04-TESTING-AND-DEBUGGING.md).
- Check: for each, you recorded the failing test name and assertion before restoring - lab 1 fails on the title-only assertion, lab 2 on `socket.joined`, lab 3 produces four failures.

## Part C - review open defects (hard)

These are real issues in the code as it stands. None is covered by a test. For each, write a short review comment (what, where, impact, fix) and a test design.

**11. Two version counters compared as one.**
- Goal: Read `moveCard` at `src/lib/services/board-service.ts:350-364`. Which counter does `params.expectedBoardVersion` hold, and which counter is it compared with?
- Hint: follow the value from the client. `BoardSurface.tsx:224` passes `boardVersion`, but `useBoardSocket.ts:99` spreads the payload and then overwrites `boardVersion` with `boardStateRef.current` (0 until the first `board:state` arrives, `useBoardSocket.ts:16,51`).
- Check: your comment states that a board-level version (`boards.version`, bumped by every event) is compared with a card-level version (`cards.version`); that because board versions grow faster this check almost never fires when it should; and that a move emitted before `board:state` arrives (ref = 0) is rejected as "Board version stale" against any card at version >= 1. Bonus: note that the thrown `serverVersion` (line 361) is the board version, so the error reports a different counter from the one it compared.

**12. A restore that skips the board check.**
- Goal: Compare `restoreCard` (`board-service.ts:532-584`) with `moveCard`'s target-column check (lines 377-382).
- Check: `grep -n "does not belong" src/lib/services/board-service.ts` returns only lines 277 (`createCard`) and 382 (`moveCard`) - nothing in `restoreCard`. Your comment explains that `overrideColumnId` comes straight from the socket payload (`actions.ts:323`, no validation) and that `cards.columnId` only references `columns.id` (`src/lib/db/schema.ts:96-98`), not a board-scoped key, so a card can be restored into another board's column. Fix: reuse the same column-belongs-to-board query.

**13. Archive does not bump the card version.**
- Goal: Read the `.set(...)` in `archiveCard` (`board-service.ts:510-519`) and the pre-check in `updateCardDetails` (lines 460-472).
- Check: your comment notes that archive changes `isArchived` without incrementing `cards.version`, and `updateCardDetails` neither filters on `isArchived` nor sees a version change - so a collaborator holding the pre-archive version can still edit an archived card and the edit succeeds. Also note the archive UPDATE and its event append are two separate statements on `db` (no transaction), so a failed event insert leaves an archived card with no audit row.

**14. Events nobody consumes.**
- Goal: Follow the reconnect delta and the sender acknowledgement.
- Check: `grep -rn "board:event:ack" src` finds 7 emits, all in `src/lib/socket/actions.ts`, and `grep -rn "board:event:ack" src/hooks src/components` finds none - the sender never listens for its own ack. For the delta: `listAuditLog` returns raw `board_events` rows ordered `desc(version)` (`board-service.ts:242-258`) whose `type` is `card_moved` (underscore, `schema.ts:19`), while `applyRemoteEvent` only handles `"card:moved"` (colon, `BoardSurface.tsx:68`). Your comment should conclude that `board:events-delta` replay is currently a no-op for every event, and that even if the names matched, applying newest-first would be wrong.
