import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  X,
  Trash2,
  AlignLeft,
  CircleDashed,
  Flag,
  UserRound,
} from "lucide-react";
import { STATUSES, type Task, type TaskInput } from "../shared/types";

export function TaskDrawer({
  task,
  initialStatus,
  onClose,
  onSave,
  onDelete,
  remoteTask,
  onReviewLatest,
  error,
  assignees,
  newAssignee = false,
}: {
  task: Task | null;
  initialStatus: Task["status"];
  onClose(): void;
  onSave(input: TaskInput): Promise<boolean>;
  onDelete(): Promise<boolean>;
  remoteTask?: Task;
  onReviewLatest(task: Task): void;
  error: string;
  assignees: string[];
  newAssignee?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const assigneeInput = useRef<HTMLInputElement>(null);
  const [form, setForm] = useState<TaskInput>({
    title: task?.title || "",
    description: task?.description || "",
    priority: task?.priority || "medium",
    assignee: task?.assignee || "",
    status: task?.status || initialStatus,
  });
  const [saving, setSaving] = useState(false),
    [confirmDelete, setConfirmDelete] = useState(false);
  useEffect(() => {
    const instance = dialog.current;
    const opener = document.activeElement;
    instance?.showModal();
    if (newAssignee) assigneeInput.current?.focus();
    return () => {
      instance?.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, []);
  const update = (key: keyof TaskInput, value: string) =>
    setForm((current) => ({ ...current, [key]: value }));
  async function save(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    if (
      await onSave({
        ...form,
        title: form.title.trim(),
        assignee: form.assignee.trim(),
      })
    )
      onClose();
    setSaving(false);
  }
  return (
    <dialog
      ref={dialog}
      className="task-drawer"
      aria-labelledby="drawer-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!saving) onClose();
      }}
      onClick={(event) => {
        if (event.target === dialog.current && !saving) onClose();
      }}
    >
      <div className="drawer-content">
        <header className="drawer-top">
          <span className="eyebrow">
            {task ? "Task details" : "The next chapter"}
          </span>
          <button
            className="icon-button"
            onClick={onClose}
            disabled={saving}
            aria-label="Close task details"
          >
            <X size={20} />
          </button>
        </header>
        <h2 id="drawer-title">
          {task
            ? "The whole story."
            : newAssignee
              ? "Bring someone in."
              : "What’s up next?"}
        </h2>
        <p className="muted">
          {task
            ? "Every detail brings the next release a little closer."
            : newAssignee
              ? "Enter their name and first task. Saving adds them to the board’s assignee list."
              : "The next release starts with a clear first step."}
        </p>
        {error && (
          <div className="error-banner" role="alert">
            {error}
          </div>
        )}
        {task && (!remoteTask || remoteTask.version !== task.version) && (
          <div className="notice">
            {remoteTask ? (
              <>
                <strong>This task changed while you were editing.</strong>
                <p>
                  Latest title: {remoteTask.title}
                  <br />
                  Description: {remoteTask.description || "None"}
                  <br />
                  {remoteTask.status} · {remoteTask.priority} priority ·{" "}
                  {remoteTask.assignee || "Unassigned"}
                </p>
                <p>
                  Your draft is still below. Review these differences before
                  saving over the latest version.
                </p>
                <button
                  className="button secondary"
                  type="button"
                  onClick={() => onReviewLatest(remoteTask)}
                >
                  Keep my draft and retry
                </button>
              </>
            ) : (
              "This task was deleted by another collaborator. Close this drawer to return to the board."
            )}
          </div>
        )}
        <form onSubmit={save}>
          <label>
            Task title
            <input
              aria-label="Task title"
              autoFocus={!newAssignee}
              required
              maxLength={200}
              value={form.title}
              onChange={(event) => update("title", event.target.value)}
              placeholder="Give this task a clear name"
            />
          </label>
          <label>
            <span>
              <AlignLeft size={16} /> Description
            </span>
            <textarea
              aria-label="Description"
              rows={6}
              maxLength={10000}
              value={form.description}
              onChange={(event) => update("description", event.target.value)}
              placeholder="Add context, a checklist, or a definition of done…"
            />
          </label>
          <div className="form-grid">
            <label>
              <span>
                <CircleDashed size={16} /> Status
              </span>
              <select
                aria-label="Status"
                value={form.status}
                onChange={(event) => update("status", event.target.value)}
              >
                {STATUSES.map((status) => (
                  <option key={status}>{status}</option>
                ))}
              </select>
            </label>
            <label>
              <span>
                <Flag size={16} /> Priority
              </span>
              <select
                aria-label="Priority"
                value={form.priority}
                onChange={(event) => update("priority", event.target.value)}
              >
                {["low", "medium", "high"].map((priority) => (
                  <option key={priority} value={priority}>
                    {priority[0].toUpperCase() + priority.slice(1)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label>
            <span>
              <UserRound size={16} /> Assignee
            </span>
            <input
              ref={assigneeInput}
              aria-label="Assignee"
              aria-describedby="assignee-hint"
              required={newAssignee}
              maxLength={80}
              value={form.assignee}
              onChange={(event) => update("assignee", event.target.value)}
              placeholder="Choose or type a new name"
              list="team-members"
            />
            <small id="assignee-hint" className="field-hint">
              Choose an existing name or type anyone new. Saved names appear in
              the assignee filter.
            </small>
          </label>
          <datalist id="team-members">
            {assignees.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
          {task && (
            <p className="task-meta">
              Last updated {new Date(task.updatedAt).toLocaleString()}
            </p>
          )}
          <footer className="drawer-footer">
            <button
              type="button"
              className="button secondary"
              disabled={saving}
              onClick={onClose}
            >
              Cancel
            </button>
            <button
              className="button primary"
              disabled={
                saving ||
                !form.title.trim() ||
                (newAssignee && !form.assignee.trim())
              }
            >
              {saving ? "Saving…" : task ? "Save changes" : "Create task"}
            </button>
          </footer>
        </form>
        {task && (
          <div className="danger-zone">
            {confirmDelete ? (
              <>
                <p>Delete this task? This cannot be undone.</p>
                <button
                  className="button danger"
                  disabled={saving}
                  onClick={async () => {
                    setSaving(true);
                    if (await onDelete()) onClose();
                    setSaving(false);
                  }}
                >
                  Delete task
                </button>
                <button
                  className="button secondary"
                  onClick={() => setConfirmDelete(false)}
                >
                  Keep task
                </button>
              </>
            ) : (
              <button
                className="text-button danger-text"
                onClick={() => setConfirmDelete(true)}
              >
                <Trash2 size={16} /> Delete task
              </button>
            )}
          </div>
        )}
      </div>
    </dialog>
  );
}
