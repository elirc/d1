import { eq, and } from "drizzle-orm";
import { db } from "../db";
import { boardMembers } from "../db/schema";
import { BoardRole } from "../types";

export async function getBoardRole(
  boardId: string,
  userId: string
): Promise<BoardRole | null> {
  const [membership] = await db
    .select({ role: boardMembers.role })
    .from(boardMembers)
    .where(and(eq(boardMembers.boardId, boardId), eq(boardMembers.userId, userId)))
    .limit(1);

  return (membership?.role as BoardRole) ?? null;
}

export async function isBoardMember(boardId: string, userId: string): Promise<boolean> {
  const role = await getBoardRole(boardId, userId);
  return Boolean(role);
}

export async function upsertBoardOwner(boardId: string, userId: string): Promise<void> {
  const existing = await getBoardRole(boardId, userId);
  if (!existing) {
    await db.insert(boardMembers).values({
      boardId,
      userId,
      role: "owner"
    });
  }
}
