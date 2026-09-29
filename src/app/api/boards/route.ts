import { NextRequest, NextResponse } from "next/server";
import { createBoard } from "@/lib/services/board-service";
import { getSessionUser } from "@/lib/services/auth";

export async function POST(req: NextRequest) {
  const user = await getSessionUser();
  const payload = await req.json();
  if (!payload?.title) {
    return NextResponse.json({ error: "title is required" }, { status: 400 });
  }

  const board = await createBoard({
    title: payload.title,
    description: payload.description ?? null,
    actor: {
      id: user.id,
      name: user.name,
      email: user.email
    }
  });

  return NextResponse.json({ board });
}

export async function GET() {
  return NextResponse.json({ ok: true });
}
