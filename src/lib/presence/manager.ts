import { BoardPresence } from "../types";

type PresenceState = {
  [boardId: string]: Map<string, BoardPresence>;
};

const INACTIVITY_MS = 30_000;
const states: PresenceState = {};

function parsePresence(payload: {
  userId: string;
  boardId: string;
  name: string;
  avatarUrl?: string | null;
  columnId?: string | null;
  cursor?: { x: number; y: number } | null;
  hovering?: string | null;
}): BoardPresence {
  const now = new Date().toISOString();
  return {
    userId: payload.userId,
    boardId: payload.boardId,
    name: payload.name,
    avatarUrl: payload.avatarUrl,
    columnId: payload.columnId ?? null,
    cursor: payload.cursor ?? null,
    hovering: payload.hovering,
    isActive: true,
    lastSeenAt: now
  };
};

export function touchPresence(payload: {
  userId: string;
  boardId: string;
  name: string;
  avatarUrl?: string | null;
  columnId?: string | null;
  cursor?: { x: number; y: number } | null;
  hovering?: string | null;
}) {
  const boardPresence = states[payload.boardId] ?? new Map<string, BoardPresence>();
  const existing = boardPresence.get(payload.userId);
  const merged = parsePresence(payload);
  boardPresence.set(payload.userId, {
    ...merged,
    isActive: true,
    columnId: payload.columnId ?? existing?.columnId ?? null,
    cursor: payload.cursor ?? existing?.cursor ?? null,
    hovering: payload.hovering ?? existing?.hovering ?? null
  });
  states[payload.boardId] = boardPresence;
  return merged;
}

export function setPresenceInactive(boardId: string, userId: string) {
  const boardPresence = states[boardId];
  if (!boardPresence) return;
  const existing = boardPresence.get(userId);
  if (!existing) return;
  boardPresence.set(userId, {
    ...existing,
    isActive: false,
    cursor: null,
    lastSeenAt: new Date().toISOString()
  });
}

export function removePresence(boardId: string, userId: string) {
  states[boardId]?.delete(userId);
}

export function listPresence(boardId: string): BoardPresence[] {
  const boardPresence = states[boardId];
  if (!boardPresence) return [];
  return [...boardPresence.values()];
}

export function purgeInactivePresence(): Array<{ boardId: string; userId: string }> {
  const now = Date.now();
  const removed: Array<{ boardId: string; userId: string }> = [];
  for (const [boardId, users] of Object.entries(states)) {
    for (const [userId, presence] of users.entries()) {
      const lastSeen = new Date(presence.lastSeenAt).getTime();
      if (now - lastSeen > INACTIVITY_MS && presence.isActive) {
        users.set(userId, {
          ...presence,
          isActive: false,
          cursor: null
        });
        removed.push({ boardId, userId });
      }
    }
  }
  return removed;
}
