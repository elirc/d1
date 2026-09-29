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
