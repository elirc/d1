import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json({
    ok: true,
    message: "Auth placeholder. Send x-user-* headers for local dev user context."
  });
}
