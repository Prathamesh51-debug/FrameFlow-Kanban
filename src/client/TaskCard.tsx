import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  GripVertical,
  AlignLeft,
  Check,
  ArrowUp,
  ArrowDown,
  Minus,
} from "lucide-react";
import type { Task } from "../shared/types";
import { TaskArtwork } from "./TaskArtwork";

export const initials = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .map((part) => part[0])
    .slice(0, 2)
    .join("")
    .toUpperCase() || "?";
export function TaskCard({
  task,
  disabled,
  onOpen,
}: {
  task: Task;
  disabled: boolean;
  onOpen(): void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: task.id, disabled });
  const PriorityIcon =
    task.priority === "high"
      ? ArrowUp
      : task.priority === "low"
        ? ArrowDown
        : Minus;
  return (
    <article
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`task-card ${isDragging ? "dragging" : ""} ${disabled ? "pending" : ""}`}
    >
      <div className="card-top">
        <span className={`priority ${task.priority}`}>
          <PriorityIcon size={12} />
          {task.priority}
        </span>
        <button
          className="drag-handle"
          {...attributes}
          {...listeners}
          disabled={disabled}
          aria-label={`Drag ${task.title}`}
        >
          <GripVertical size={16} />
        </button>
      </div>
      <button className="card-open" onClick={onOpen} disabled={disabled}>
        <TaskArtwork id={task.id} />
        <span className="card-body">
          <h3>{task.title}</h3>
          {task.description && <p>{task.description}</p>}
        </span>
      </button>
      <footer className="card-footer">
        <span className="card-meta">
          {task.status === "Done" ? (
            <Check size={14} />
          ) : (
            <AlignLeft size={14} />
          )}
          <span>
            {disabled
              ? "Saving…"
              : `HOI-${task.id.startsWith("demo-") ? task.id.slice(-4) : task.id.replace(/-/g, "").slice(0, 4).toUpperCase()}`}
          </span>
        </span>
        <span className="assignee" title={task.assignee || "Unassigned"}>
          <span
            className="avatar"
            data-color={(task.assignee.charCodeAt(0) || 0) % 4}
          >
            {initials(task.assignee)}
          </span>
          <span>{task.assignee || "Unassigned"}</span>
        </span>
      </footer>
    </article>
  );
}
