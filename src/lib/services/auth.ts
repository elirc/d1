import { headers } from "next/headers";
import { eq } from "drizzle-orm";
import { db } from "../db";
import { users } from "../db/schema";

export type AuthenticatedUser = {
  id: string;
  name: string;
  email: string;
  avatarUrl?: string | null;
};

export async function getSessionUserFromHeaders(hdrs: Pick<Headers, "get">): Promise<AuthenticatedUser> {
  const userId = hdrs.get("x-user-id");
  const userEmail = hdrs.get("x-user-email") ?? "guest@example.com";
  const userName = hdrs.get("x-user-name") ?? "Guest";
  const userAvatar = hdrs.get("x-user-avatar");

  if (userId) {
    const [existing] = await db
      .select()
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    if (existing) {
      return {
        id: existing.id,
        email: existing.email,
        name: existing.name ?? userName,
        avatarUrl: existing.avatarUrl ?? userAvatar
      };
    }
  }

  const email = userEmail.endsWith("@example.com") ? `${userId ?? "guest"}@example.com` : userEmail;
  const fallbackId = userId ?? "00000000-0000-0000-0000-000000000000";
  const existing = await db
    .insert(users)
    .values({
      id: fallbackId,
      email,
      name: userName,
      avatarUrl: userAvatar
    })
    .onConflictDoUpdate({
      target: users.id,
      set: {
        name: userName,
        email,
        avatarUrl: userAvatar ?? null
      }
    })
    .returning({ id: users.id, email: users.email, name: users.name, avatarUrl: users.avatarUrl });

  if (existing.length) {
    return {
      id: existing[0].id,
      email: existing[0].email,
      name: existing[0].name ?? userName,
      avatarUrl: existing[0].avatarUrl
    };
  }

  return {
    id: fallbackId,
    email: userEmail,
    name: userName,
    avatarUrl: userAvatar
  };
}

export async function getSessionUser(): Promise<AuthenticatedUser> {
  return getSessionUserFromHeaders(await headers());
}
