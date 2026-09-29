import { Socket } from "socket.io";
import {
  archiveCard,
  createCard,
  createTemplate,
  loadBoardSnapshot,
  moveCard,
  restoreCard,
  updateCardDetails,
  updateRole,
  applyTemplate
} from "../services/board-service";
import { DomainConflictError, listAuditLog } from "../services/board-service";
import { purgeInactivePresence, touchPresence, removePresence, listPresence } from "../presence/manager";
import { getSessionUser } from "../services/auth";
import { SocketEvent } from "../types";
import { z } from "zod";

const cardUpdatePatchSchema = z.object({
  title: z.string().trim().min(1).optional(),
  description: z.string().nullable().optional(),
  dueAt: z.string().datetime().nullable().optional()
}).strict();

type ClientToServerPayloads = {
  "board:join": { boardId: string; boardVersion?: number; userName?: string };
  "board:leave": { boardId: string };
  "board:move-card": {
    boardId: string;
    cardId: string;
    targetColumnId: string;
    targetAfterCardId?: string | null;
    expectedCardVersion?: number;
    boardVersion?: number;
  };
  "card:update": {
    boardId: string;
    cardId: string;
    patch: {
      title?: string;
      description?: string | null;
      dueAt?: string | null;
    };
    expectedVersion: number;
  };
  "card:archive": { boardId: string; cardId: string; reason?: string | null };
  "card:restore": { boardId: string; cardId: string; columnId?: string | null };
  "board:heartbeat": { boardId: string; cursor?: { x: number; y: number } | null; columnId?: string | null; hoveredCardId?: string | null };
  "board:create-template": {
    boardId: string;
    sourceCardId: string;
    name: string;
  };
  "board:apply-template": { boardId: string; templateId: string; targetColumnId: string };
  "card:create": { boardId: string; columnId: string; title: string; description?: string | null; dueAt?: string | null };
  "permissions:update": { boardId: string; targetUserId: string; role: "owner" | "editor" | "viewer" };
};

export type BoardSocketDependencies = {
  getSessionUser?: typeof getSessionUser;
  loadBoardSnapshot?: typeof loadBoardSnapshot;
  listAuditLog?: typeof listAuditLog;
  moveCard?: typeof moveCard;
  updateCardDetails?: typeof updateCardDetails;
  createCard?: typeof createCard;
  archiveCard?: typeof archiveCard;
  restoreCard?: typeof restoreCard;
  createTemplate?: typeof createTemplate;
  applyTemplate?: typeof applyTemplate;
  updateRole?: typeof updateRole;
  touchPresence?: typeof touchPresence;
  removePresence?: typeof removePresence;
  listPresence?: typeof listPresence;
};

export async function registerBoardSocket(socket: Socket, dependencies: BoardSocketDependencies = {}) {
  const services = {
    getSessionUser: dependencies.getSessionUser ?? getSessionUser,
    loadBoardSnapshot: dependencies.loadBoardSnapshot ?? loadBoardSnapshot,
    listAuditLog: dependencies.listAuditLog ?? listAuditLog,
    moveCard: dependencies.moveCard ?? moveCard,
    updateCardDetails: dependencies.updateCardDetails ?? updateCardDetails,
    createCard: dependencies.createCard ?? createCard,
    archiveCard: dependencies.archiveCard ?? archiveCard,
    restoreCard: dependencies.restoreCard ?? restoreCard,
    createTemplate: dependencies.createTemplate ?? createTemplate,
    applyTemplate: dependencies.applyTemplate ?? applyTemplate,
    updateRole: dependencies.updateRole ?? updateRole,
    touchPresence: dependencies.touchPresence ?? touchPresence,
    removePresence: dependencies.removePresence ?? removePresence,
    listPresence: dependencies.listPresence ?? listPresence
  };
  const user = await services.getSessionUser();
  const joinedBoards = new Set<string>();

  const emitError = (boardId: unknown, message = "Request failed") => {
    socket.emit("board:error", {
      boardId: typeof boardId === "string" ? boardId : "",
      error: message
    });
  };

  const onAsync = <T extends { boardId?: unknown }>(event: string, handler: (payload: T) => Promise<void>) => {
    socket.on(event as never, async (payload: T) => {
      try {
        await handler(payload);
      } catch {
        emitError(payload?.boardId);
      }
    });
  };

  socket.on("disconnect", () => {
    for (const boardId of joinedBoards) {
      services.removePresence(boardId, user.id);
      socket.to(roomName(boardId)).emit("presence:change", services.listPresence(boardId));
    }
    joinedBoards.clear();
  });

  onAsync("board:join", async (payload: ClientToServerPayloads["board:join"]) => {
    const boardId = payload?.boardId;
    if (!boardId) {
      emitError(boardId, "Board id is required");
      return;
    }
    try {
      // Load first: an unauthorized join must not subscribe the socket or create presence.
      const snapshot = await services.loadBoardSnapshot(boardId, user.id);
      const room = roomName(boardId);
      const previousBoard = [...joinedBoards].find((candidate) => candidate !== boardId);
      if (previousBoard) {
        await socket.leave(roomName(previousBoard));
        services.removePresence(previousBoard, user.id);
        joinedBoards.delete(previousBoard);
      }
      await socket.join(room);
      joinedBoards.add(boardId);
      services.touchPresence({
        userId: user.id,
        boardId,
        name: payload.userName ?? user.name,
        avatarUrl: user.avatarUrl,
        columnId: null,
        cursor: null,
        hovering: null
      });

      socket.emit("board:state", snapshot);
      socket.emit("presence:change", services.listPresence(boardId));

      if (payload.boardVersion !== undefined && payload.boardVersion < snapshot.version) {
        const events = await services.listAuditLog(boardId, user.id, payload.boardVersion);
        socket.emit("board:events-delta", events);
      }

      socket.emit("board:joined", { boardId });
      socket.to(room).emit("presence:change", services.listPresence(boardId));
    } catch {
      emitError(boardId, "Unable to join board");
    }
  });

  socket.on("board:leave", (payload: ClientToServerPayloads["board:leave"]) => {
    if (!payload?.boardId) return;
    if (!joinedBoards.has(payload.boardId)) return;
    const room = roomName(payload.boardId);
    socket.leave(room);
    services.removePresence(payload.boardId, user.id);
    joinedBoards.delete(payload.boardId);
    socket.to(room).emit("presence:change", services.listPresence(payload.boardId));
  });

  socket.on("board:heartbeat", (payload: ClientToServerPayloads["board:heartbeat"]) => {
    if (!payload?.boardId || !joinedBoards.has(payload.boardId)) {
      emitError(payload?.boardId, "Join the board before sending a heartbeat");
      return;
    }
    services.touchPresence({
      userId: user.id,
      boardId: payload.boardId,
      name: user.name,
      avatarUrl: user.avatarUrl,
      columnId: payload.columnId,
      cursor: payload.cursor ?? null,
      hovering: payload.hoveredCardId
    });
    socket.to(roomName(payload.boardId)).emit("presence:change", services.listPresence(payload.boardId));
  });

  onAsync("board:move-card", async (payload: ClientToServerPayloads["board:move-card"]) => {
    if (!payload?.boardId || !payload.cardId || !payload.targetColumnId) {
      emitError(payload?.boardId, "Board, card, and target column are required");
      return;
    }
    const snapshot = await services.loadBoardSnapshot(payload.boardId, user.id);
    const source = snapshot.columns.find((column) =>
      column.cards.some((card) => card.id === payload.cardId)
    );
    if (!source) {
      socket.emit("board:error", {
        boardId: payload.boardId,
        cardId: payload.cardId,
        error: "Card not found",
        serverVersion: snapshot.version,
        clientVersion: snapshot.version
      });
      return;
    }

    try {
      const result = await services.moveCard({
        boardId: payload.boardId,
        cardId: payload.cardId,
        targetColumnId: payload.targetColumnId,
        targetAfterCardId: payload.targetAfterCardId,
        actorId: user.id,
        expectedCardVersion: payload.expectedCardVersion,
        expectedBoardVersion: payload.boardVersion
      });

      const event = {
        type: "card:moved" as const,
        boardId: payload.boardId,
        cardId: payload.cardId,
        fromColumnId: source.id,
        toColumnId: payload.targetColumnId,
        fromOrder: "",
        toOrder: result.orderKey,
        actorUserId: user.id,
        version: result.version
      } as SocketEvent;
      socket.to(roomName(payload.boardId)).emit("board:event", event);
      socket.emit("board:event:ack", { cardId: payload.cardId, version: result.version, event });
    } catch (error) {
      if (error instanceof DomainConflictError) {
        socket.emit("board:error", {
          boardId: payload.boardId,
          cardId: payload.cardId,
          error: error.message,
          serverVersion: error.serverVersion,
          clientVersion: error.clientVersion
        });
      }
      return;
    }
  });

  onAsync("card:update", async (payload: ClientToServerPayloads["card:update"]) => {
    try {
      if (!payload?.boardId || !payload.cardId || !Number.isSafeInteger(payload.expectedVersion) || payload.expectedVersion < 1) {
        emitError(payload?.boardId, "A valid board, card, and expected version are required");
        return;
      }
      const rawPatch = cardUpdatePatchSchema.parse(payload.patch);
      const patch: { title?: string; description?: string | null; dueAt?: Date | null } = {};
      // Presence, not truthiness, and the same test for every field: an
      // explicit null must survive as a clear, an omitted key must stay omitted.
      if (Object.prototype.hasOwnProperty.call(rawPatch, "title")) patch.title = rawPatch.title;
      if (Object.prototype.hasOwnProperty.call(rawPatch, "description")) {
        patch.description = rawPatch.description ?? null;
      }
      if (Object.prototype.hasOwnProperty.call(rawPatch, "dueAt")) {
        patch.dueAt = rawPatch.dueAt === null || rawPatch.dueAt === undefined ? null : new Date(rawPatch.dueAt);
      }
      const result = await services.updateCardDetails({
        boardId: payload.boardId,
        cardId: payload.cardId,
        actorId: user.id,
        patch,
        expectedVersion: payload.expectedVersion
      });
      const event = {
        type: "card:updated" as const,
        boardId: payload.boardId,
        cardId: payload.cardId,
        patch,
        actorUserId: user.id,
        version: result.version
      } as SocketEvent;
      socket.to(roomName(payload.boardId)).emit("board:event", event);
      socket.emit("board:event:ack", { cardId: payload.cardId, version: result.version, event });
    } catch {
      emitError(payload?.boardId, "Unable to update card");
    }
  });

  onAsync("card:create", async (payload: ClientToServerPayloads["card:create"]) => {
    const created = await services.createCard({
      boardId: payload.boardId,
      columnId: payload.columnId,
      title: payload.title,
      actorId: user.id,
      description: payload.description ?? null,
      dueAt: payload.dueAt ? new Date(payload.dueAt) : null
    });
    const event = {
      type: "card:created" as const,
      boardId: payload.boardId,
      cardId: created.created.id,
      actorUserId: user.id,
      version: created.version,
      columnId: payload.columnId
    } as SocketEvent;
    socket.to(roomName(payload.boardId)).emit("board:event", event);
    socket.emit("board:event:ack", { cardId: created.created.id, version: created.version, event });
  });

  onAsync("card:archive", async (payload: ClientToServerPayloads["card:archive"]) => {
    const result = await services.archiveCard(payload.boardId, payload.cardId, user.id, payload.reason);
    const event = {
      type: "card:deleted" as const,
      boardId: payload.boardId,
      cardId: payload.cardId,
      actorUserId: user.id,
      version: result.version
    } as SocketEvent;
    socket.to(roomName(payload.boardId)).emit("board:event", event);
    socket.emit("board:event:ack", { cardId: payload.cardId, version: result.version, event });
  });

  onAsync("card:restore", async (payload: ClientToServerPayloads["card:restore"]) => {
    const result = await services.restoreCard(payload.boardId, payload.cardId, user.id, payload.columnId);
    const event = {
      type: "card:restored" as const,
      boardId: payload.boardId,
      cardId: payload.cardId,
      actorUserId: user.id,
      version: result.version,
      targetColumnId: payload.columnId ?? "",
      targetOrder: ""
    } as SocketEvent;
    socket.to(roomName(payload.boardId)).emit("board:event", event);
    socket.emit("board:event:ack", { cardId: payload.cardId, version: result.version, event });
  });

  onAsync("board:create-template", async (payload: ClientToServerPayloads["board:create-template"]) => {
    const created = await services.createTemplate(payload.boardId, user.id, payload.name, payload.sourceCardId);
    socket.emit("template:created", created);
  });

  onAsync("board:apply-template", async (payload: ClientToServerPayloads["board:apply-template"]) => {
    const result = await services.applyTemplate(payload.boardId, user.id, payload.templateId, payload.targetColumnId);
    const event = {
      type: "card:created" as const,
      boardId: payload.boardId,
      cardId: result.card.id,
      actorUserId: user.id,
      version: result.version,
      columnId: payload.targetColumnId
    } as SocketEvent;
    socket.to(roomName(payload.boardId)).emit("board:event", event);
    socket.emit("board:event:ack", { cardId: result.card.id, version: result.version, event });
  });

  onAsync("permissions:update", async (payload: ClientToServerPayloads["permissions:update"]) => {
    const updated = await services.updateRole(payload.boardId, user.id, payload.targetUserId, payload.role);
    const event = {
      type: "permission:updated",
      boardId: payload.boardId,
      userId: payload.targetUserId,
      role: payload.role
    } satisfies SocketEvent;
    socket.to(roomName(payload.boardId)).emit("board:event", event);
    socket.emit("board:event:ack", { boardId: payload.boardId, version: updated.version, event });
  });

  return () => {
    return;
  };
}

export function roomName(boardId: string): string {
  return `board:${boardId}`;
}

export function startPresencePurgeLoop(io: Socket["server"]) {
  const timer = setInterval(() => {
    const changed = purgeInactivePresence();
    for (const change of changed) {
      io.to(roomName(change.boardId)).emit("presence:change", listPresence(change.boardId));
    }
  }, 15_000);
  return () => clearInterval(timer);
}
