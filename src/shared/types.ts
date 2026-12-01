export const STATUSES = ["Backlog", "Todo", "In Progress", "Done"] as const;
export type Status = (typeof STATUSES)[number];
export type Priority = "low" | "medium" | "high";
export type Task = {
  id: string;
  title: string;
  description: string;
  priority: Priority;
  assignee: string;
  status: Status;
  position: number;
  updatedAt: string;
  version: number;
};
export type Snapshot = { tasks: Task[]; revision: number };
export type TaskInput = Pick<
  Task,
  "title" | "description" | "priority" | "assignee" | "status"
>;
export type Patch = Partial<TaskInput & Pick<Task, "position">> & {
  rankBeforeId?: string | null;
  rankAfterId?: string | null;
};
