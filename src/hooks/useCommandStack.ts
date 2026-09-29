import { useCallback, useMemo, useState } from "react";
import { CommandAction } from "@/lib/commands/types";

const LIMIT = 20;

export function useCommandStack() {
  const [past, setPast] = useState<CommandAction[]>([]);
  const [future, setFuture] = useState<CommandAction[]>([]);

  const push = useCallback((command: CommandAction) => {
    setPast((current) => [...current.slice(-LIMIT + 1), command]);
    setFuture([]);
  }, []);

  const undo = useCallback(() => {
    const next = past.slice(-1)[0];
    if (!next) return null;
    setPast((current) => current.slice(0, -1));
    setFuture((current) => [next, ...current].slice(0, LIMIT));
    return next;
  }, [past]);

  const redo = useCallback(() => {
    const next = future[0];
    if (!next) return null;
    setFuture((current) => current.slice(1));
    setPast((current) => [...current.slice(-LIMIT + 1), next]);
    return next;
  }, [future]);

  return useMemo(() => ({ push, undo, redo, canUndo: past.length > 0, canRedo: future.length > 0 }), [past.length, future.length, push, undo, redo]);
}
