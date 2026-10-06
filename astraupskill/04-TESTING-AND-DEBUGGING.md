# 04: test the boundaries without a live service

The D1 regression uses Node's built-in test runner with `tsx`: `npm run test` invokes `node --import tsx --test tests/socket-actions.test.ts tests/card-move-position.test.ts` (exact command below). `FakeSocket.handlers` stores the actual registered callbacks. `trigger` awaits the callback, so an async rejection would fail the test rather than disappear in an unhandled promise. (Most handlers are wrapped by `onAsync`, `src/lib/socket/actions.ts:103-111`, which already catches and converts a rejection into `board:error` - so in practice a thrown service error shows up as an emitted event, not a test failure.) The fixture records `joined`, `left`, `emitted`, and `broadcasts`; presence is an array supplied through `touchPresence` and returned by `listPresence`.

Test setup imports `BoardSocketDependencies` as a type and dynamically imports `registerBoardSocket` after setting a dummy `DATABASE_URL`. The registration call receives a fixture user, a controlled snapshot loader, and no-op or recording functions for presence. This is significant: the test is not calling a copied handler or a production server. It reaches the same event registration code the server uses and proves which injected calls occur.

The expected matrix is concrete. Unauthorized join: zero room joins, zero presence writes, one `board:error`. Authorized join: one `board:board-a` join and one presence record. Heartbeat before join: one error and no additional presence. Heartbeat after join: a second presence update. Leave: one leave and one removal. Disconnect after a new join: the removal list contains both cleanup calls. Card title-only: one service call whose patch has no `dueAt` property. Null: a property whose value is exactly `null`. Valid date: a `Date` with ISO value `2030-01-01T00:00:00.000Z`. Invalid date and unknown field: two errors, service call count unchanged.

The persistence argument test imports `buildCardUpdateSet` from card-update-set.ts, the actual helper called by the board service and passes a fixed `now`. It asserts `{title, updatedAt, version}` has no `dueAt`, then asserts `{description:null,dueAt:null}` contains both explicit nulls. This is an argument-level regression for the object passed to Drizzle `.set`; it does not open PostgreSQL. A future repository integration test should stub the exact imported `db` object or use a disposable PostgreSQL schema. Do not report this test as that stronger test.

When a test fails, inspect the serialized object with `Object.hasOwn`, not only value equality: `{dueAt:undefined}` is different from an omitted column. Also count calls to the actual dependency. A passing fake can still be misleading if an alias resolves to another module instance; this harness imports the same source path as registration and injects through its documented dependency object.

## The exact test command

The regression suite is two explicit files handed to Node's runner through `tsx`; there is no watcher and no config file to discover. From `package.json`, `scripts.test`:

```bash
npm run test
# node --import tsx --test tests/socket-actions.test.ts tests/card-move-position.test.ts
```

## The injection seam, in code

The test never re-implements the handler. It hands fakes to the real
`registerBoardSocket` (`tests/socket-actions.test.ts:39-55`; abridged - the real
function also declares `let loadCount = 0; const presence: any[] = [];` and
returns `{ presence, getLoadCount }`):

~~~ts
async function register(socket: FakeSocket, overrides: Partial<BoardSocketDependencies> = {}) {
  process.env.DATABASE_URL ??= "postgres://test:test@localhost:5432/test";
  const { registerBoardSocket } = await import("../src/lib/socket/actions.ts");
  const deps: BoardSocketDependencies = {
    getSessionUser: async () => user,
    loadBoardSnapshot: async (boardId) => { loadCount += 1; return snapshot(boardId); },
    listAuditLog: async () => [],
    touchPresence: (value) => { presence.push(value); },
    removePresence: () => undefined,
    listPresence: () => presence,
    ...overrides,
  };
  await registerBoardSocket(socket as unknown as Socket, deps);
}
~~~

Two details are load-bearing. The dynamic `import` happens *after*
`DATABASE_URL` is set, because the module builds its database client at import
time. And `overrides` is spread last, so one test can make
`loadBoardSnapshot` reject while everything else stays realistic.

The authorization-order assertion is what proves the fix, and it asserts on
the socket, not on the service:

~~~ts
assert.deepEqual(socket.joined, ["board:board-a"]);
assert.deepEqual(socket.left, []);
~~~

A denied replacement join must add no room and remove none. Asserting "the
snapshot loader threw" would not have caught the original bug at all: the old
code joined the room first and then threw.

## Failure lab: make it red on purpose

Do these one at a time, and write down the exact failing assertion before you
restore the code. The pre-change originals are in `snapshots/` if you need to
compare.

1. **Break omitted-vs-null.** In `src/lib/services/card-update-set.ts`,
   replace the `description` presence check with the old form:

   ~~~ts
   update.description = patch.description ?? undefined;
   ~~~

   Run `npm test`. Expect the persistence-argument test (the fourth case in
   `tests/socket-actions.test.ts`) to fail - but on its **first** assertion,
   the title-only case, not the explicit-clear case. The unconditional
   assignment now puts an own `description: undefined` key on every set
   object, and `assert.deepEqual` from `node:assert/strict` treats
   `{description: undefined, title, ...}` as different from `{title, ...}`.
   The diff shows `+   description: undefined`. If you comment out that first
   assertion and rerun, the explicit-clear assertion fails too, because
   `null ?? undefined` is `undefined`: a user clearing a description would
   silently keep the old text. Two different bugs from one line. Restore it.
   (Verified 2026-10-06 by running the original test body against the mutated
   helper.)

2. **Break the authorization order.** In `src/lib/socket/actions.ts`, move the
   `socket.join(...)` / `touchPresence(...)` calls *above* the
   `loadBoardSnapshot(...)` await inside `board:join`. Run `npm test`. Expect
   the first test to fail on `socket.joined` - a rejected join leaves the
   socket subscribed to a board it may not read. Restore it.

3. **Break board scoping on moves.** In
   `src/lib/services/card-move-position.ts`, delete the `targetIndex < 0`
   guard. Run `npm test`. Expect **four** failures in
   `tests/card-move-position.test.ts`: one per scoping rule (other column,
   other board, archived card) plus "a rejected move leaves the fake
   repository unchanged", which also relies on `assert.throws`. The four
   positive-path cases keep passing - without the guard, an unknown neighbor
   silently yields `{ left: undefined, right: <first key> }` and the card is
   placed at the top of the column instead of being rejected. (Verified
   2026-10-06: 4 pass / 4 fail.) Restore it.

A guard you have never watched fail is a guard you are trusting on faith.
This lab converts three of them into things you have seen with your own eyes.
