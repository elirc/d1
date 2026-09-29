import { NextRequest, NextResponse } from "next/server";
import { loadBoardSnapshot } from "@/lib/services/board-service";
import { getSessionUser } from "@/lib/services/auth";

export async function GET(req: NextRequest, context: { params: Promise<{ boardId: string }> }) {
  const params = await context.params;
  const user = await getSessionUser();
  const board = await loadBoardSnapshot(params.boardId, user.id);
  return NextResponse.json(board);
}

export async function DELETE() {
  return NextResponse.json({ error: "Not implemented yet" }, { status: 501 });
}
