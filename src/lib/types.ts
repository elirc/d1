import { type InferSelectModel, type InferInsertModel } from "drizzle-orm";
import {
  boards,
  columns,
  cards,
  boardMembers,
  comments,
  cardLabels,
  boardEvents,
  boardTemplates
} from "./db/schema";

export type Board = InferSelectModel<typeof boards>;
export type NewBoard = InferInsertModel<typeof boards>;
export type BoardRole = "owner" | "editor" | "viewer";

export type BoardColumn = InferSelectModel<typeof columns>;
export type NewBoardColumn = InferInsertModel<typeof columns>;

export type Card = InferSelectModel<typeof cards>;
export type NewCard = InferInsertModel<typeof cards>;

export type BoardMember = InferSelectModel<typeof boardMembers>;

export type Comment = InferSelectModel<typeof comments>;

export type CardLabel = InferSelectModel<typeof cardLabels>;
export type BoardEvent = InferSelectModel<typeof boardEvents>;

export type BoardTemplate = InferSelectModel<typeof boardTemplates>;

export type BoardPresence = {
  userId: string;
  name: string;
  avatarUrl?: string | null;
  boardId: string;
  columnId?: string | null;
  cursor: { x: number; y: number } | null;
  lastSeenAt: string;
  hovering?: string | null;
  isActive: boolean;
};

export type SocketEvent =
  | CardMovedEvent
  | CardUpdatedEvent
  | CardCreatedEvent
  | CardDeletedEvent
  | CardRestoredEvent
  | PresenceEvent
  | PermissionEvent
  | ConflictEvent;

export type CardMovedEvent = {
  type: "card:moved";
  boardId: string;
  cardId: string;
  fromColumnId: string;
  toColumnId: string;
  fromOrder: string;
  toOrder: string;
  actorUserId: string;
  version: number;
  inverse?: CardMovedEvent;
};

export type CardUpdatedEvent = {
  type: "card:updated";
  boardId: string;
  cardId: string;
  patch: Partial<Card>;
  actorUserId: string;
  version: number;
};

export type CardCreatedEvent = {
  type: "card:created";
  boardId: string;
  cardId: string;
  columnId: string;
  actorUserId: string;
  version: number;
};

export type CardDeletedEvent = {
  type: "card:deleted";
  boardId: string;
  cardId: string;
  actorUserId: string;
  version: number;
};

export type CardRestoredEvent = {
  type: "card:restored";
  boardId: string;
  cardId: string;
  actorUserId: string;
  targetColumnId: string;
  targetOrder: string;
  version: number;
};

export type PresenceEvent = {
  type: "presence:update" | "presence:heartbeat";
  boardId: string;
  userId: string;
  cursor: { x: number; y: number } | null;
  columnId?: string | null;
  hoveredCardId?: string | null;
};

export type PermissionEvent = {
  type: "permission:updated";
  boardId: string;
  userId: string;
  role: BoardRole;
};

export type ConflictEvent = {
  type: "conflict:detected";
  boardId: string;
  cardId: string;
  reason: string;
  serverVersion: number;
  clientVersion: number;
};
