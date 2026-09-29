import { BoardRole } from "../types";

export function canEditBoard(role: BoardRole | null): boolean {
  return role === "owner" || role === "editor";
}

export function canMoveCards(role: BoardRole | null): boolean {
  return canEditBoard(role);
}

export function canComment(role: BoardRole | null): boolean {
  return role === "owner" || role === "editor" || role === "viewer";
}
