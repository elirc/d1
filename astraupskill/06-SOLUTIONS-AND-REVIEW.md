# 06: Complete solutions and review

The complete checked-in regression module below supplies the imports, FakeSocket class, snapshot function, registration fixture and all four tests. These are the actual executed cases, copied from tests/socket-actions.test.ts after source freeze. Read the file in place or use the excerpt to understand each helper; do not append a second copy of its declarations to the same file. The package test command selects that existing file explicitly.

Exercises1 and2 map to the first two tests. The fake logs calls rather than implementing a real room adapter. A failed initial join must record no join or presence write; a failed replacement must not record a leave. Heartbeat before membership must report an error with no touchPresence call, and leave/disconnect must call cleanup. The arrays intentionally retain history, so their lengths describe observations rather than current production membership counts.

Exercise3 maps to the third test. The captured patch objects show three different meanings: omission, explicit null, and a valid Date. The two invalid requests must leave the number of service calls unchanged. Exercise5 maps to the fourth test, which checks the exact argument object produced by the helper used in Drizzle .set. It proves no own dueAt key for omission and an explicit null for clearing. The helper itself does not execute SQL or validate an entire API request.

```ts
import assert from "node:assert/strict";
import test from "node:test";
import type { Socket } from "socket.io";
import type { BoardSocketDependencies } from "../src/lib/socket/actions";
import { buildCardUpdateSet } from "../src/lib/services/card-update-set";

class FakeSocket {
  handlers = new Map<string, (payload?: any) => unknown>();
  joined: string[] = [];
  left: string[] = [];
  emitted: Array<{ event: string; payload: any }> = [];
  broadcasts: Array<{ room: string; event: string; payload: any }> = [];

  on(event: string, handler: (payload?: any) => unknown) {
    this.handlers.set(event, handler);
    return this;
  }

  async join(room: string) { this.joined.push(room); }
  async leave(room: string) { this.left.push(room); }
  emit(event: string, payload: any) { this.emitted.push({ event, payload }); return this; }
  to(room: string) {
    return { emit: (event: string, payload: any) => { this.broadcasts.push({ room, event, payload }); return this; } };
  }

  async trigger(event: string, payload?: any) {
    const handler = this.handlers.get(event);
    assert.ok(handler, `missing handler ${event}`);
    await handler(payload);
  }
}

const user = { id: "user-1", name: "Maya", email: "maya@example.test", avatarUrl: null };

function snapshot(boardId: string) {
  return { id: boardId, title: "Board", description: null, version: 3, isArchived: false, columns: [] };
}

async function register(socket: FakeSocket, overrides: Partial<BoardSocketDependencies> = {}) {
  process.env.DATABASE_URL ??= "postgres://test:test@localhost:5432/test";
  const { registerBoardSocket } = await import("../src/lib/socket/actions.ts");
  let loadCount = 0;
  const presence: any[] = [];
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
  return { presence, getLoadCount: () => loadCount };
}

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

test("heartbeat requires membership and leave/disconnect clean every joined board", async () => {
  const socket = new FakeSocket();
  const removed: string[] = [];
  const state = await register(socket, {
    removePresence: (boardId) => { removed.push(boardId); },
  });
  await socket.trigger("board:heartbeat", { boardId: "board-x", cursor: { x: 1, y: 2 } });
  assert.equal(state.presence.length, 0);
  assert.equal(socket.emitted.at(-1)?.event, "board:error");
  await socket.trigger("board:join", { boardId: "board-a" });
  await socket.trigger("board:heartbeat", { boardId: "board-a", cursor: { x: 1, y: 2 } });
  assert.equal(state.presence.length, 2);
  await socket.trigger("board:leave", { boardId: "board-a" });
  assert.deepEqual(socket.left, ["board:board-a"]);
  assert.deepEqual(removed, ["board-a"]);

  await socket.trigger("board:join", { boardId: "board-a" });
  await socket.trigger("disconnect");
  assert.deepEqual(removed, ["board-a", "board-a"]);
});

test("card update preserves omitted dueAt, accepts null/date, and rejects unknown or malformed patches", async () => {
  const socket = new FakeSocket();
  const patches: unknown[] = [];
  let updates = 0;
  await register(socket, {
    updateCardDetails: async (value) => {
      updates += 1;
      patches.push(value.patch);
      return { updated: { id: value.cardId, version: 2 }, version: 4 };
    },
  });
  await socket.trigger("card:update", { boardId: "board-a", cardId: "card-1", expectedVersion: 1, patch: { title: "Renamed" } });
  await socket.trigger("card:update", { boardId: "board-a", cardId: "card-1", expectedVersion: 2, patch: { dueAt: null } });
  await socket.trigger("card:update", { boardId: "board-a", cardId: "card-1", expectedVersion: 3, patch: { dueAt: "2030-01-01T00:00:00.000Z" } });
  assert.deepEqual(patches[0], { title: "Renamed" });
  assert.deepEqual(patches[1], { dueAt: null });
  assert.equal((patches[2] as { dueAt: Date }).dueAt.toISOString(), "2030-01-01T00:00:00.000Z");
  await socket.trigger("card:update", { boardId: "board-a", cardId: "card-1", expectedVersion: 4, patch: { dueAt: "not-a-date" } });
  await socket.trigger("card:update", { boardId: "board-a", cardId: "card-1", expectedVersion: 4, patch: { isArchived: true } });
  assert.equal(updates, 3);
  assert.equal(socket.emitted.filter((x) => x.event === "board:error").length, 2);
});

test("card persistence argument preserves omission and carries explicit nullable clears", async () => {
  const now = new Date("2030-01-01T00:00:00.000Z");
  const omitted = buildCardUpdateSet({ title: "Renamed" }, 8, now);
  assert.deepEqual(omitted, { title: "Renamed", updatedAt: now, version: 8 });
  assert.equal(Object.hasOwn(omitted, "dueAt"), false);

  const cleared = buildCardUpdateSet({ description: null, dueAt: null }, 9, now);
  assert.deepEqual(cleared, { description: null, dueAt: null, updatedAt: now, version: 9 });
});

```

## Exercise4: proposed handler extension

The following additional Node test is a complete proposed extension inside the same test file, using the helpers above. It has not been included in the recorded four-test run. It checks argument forwarding, not the real service's foreign-column rejection. The snapshot includes the source card because the handler locates it before calling moveCard. The field name is targetAfterCardId; neighborCardId is not part of this event contract.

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

## Exercise6: proposed error-containment extension

This method also belongs inside the same test file and is not counted in the recorded tests. The inner card:update catch handles the service rejection and emits the fixed message; the outer onAsync wrapper is a broader fallback. The error should produce neither a success broadcast nor raw database details.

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

## Exercises7-9: model design answers

For transaction reasoning, identify the database connection at each call. updateCardDetails starts db.transaction and passes tx to appendBoardEvent. The helper increments the board row, inserts the event, reads webhook subscriptions and inserts outbox rows on that executor. An atomic increment avoids allocating two events from the same previously read version, but a single SQL statement does not make unrelated operations transactional. Existing archive, restore, template and role paths pass the database executor without an enclosing transaction. They remain separate repair opportunities. The updateCardDetails mock test does not prove PostgreSQL locking or rollback.

For identity, test the two adapters separately: a Next HTTP request supplies headers() to getSessionUserFromHeaders, while server.ts converts handshake headers to a Headers object for the socket path. A future integration test should use a disposable user table and explicitly verify which identity is resolved. Missing, forged and repeated headers need a real session policy before deployment. The current demo trusts headers and can create a fallback user. Neither a fake socket nor a compiled server proves authentication.

For the neighbor scenario, build boardA with columnsA1/A2, sourceC inA1, and a neighborN in another column or board. Call the real moveCard with A2 as target and N as targetAfterCardId. Assert rejection and compare independent before/after snapshots of card column/order/version, board version, events and outbox. Use a disposable database transaction or a faithful repository adapter; a mock moveCard that always returns success cannot prove its own authorization guard. Also add a positive neighbor inA2 so the fixture demonstrates an allowed move. This is an integration design answer, not an implemented PostgreSQL test.

Review each failure by its first observable side effect. Permission must precede room membership; patch validation must precede the service call; target validation must precede storage mutation. Keep successful and rejected examples together so a blanket refusal cannot pass the suite. Existing empty-patch behavior, concurrent joins, revocation after joining and multi-tab presence require further policy decisions. These limits are useful learning tasks rather than evidence supplied by the four unit tests.
