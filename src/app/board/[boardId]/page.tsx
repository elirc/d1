import { getSessionUser } from "@/lib/services/auth";
import { loadBoardSnapshot } from "@/lib/services/board-service";
import { BoardSurface } from "@/components/board/BoardSurface";

export default async function BoardPage(props: { params: Promise<{ boardId: string }> }) {
  const params = await props.params;
  const user = await getSessionUser();
  const snapshot = await loadBoardSnapshot(params.boardId, user.id);

  return <BoardSurface initialBoard={snapshot} boardId={params.boardId} />;
}
