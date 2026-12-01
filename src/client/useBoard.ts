import { useCallback, useEffect, useRef, useState } from "react";
import type { Patch, Snapshot, Task, TaskInput } from "../shared/types";
import { reconcile } from "./state";

export function useBoard() {
  const [board, setBoard] = useState<Snapshot>({ tasks: [], revision: -1 });
  const [pending, setPending] = useState<Record<string, Task | null>>({});
  const busy = useRef(new Set<string>());
  const [error, setError] = useState("");
  const [connection, setConnection] = useState<
    "connecting" | "live" | "reconnecting"
  >("connecting");
  const [failNext, setFailNext] = useState(false);
  const receive = useCallback(
    (incoming: Snapshot) =>
      setBoard((current) =>
        incoming.revision >= current.revision ? incoming : current,
      ),
    [],
  );
  const reload = useCallback(async () => {
    try {
      const response = await fetch("/api/board");
      if (!response.ok)
        throw new Error("Board could not be loaded. Please retry.");
      receive(await response.json());
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load board.");
    }
  }, [receive]);
  useEffect(() => {
    void reload();
    const events = new EventSource("/api/events");
    events.addEventListener("board", (event) => {
      receive(JSON.parse((event as MessageEvent).data));
      setConnection("live");
    });
    events.onopen = () => setConnection("live");
    events.onerror = () => setConnection("reconnecting");
    return () => events.close();
  }, [reload, receive]);
  async function mutate(
    task: Task | null,
    patch?: Patch,
    input?: TaskInput,
  ): Promise<boolean> {
    const id = task?.id || `pending-${crypto.randomUUID()}`;
    if (busy.current.has(id)) return false;
    busy.current.add(id);
    const optimistic: Task | null = input
      ? {
          ...input,
          id,
          position:
            Math.max(
              0,
              ...board.tasks
                .filter((t) => t.status === input.status)
                .map((t) => t.position),
            ) + 1024,
          updatedAt: new Date().toISOString(),
          version: 1,
        }
      : patch && task
        ? { ...task, ...patch }
        : null;
    setPending((current) => ({ ...current, [id]: optimistic }));
    setError("");
    const shouldFail = failNext;
    if (shouldFail) setFailNext(false);
    try {
      const response = await fetch(
        task ? `/api/tasks/${task.id}` : "/api/tasks",
        {
          method: input ? "POST" : patch ? "PATCH" : "DELETE",
          headers: {
            "Content-Type": "application/json",
            ...(shouldFail ? { "X-Demo-Fail": "true" } : {}),
          },
          body: JSON.stringify(
            input || { ...patch, expectedVersion: task?.version },
          ),
        },
      );
      const result = await response.json();
      if (!response.ok) {
        if (result.board) receive(result.board);
        throw new Error(
          result.error || "Unable to save changes. Please try again.",
        );
      }
      receive(result);
      return true;
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Connection lost. Your change was rolled back.",
      );
      // A dropped response may follow a committed write: fetch authoritative truth.
      try {
        const response = await fetch("/api/board");
        if (response.ok) receive(await response.json());
      } catch {
        /* SSE reconnect also recovers missed commits. */
      }
      return false;
    } finally {
      busy.current.delete(id);
      setPending((current) => {
        const next = { ...current };
        delete next[id];
        return next;
      });
    }
  }
  return {
    tasks: reconcile(board, pending),
    revision: board.revision,
    pending,
    error,
    setError,
    connection,
    reload,
    mutate,
    failNext,
    setFailNext,
  };
}
