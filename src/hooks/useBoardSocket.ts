import { useEffect, useMemo, useRef, useState } from "react";
import { io, type Socket } from "socket.io-client";
import type { SocketEvent } from "@/lib/types";

type Handlers = {
  onBoardState: (state: any) => void;
  onPresence: (presence: any[]) => void;
  onEvent: (event: SocketEvent) => void;
  onConflict: (payload: { boardId: string; cardId?: string; error: string; serverVersion: number; clientVersion: number }) => void;
};

type EmitFn = (event: string, payload: any) => void;

export function useBoardSocket(boardId: string | undefined, handlers: Handlers) {
  const socketRef = useRef<Socket | null>(null);
  const boardStateRef = useRef<number>(0);
  const [socketReady, setSocketReady] = useState(false);

  useEffect(() => {
    if (!boardId) return;

    const socket = io({
      path: "/api/socket.io",
      transports: ["websocket", "polling"]
    });
    socketRef.current = socket;

    const startHeartbeat = () => {
      const timer = setInterval(() => {
        socket.emit("board:heartbeat", {
          boardId,
          cursor: null,
          columnId: null,
          hoveredCardId: null
        });
      }, 15_000);
      return timer;
    };

    const heartbeat = startHeartbeat();

    const onConnect = () => {
      socket.emit("board:join", {
        boardId,
        boardVersion: boardStateRef.current,
        userName: "Collaborator"
      });
    };

    const onState = (payload: any) => {
      boardStateRef.current = payload.version;
      handlers.onBoardState(payload);
    };

    const onPresence = (presence: any[]) => {
      handlers.onPresence(presence);
    };

    const onEvent = (event: SocketEvent) => {
      if (event && typeof event === "object" && "version" in event) {
        boardStateRef.current = Math.max(boardStateRef.current, (event as any).version ?? boardStateRef.current);
      }
      handlers.onEvent(event);
    };

    const onDelta = (events: SocketEvent[]) => {
      for (const event of events) {
        onEvent(event as SocketEvent);
      }
    };

    const onConflict = (payload: any) => handlers.onConflict(payload);
    socket.on("connect", onConnect);
    socket.on("board:state", onState);
    socket.on("presence:change", onPresence);
    socket.on("board:event", onEvent);
    socket.on("board:events-delta", onDelta);
    socket.on("board:error", onConflict);
    socket.on("disconnect", () => setSocketReady(false));

    setSocketReady(true);

    return () => {
      clearInterval(heartbeat);
      socket.off("connect", onConnect);
      socket.off("board:state", onState);
      socket.off("presence:change", onPresence);
      socket.off("board:event", onEvent);
      socket.off("board:events-delta", onDelta);
      socket.off("board:error", onConflict);
      socket.emit("board:leave", { boardId });
      socket.disconnect();
      socketRef.current = null;
      setSocketReady(false);
    };
  }, [boardId, handlers]);

  const emit: EmitFn = (event, payload) => {
    socketRef.current?.emit(event, { ...payload, boardVersion: boardStateRef.current });
  };

  return useMemo(() => ({ emit, socketReady }), [socketReady]);
};
