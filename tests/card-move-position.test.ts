/*
 * Runnable cover for practice exercises 4 (service half) and 9 (neighbor edge).
 *
 * Both used to be reasoning-only because `moveCard` talks to PostgreSQL. The
 * board-scoping decision inside it is now `resolveMoveInsertionPoint`, so the
 * rule can be exercised with a tiny in-memory repository fake and no database.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { resolveMoveInsertionPoint } from "../src/lib/services/card-move-position";

/** The smallest fake that behaves like the neighbor query in `moveCard`:
 * cards scoped to one board and one column, ordered by orderKey. */
class FakeCardRepository {
  constructor(
    private readonly cards: Array<{
      id: string;
      boardId: string;
      columnId: string;
      orderKey: string;
      isArchived?: boolean;
    }>,
  ) {}

  /** Mirrors the real `.where(and(eq(boardId), eq(columnId), eq(isArchived,false))).orderBy(orderKey)`. */
  neighborsIn(boardId: string, columnId: string) {
    return this.cards
      .filter((card) => card.boardId === boardId && card.columnId === columnId && !card.isArchived)
      .sort((left, right) => (left.orderKey < right.orderKey ? -1 : 1))
      .map((card) => ({ id: card.id, orderKey: card.orderKey }));
  }
}

const repository = new FakeCardRepository([
  { id: "card-a1", boardId: "board-a", columnId: "col-todo", orderKey: "a" },
  { id: "card-a2", boardId: "board-a", columnId: "col-todo", orderKey: "b" },
  { id: "card-a3", boardId: "board-a", columnId: "col-doing", orderKey: "a" },
  { id: "card-a4", boardId: "board-a", columnId: "col-todo", orderKey: "c", isArchived: true },
  { id: "card-b1", boardId: "board-b", columnId: "col-todo", orderKey: "a" },
]);

test("a neighbor from another column of the same board is rejected before any write", () => {
  const neighbors = repository.neighborsIn("board-a", "col-todo");
  assert.throws(
    () => resolveMoveInsertionPoint(neighbors, "card-a3"),
    /Neighbor card does not belong to target column/,
  );
});

test("a neighbor from another board is rejected before any write", () => {
  const neighbors = repository.neighborsIn("board-a", "col-todo");
  assert.throws(
    () => resolveMoveInsertionPoint(neighbors, "card-b1"),
    /Neighbor card does not belong to target column/,
  );
});

test("an archived card is not a usable neighbor", () => {
  const neighbors = repository.neighborsIn("board-a", "col-todo");
  assert.deepEqual(
    neighbors.map((card) => card.id),
    ["card-a1", "card-a2"],
  );
  assert.throws(
    () => resolveMoveInsertionPoint(neighbors, "card-a4"),
    /Neighbor card does not belong to target column/,
  );
});

test("inserting after the first card brackets the new rank between both neighbors", () => {
  const neighbors = repository.neighborsIn("board-a", "col-todo");
  assert.deepEqual(resolveMoveInsertionPoint(neighbors, "card-a1"), { left: "a", right: "b" });
});

test("inserting after the last card leaves the right bound open", () => {
  const neighbors = repository.neighborsIn("board-a", "col-todo");
  assert.deepEqual(resolveMoveInsertionPoint(neighbors, "card-a2"), { left: "b", right: undefined });
});

test("no neighbor appends to the end of the column", () => {
  const neighbors = repository.neighborsIn("board-a", "col-todo");
  assert.deepEqual(resolveMoveInsertionPoint(neighbors, null), { left: "b", right: undefined });
  assert.deepEqual(resolveMoveInsertionPoint(neighbors, undefined), { left: "b", right: undefined });
});

test("moving into an empty column produces an unbounded insertion point", () => {
  const neighbors = repository.neighborsIn("board-a", "col-done");
  assert.deepEqual(neighbors, []);
  assert.deepEqual(resolveMoveInsertionPoint(neighbors, null), { left: undefined, right: undefined });
});

test("a rejected move leaves the fake repository unchanged", () => {
  const before = JSON.stringify(repository.neighborsIn("board-a", "col-todo"));
  assert.throws(() => resolveMoveInsertionPoint(repository.neighborsIn("board-a", "col-todo"), "card-a3"));
  assert.equal(JSON.stringify(repository.neighborsIn("board-a", "col-todo")), before);
});
