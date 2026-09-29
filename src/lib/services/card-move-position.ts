/** One card as `moveCard` selects it when it looks for the destination
 * column's current contents: only id and orderKey are needed to decide where
 * the moved card lands. */
export interface MoveNeighbor {
  id: string;
  orderKey: string;
}

/** The two order keys the new rank is generated between. `right` is undefined
 * when the card lands at the end of the column. */
export interface MoveInsertionPoint {
  left?: string;
  right?: string;
}

/**
 * Decide where a moved card sits inside its destination column.
 *
 * `neighbors` must already be scoped to the destination column of the
 * destination board and ordered by orderKey — that scoping is what makes the
 * "neighbor does not belong to target column" rule enforceable here: a card
 * from another column (or another board) simply is not in the list, so
 * `findIndex` returns -1 and the move is rejected before any write.
 *
 * Extracted from `moveCard` so this rule can be tested without a database,
 * in the same spirit as `buildCardUpdateSet`.
 */
export function resolveMoveInsertionPoint(
  neighbors: MoveNeighbor[],
  targetAfterCardId?: string | null,
): MoveInsertionPoint {
  if (!targetAfterCardId) {
    // No anchor: append after the current last card (or to an empty column).
    return { left: neighbors.at(-1)?.orderKey, right: undefined };
  }
  const targetIndex = neighbors.findIndex((candidate) => candidate.id === targetAfterCardId);
  if (targetIndex < 0) throw new Error("Neighbor card does not belong to target column");
  return { left: neighbors[targetIndex]?.orderKey, right: neighbors[targetIndex + 1]?.orderKey };
}
