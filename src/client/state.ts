import {
  STATUSES,
  type Snapshot,
  type Task,
  type Patch,
  type Status,
} from "../shared/types";
export type Filters = { q: string; priority: string; assignee: string };
export function reconcile(
  board: Snapshot,
  pending: Record<string, Task | null>,
): Task[] {
  const tasks = new Map(board.tasks.map((task) => [task.id, task]));
  for (const [id, task] of Object.entries(pending)) {
    if (task) tasks.set(id, task);
    else tasks.delete(id);
  }
  return [...tasks.values()].sort(
    (a, b) => a.position - b.position || a.id.localeCompare(b.id),
  );
}
export function visibleTasks(tasks: Task[], filters: Filters): Task[] {
  return tasks.filter(
    (task) =>
      task.title
        .toLocaleLowerCase()
        .includes(filters.q.trim().toLocaleLowerCase()) &&
      (!filters.priority || task.priority === filters.priority) &&
      (!filters.assignee ||
        (task.assignee || "Unassigned") === filters.assignee),
  );
}
export function movePatch(
  tasks: Task[],
  id: string,
  over: string,
): Patch | null {
  if (id === over) return null;
  const moving = tasks.find((task) => task.id === id),
    target = tasks.find((task) => task.id === over);
  const status =
    target?.status ||
    (STATUSES.includes(over as Status) ? (over as Status) : undefined);
  if (!moving || !status) return null;
  const column = tasks
    .filter((task) => task.status === status && task.id !== id)
    .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
  let index = target
    ? column.findIndex((task) => task.id === target.id)
    : column.length;
  if (target && moving.status === status && moving.position < target.position)
    index++;
  const before = column[index - 1]?.position,
    after = column[index]?.position;
  const position =
    before === undefined
      ? (after ?? 2048) - 1024
      : after === undefined
        ? before + 1024
        : (before + after) / 2;
  if (position === before || position === after || Math.abs(position) > 1e14)
    return {
      status,
      position,
      rankBeforeId: column[index - 1]?.id ?? null,
      rankAfterId: column[index]?.id ?? null,
    };
  return { status, position };
}
