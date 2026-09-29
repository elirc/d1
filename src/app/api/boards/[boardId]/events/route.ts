import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/services/auth";
import { listAuditLog } from "@/lib/services/board-service";

export async function GET(req: NextRequest, context: { params: Promise<{ boardId: string }> }) {
  const params = await context.params;
  const boardId = params.boardId;
  const searchParams = req.nextUrl.searchParams;
  const after = searchParams.get("afterVersion");
  const actor = await getSessionUser();
  const events = await listAuditLog(boardId, actor.id, after ? Number(after) : undefined);
  return NextResponse.json(events);
}
