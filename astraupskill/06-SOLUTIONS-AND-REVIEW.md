# 06: Complete solutions and review

The checked-in regression module is `tests/socket-actions.test.ts` (133 lines): imports and the `FakeSocket` class at lines 1-31, the fixture `user` and `snapshot()` at 33-37, `register()` at 39-55, and the four tests at 57-79, 81-100, 102-123 and 125-133. Read it in place rather than from a copy here - an earlier version of this chapter pasted the whole file, which only invited drift. The second file, `tests/card-move-position.test.ts` (96 lines), holds the `FakeCardRepository` and eight move-position cases. Together that is the 12-case suite `npm test` runs.

Exercises 1 and 2 map to the first two tests. The fake logs calls rather than implementing a real room adapter. A failed initial join must record no join or presence write; a failed replacement must not record a leave. Heartbeat before membership must report an error with no touchPresence call, and leave/disconnect must call cleanup. The arrays intentionally retain history, so their lengths describe observations rather than current production membership counts.

Exercise 3 maps to the third test. The captured patch objects show three different meanings: omission, explicit null, and a valid Date. The two invalid requests must leave the number of service calls unchanged. Exercise 5 maps to the fourth test, which checks the exact argument object produced by the helper used in Drizzle .set. It proves no own dueAt key for omission and an explicit null for clearing. The helper itself does not execute SQL or validate an entire API request.

## Exercise 4: proposed handler extension

The following additional Node test is a complete proposed extension inside the same test file, using the helpers already in that file. It is not part of the shipped 12-case suite. It checks argument forwarding, not the real service's foreign-column rejection. The snapshot includes the source card because the handler locates it before calling moveCard. The field name is targetAfterCardId; neighborCardId is not part of this event contract.

```ts
test("practice: move arguments reach the service only with a target", async () => {
  const socket = new FakeSocket();
  const calls: unknown[] = [];
  const now = new Date("2030-01-01T00:00:00.000Z");
  await register(socket, {
    loadBoardSnapshot: async () => ({
      ...snapshot("b"),
      columns: [{ id: "col-1", title: "Todo", orderKey: "a", wipLimit: null,
        cards: [{ id: "c", title: "Move", description: null, dueAt: null,
          orderKey: "a", version: 1, columnId: "col-1", createdAt: now, updatedAt: now }] }]
    }),
    moveCard: async (value) => { calls.push(value); return { orderKey: "b", version: 4 }; }
  });
  await socket.trigger("board:move-card", { boardId: "b", cardId: "c" });
  assert.equal(calls.length, 0);
  assert.equal(socket.emitted.at(-1)?.event, "board:error");
  await socket.trigger("board:move-card", {
    boardId: "b", cardId: "c", targetColumnId: "col-2", targetAfterCardId: "n"
  });
  assert.deepEqual(calls, [{ boardId: "b", cardId: "c", targetColumnId: "col-2",
    targetAfterCardId: "n", actorId: user.id, expectedCardVersion: undefined,
    expectedBoardVersion: undefined }]);
});
```

The fake move service accepts the target to isolate the handler contract. It does not establish that col-2 or n exists. That is exactly why the separate storage exercise needs its own valid destination and neighbor records, plus the actual service implementation.

## Exercise 6: proposed error-containment extension

This method also belongs inside the same test file and is not part of the shipped suite. The inner card:update catch handles the service rejection and emits the fixed message; the outer onAsync wrapper is a broader fallback. The error should produce neither a success broadcast nor raw database details.

```ts
test("practice: service failure becomes a safe card error", async () => {
  const socket = new FakeSocket();
  await register(socket, { updateCardDetails: async () => { throw new Error("database unavailable"); } });
  await socket.trigger("card:update", { boardId: "board-a", cardId: "card-1",
    expectedVersion: 1, patch: { title: "Changed" } });
  assert.equal(socket.emitted.at(-1)?.event, "board:error");
  assert.equal(socket.emitted.at(-1)?.payload.error, "Unable to update card");
  assert.deepEqual(socket.broadcasts, []);
});
```

## Exercises 7-9: model design answers

For transaction reasoning, identify the database connection at each call. updateCardDetails starts db.transaction and passes tx to appendBoardEvent. The helper increments the board row, inserts the event, reads webhook subscriptions and inserts outbox rows on that executor. An atomic increment avoids allocating two events from the same previously read version, but a single SQL statement does not make unrelated operations transactional. Existing archive, restore, template and role paths pass the database executor without an enclosing transaction. They remain separate repair opportunities. The updateCardDetails mock test does not prove PostgreSQL locking or rollback.

For identity, test the two adapters separately: a Next HTTP request supplies headers() to getSessionUserFromHeaders, while server.ts converts handshake headers to a Headers object for the socket path. A future integration test should use a disposable user table and explicitly verify which identity is resolved. Missing, forged and repeated headers need a real session policy before deployment. The current demo trusts headers and can create a fallback user. Neither a fake socket nor a compiled server proves authentication.

For the neighbor scenario, build boardA with columnsA1/A2, sourceC inA1, and a neighborN in another column or board. Call the real moveCard with A2 as target and N as targetAfterCardId. Assert rejection and compare independent before/after snapshots of card column/order/version, board version, events and outbox. Use a disposable database transaction or a faithful repository adapter; a mock moveCard that always returns success cannot prove its own authorization guard. Also add a positive neighbor inA2 so the fixture demonstrates an allowed move. This is an integration design answer, not an implemented PostgreSQL test.

Review each failure by its first observable side effect. Permission must precede room membership; patch validation must precede the service call; target validation must precede storage mutation. Keep successful and rejected examples together so a blanket refusal cannot pass the suite. Existing empty-patch behavior, concurrent joins, revocation after joining and multi-tab presence require further policy decisions. These limits are useful learning tasks rather than evidence supplied by the unit tests.

## Exercise 7: the exact call-site split

`grep -n "appendBoardEvent(" src/lib/services/board-service.ts` prints the definition (84) and eight calls. Three pass `tx` (309 `createCard`, 426 `moveCard`, 487 `updateCardDetails`); five pass `db` (521 archive, 572 restore, 615 template create, 646 template apply, 678 role change). Note that `applyTemplate` is worse than "not transactional": it calls `createCard` (its own transaction, which already appends a `card_created` event) and then appends a second `template_applied` event outside it, so one user action produces two board versions and a crash between them leaves a card with no `template_applied` record.

## Exercises 11-14: model review comments

**11 - version counters.** *What:* `moveCard` compares `params.expectedBoardVersion` (a `boards.version` value) with `card.version` (`board-service.ts:351-352`). *Impact:* the guard is meaningless in both directions. Board versions increase on every event, so a stale client's board version is usually still larger than any one card's version and the check passes; conversely, a client that emits before `board:state` arrives sends `boardVersion: 0` (the ref overwrite at `useBoardSocket.ts:99`) and is rejected against any card. *Fix:* compare against `boards.version` read in the same query, or drop the board check and rely on the card-version predicate at line 410, which is the real optimistic lock. *Test design:* extract the decision into a pure helper (the same move the course made for `resolveMoveInsertionPoint`) and table-test `(boardVersion, cardVersion, expected)` triples.

**12 - restore scope.** *What:* `restoreCard` writes `columnId: targetColumnId` (line 563) where `targetColumnId` may be the caller-supplied `overrideColumnId` (line 547), and nothing checks that column belongs to `boardId`. The FK at `schema.ts:96-98` only proves the column exists somewhere. *Impact:* an editor of board A who knows a column id from board B can make a board-A card render nowhere on A (its column is not in A's snapshot) - a data-integrity bug and a cross-tenant reference. *Fix:* reuse the `columns.id = ? AND columns.boardId = ?` query from `moveCard` (377-382). *Test design:* integration test with two boards; assert the restore rejects and the card row is unchanged.

**13 - archive and versions.** *What:* `archiveCard`'s `.set` (513-516) has no `version` bump; `updateCardDetails` reads `{ version }` only (460-464) and does not filter `isArchived`. *Impact:* edits to archived cards succeed silently; and since the archive UPDATE (510-519) and `appendBoardEvent(db, ...)` (521) are separate statements without a transaction, a failure in between leaves state with no event. *Fix:* bump `version` in archive/restore, wrap both in `db.transaction` and pass `tx`, and add `eq(cards.isArchived, false)` to the update predicate.

**14 - unconsumed events.** *What:* the server emits `board:event:ack` in seven places (`grep -rn "board:event:ack" src`), but `useBoardSocket` registers listeners only for `connect`, `board:state`, `presence:change`, `board:event`, `board:events-delta`, `board:error` and `disconnect` (`useBoardSocket.ts:73-79`). The delta payload is raw `board_events` rows (`type: "card_moved"`, newest first, `board-service.ts:242-258`), while `applyRemoteEvent` only matches `"card:moved"` (`BoardSurface.tsx:68`). *Impact:* the sender's `baseBoard` is never updated from its own ack (it relies on the optimistic overlay), and reconnect replay changes nothing. Even remote `card:moved` events are applied with `toAfterCardId: null` (`BoardSurface.tsx:74`), so collaborators see moved cards at the bottom of the column until a refresh. *Fix:* map audit rows to the `SocketEvent` union server-side, order ascending, and handle the ack. *Test design:* a pure test of `applyRemoteEvent` would need it exported first - say so in the review rather than claiming coverage.
