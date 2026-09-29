# 03: worked change: authorize, then mutate

Begin with the old join sequence as a concrete failure: `socket.join("board:secret")`, `touchPresence`, and only then `loadBoardSnapshot`. If the snapshot rejects, the socket is still in the room. The handler reverses the order. It first validates `boardId`, awaits `services.loadBoardSnapshot(boardId)`, and only after success leaves a previous room, joins the new room, records the board in `joinedBoards`, and touches presence. The catch emits `board:error` and does not discard the previous valid board.

Here is the actual room regression case. It belongs in tests/socket-actions.test.ts, where FakeSocket, register, snapshot and the Node imports are defined. Chapter6 includes the complete test module for reference; compare or edit the existing test instead of declaring duplicate helpers.

```ts
test("board join authorizes before room membership and preserves a valid room on failed replacement", async () => {
  const socket = new FakeSocket();
  const allowed = new Set(["board-a"]);
  const state = await register(socket, {
    loadBoardSnapshot: async (boardId) => {
      if (!allowed.has(boardId)) throw new Error("Board access denied");
      return snapshot(boardId);
    },
  });

  await socket.trigger("board:join", { boardId: "board-secret" });
  assert.deepEqual(socket.joined, []);
  assert.equal(state.presence.length, 0);
  assert.equal(socket.emitted.at(-1)?.event, "board:error");

  await socket.trigger("board:join", { boardId: "board-a" });
  assert.deepEqual(socket.joined, ["board:board-a"]);
  assert.equal(state.presence.length, 1);
  await socket.trigger("board:join", { boardId: "board-secret" });
  assert.deepEqual(socket.joined, ["board:board-a"]);
  assert.deepEqual(socket.left, []);
  assert.equal(state.presence.length, 1);
});
```

The same test tries a rejected replacement after the successful join. `socket.left` remains empty and the fake still records only one presence write, demonstrating that cleanup is not performed until a replacement has been authorized. A later `board:leave` removes the room and presence; a second join followed by `disconnect` removes it again. A heartbeat for `board-x` before membership emits `board:error` and never calls `touchPresence`.

The card path has the same discipline. An event patch is parsed first. An unknown key such as `{dropTable:true}` or a non-date string produces an error and leaves the injected `updateCardDetails` call count unchanged. A title-only patch reaches the service as `{title:"Renamed"}`. An explicit clear reaches it as `{dueAt:null}`. A valid ISO value reaches it as a `Date`, which means the service can pass it directly to Drizzle. The service then builds its `.set` object with own-property checks, so a nullable clear survives the second boundary. The source makes no claim that the fake socket proves real network framing; it proves ordering and payload semantics at the registered handler boundary.

## Follow-up change: the move rule became testable

`moveCard` decided a card's destination position inline:

~~~ts
let left: string | undefined;
let right: string | undefined;
if (params.targetAfterCardId) {
  const targetIndex = neighbors.findIndex((c) => c.id === params.targetAfterCardId);
  if (targetIndex < 0) throw new Error("Neighbor card does not belong to target column");
  left = neighbors[targetIndex]?.orderKey;
  right = neighbors[targetIndex + 1]?.orderKey;
} else {
  left = neighbors.at(-1)?.orderKey;
}
const nextOrder = rankBetween(left, right);
~~~

Every line of that is a pure decision over an array, but it sat between two
database calls, so the only way to test it was to stand up PostgreSQL. It now
lives in `src/lib/services/card-move-position.ts`:

~~~ts
export function resolveMoveInsertionPoint(
  neighbors: MoveNeighbor[],
  targetAfterCardId?: string | null,
): MoveInsertionPoint {
  if (!targetAfterCardId) {
    return { left: neighbors.at(-1)?.orderKey, right: undefined };
  }
  const targetIndex = neighbors.findIndex((candidate) => candidate.id === targetAfterCardId);
  if (targetIndex < 0) throw new Error("Neighbor card does not belong to target column");
  return { left: neighbors[targetIndex]?.orderKey, right: neighbors[targetIndex + 1]?.orderKey };
}
~~~

and `moveCard` calls it:

~~~ts
const { left, right } = resolveMoveInsertionPoint(neighbors, params.targetAfterCardId);
const nextOrder = rankBetween(left, right);
~~~

Behavior is identical. What changed is where the board-scoping rule can be
proved: because `neighbors` was already filtered to this board and this target
column by the query, a neighbor id from another column, another board, or an
archived card is simply absent from the array, so `findIndex` returns -1 and
the move is rejected before any write. `tests/card-move-position.test.ts` pins
all three cases with an in-memory repository fake. This is the same move
Astra made with `buildCardUpdateSet`: pull the decision out of the I/O so the
decision can have a test.

The non-null assertion that used to be on the conflict path is gone too:

~~~ts
// before
throw new DomainConflictError("Conflict while updating", current.version, params.expectedVersion!);
// after: narrowed once at the top of the function
const expectedVersion = params.expectedVersion;
if (expectedVersion === undefined) throw new Error("expectedVersion required");
...
throw new DomainConflictError("Conflict while updating", current.version, expectedVersion);
~~~

`!` tells the compiler to stop asking; narrowing answers the question. The
guard was already there - the assertion existed only because the compiler
could not see through `params.` into the closure.
