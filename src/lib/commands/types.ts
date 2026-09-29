export type CommandAction<TPayload = Record<string, unknown>> = {
  id: string;
  type: "moveCard" | "updateCard" | "createCard" | "restoreCard" | "archiveCard";
  boardId: string;
  actorUserId: string;
  payload: TPayload;
  inversePayload?: TPayload;
  createdAt: number;
};

export type CommandResult = {
  ok: boolean;
  conflict?: boolean;
  message?: string;
};
