import { useEffect, useState } from "react";
import {
  DndContext,
  PointerSensor,
  KeyboardSensor,
  useSensor,
  useSensors,
  useDroppable,
  closestCorners,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import {
  Plus,
  Search,
  LayoutGrid,
  Layers3,
  SlidersHorizontal,
  Circle,
  CircleDashed,
  Clock3,
  CircleCheck,
  Share2,
  X,
  Radio,
  FlaskConical,
  RefreshCw,
} from "lucide-react";
import {
  STATUSES,
  type Status,
  type Task,
  type TaskInput,
} from "../shared/types";
import { useBoard } from "./useBoard";
import { visibleTasks, movePatch, type Filters } from "./state";
import { TaskCard, initials } from "./TaskCard";
import { TaskDrawer } from "./TaskDrawer";

const readFilters = (): Filters => {
  const params = new URLSearchParams(location.search);
  return {
    q: params.get("q") || "",
    priority: params.get("priority") || "",
    assignee: params.get("assignee") || "",
  };
};
const icons = [CircleDashed, Circle, Clock3, CircleCheck];
// Longer than the maximum assignee name, so it cannot collide with a person.
const ADD_ASSIGNEE = "add-assignee".padEnd(81, "_");
function Column({
  status,
  tasks,
  pending,
  total,
  onAdd,
  onOpen,
}: {
  status: Status;
  tasks: Task[];
  pending: Record<string, Task | null>;
  total: number;
  onAdd(): void;
  onOpen(task: Task): void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: status });
  const Icon = icons[STATUSES.indexOf(status)];
  return (
    <section
      ref={setNodeRef}
      className={`column ${isOver ? "over" : ""}`}
      aria-label={`${status} column`}
    >
      <header className="column-header">
        <div>
          <Icon size={17} />
          <h2>{status}</h2>
          <span className="count">{tasks.length}</span>
        </div>
        <button
          className="icon-button"
          aria-label={`Add task to ${status}`}
          onClick={onAdd}
        >
          <Plus size={17} />
        </button>
      </header>
      <div className="column-rule" data-status={status} />
      <SortableContext
        items={tasks.map((task) => task.id)}
        strategy={verticalListSortingStrategy}
      >
        <div className="card-list">
          {tasks.map((task) => (
            <TaskCard
              key={task.id}
              task={task}
              disabled={task.id in pending}
              onOpen={() => onOpen(task)}
            />
          ))}
        </div>
      </SortableContext>
      {tasks.length === 0 && (
        <div className="column-empty">
          <Icon size={24} />
          <p>{total ? "No matching tasks" : "Room for what’s next"}</p>
        </div>
      )}
      <button className="add-task" onClick={onAdd}>
        <Plus size={16} /> Add task
      </button>
    </section>
  );
}

export default function App() {
  const board = useBoard();
  const [filters, setFilters] = useState<Filters>(readFilters);
  const [drawer, setDrawer] = useState<{
    task: Task | null;
    status: Status;
    newAssignee?: boolean;
  } | null>(null);
  const [tools, setTools] = useState(false),
    [copied, setCopied] = useState(false);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 7 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );
  useEffect(() => {
    const handle = () => setFilters(readFilters());
    window.addEventListener("popstate", handle);
    return () => window.removeEventListener("popstate", handle);
  }, []);
  function filter(next: Partial<Filters>) {
    const value = { ...filters, ...next };
    setFilters(value);
    const url = new URL(location.href);
    for (const [key, entry] of Object.entries(value)) {
      if (entry) url.searchParams.set(key, entry);
      else url.searchParams.delete(key);
    }
    history.replaceState(null, "", url);
  }
  const visible = visibleTasks(board.tasks, filters);
  const assignees = [
    ...new Set([
      ...board.tasks.map((task) => task.assignee || "Unassigned"),
      ...(filters.assignee ? [filters.assignee] : []),
    ]),
  ].sort();
  const done = board.tasks.filter((task) => task.status === "Done").length;
  const progress = board.tasks.length
    ? Math.round((done / board.tasks.length) * 100)
    : 0;
  const filtered = !!(filters.q || filters.priority || filters.assignee);
  async function dragEnd({ active, over }: DragEndEvent) {
    if (!over) return;
    const task = board.tasks.find((task) => task.id === active.id);
    const patch = movePatch(board.tasks, String(active.id), String(over.id));
    if (task && patch) await board.mutate(task, patch);
  }
  async function save(input: TaskInput) {
    if (!drawer?.task) {
      const saved = await board.mutate(null, undefined, input);
      if (saved && drawer?.newAssignee) {
        filter({ q: "", priority: "", assignee: input.assignee.trim() });
      }
      return saved;
    }
    const patch = Object.fromEntries(
      Object.entries(input).filter(
        ([key, value]) => value !== drawer.task![key as keyof Task],
      ),
    );
    if (!Object.keys(patch).length) return true;
    // Changing status from the drawer appends to the destination column.
    if (input.status !== drawer.task.status)
      Object.assign(patch, {
        position:
          Math.max(
            0,
            ...board.tasks
              .filter((task) => task.status === input.status)
              .map((task) => task.position),
          ) + 1024,
      });
    return board.mutate(drawer.task, patch);
  }
  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="/" aria-label="Hoichoi workspace">
          hoichoi<span className="brand-product">work</span>
        </a>
        <nav className="workspace-nav" aria-label="Workspace">
          <a href="/" aria-current="page">
            <LayoutGrid size={16} /> Product board
          </a>
        </nav>
        <div className="header-actions">
          <div className={`connection ${board.connection}`} role="status">
            <Radio size={14} />
            {board.connection === "live"
              ? "Live updates on"
              : board.connection === "connecting"
                ? "Connecting…"
                : "Reconnecting…"}
          </div>
          <span
            className="profile-avatar avatar"
            title="Workspace by Prathamesh Prasad"
          >
            PP
          </span>
        </div>
      </header>
      <main>
        <section className="premiere-hero" aria-labelledby="premiere-title">
          <div className="hero-art" aria-hidden="true">
            <span className="hero-orbit" />
            <span className="hero-window hero-window-one" />
            <span className="hero-window hero-window-two" />
            <span className="hero-silhouette" />
            <span className="hero-film-line" />
          </div>
          <div className="hero-content">
            <p className="hero-kicker">
              <span /> A shared production workspace
            </p>
            <h1 id="premiere-title">Stories in motion.</h1>
            <p className="hero-description">
              The next release starts with the next task.
              <br />
              Bring the whole team into the picture.
            </p>
            <button
              className="button primary hero-action"
              data-new-task
              onClick={() => setDrawer({ task: null, status: "Backlog" })}
              disabled={board.revision < 0}
            >
              <Plus size={18} /> New task
            </button>
            <span className="hero-note">One board. Every handoff in view.</span>
          </div>
          <div className="hero-caption" aria-hidden="true">
            <span>hoichoi work</span>
            <strong>
              Great stories
              <br />
              start together.
            </strong>
          </div>
        </section>

        <section className="board-section" aria-labelledby="board-heading">
          <div className="board-summary">
            <div className="summary-title">
              <span className="project-mark">
                <Layers3 size={21} />
              </span>
              <div>
                <h2 id="board-heading">Your production slate</h2>
                <p>{board.tasks.length} tasks, one shared picture.</p>
              </div>
            </div>
            <div className="summary-actions">
              <div className="progress-block">
                <div>
                  <span>Release progress</span>
                  <strong>
                    {done}
                    <span> / {board.tasks.length} done</span>
                  </strong>
                </div>
                <div
                  className="progress-track"
                  role="progressbar"
                  aria-label="Completed tasks"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={progress}
                >
                  <span style={{ width: `${progress}%` }} />
                </div>
              </div>
              <div className="team-stack" aria-label="Assigned teammates">
                {[
                  ...new Set(
                    board.tasks.map((task) => task.assignee).filter(Boolean),
                  ),
                ]
                  .slice(0, 4)
                  .map((name, index) => (
                    <span
                      className="avatar"
                      key={name}
                      data-color={index}
                      title={name}
                    >
                      {initials(name)}
                    </span>
                  ))}
              </div>
              <button
                className="share-button"
                aria-label="Copy board link"
                title={copied ? "Link copied" : "Copy board link"}
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(location.href);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 2000);
                  } catch {
                    board.setError(
                      "Copy the address from your browser to share this board.",
                    );
                  }
                }}
              >
                {copied ? <CircleCheck size={18} /> : <Share2 size={18} />}
              </button>
            </div>
          </div>

          <div className="board-toolbar">
            <div className="view-tab">
              <LayoutGrid size={16} /> Board <span>{board.tasks.length}</span>
            </div>
            <div className="filter-controls">
              <div className="search-field">
                <Search size={17} />
                <input
                  aria-label="Search tasks"
                  placeholder="Search the slate…"
                  value={filters.q}
                  onChange={(event) => filter({ q: event.target.value })}
                />
                {filters.q && (
                  <button
                    aria-label="Clear search"
                    onClick={() => filter({ q: "" })}
                  >
                    <X size={15} />
                  </button>
                )}
              </div>
              <label className="sr-only" htmlFor="priority-filter">
                Filter by priority
              </label>
              <select
                id="priority-filter"
                value={filters.priority}
                onChange={(event) => filter({ priority: event.target.value })}
              >
                <option value="">All priorities</option>
                <option value="high">High priority</option>
                <option value="medium">Medium priority</option>
                <option value="low">Low priority</option>
              </select>
              <label className="sr-only" htmlFor="assignee-filter">
                Filter by assignee
              </label>
              <select
                id="assignee-filter"
                value={filters.assignee}
                onChange={(event) => {
                  if (event.target.value === ADD_ASSIGNEE) {
                    setDrawer({
                      task: null,
                      status: "Backlog",
                      newAssignee: true,
                    });
                  } else {
                    filter({ assignee: event.target.value });
                  }
                }}
              >
                <option value="">All assignees</option>
                {assignees.map((name) => (
                  <option key={name}>{name}</option>
                ))}
                <option value={ADD_ASSIGNEE}>Add assignee…</option>
              </select>
              <button
                className={`icon-button tools-button ${tools ? "active" : ""}`}
                onClick={() => setTools(!tools)}
                aria-label="Board demo controls"
                aria-expanded={tools}
              >
                <SlidersHorizontal size={18} />
              </button>
            </div>
          </div>

          {tools && (
            <div className="demo-controls">
              <FlaskConical size={19} />
              <div>
                <strong>Try the failure flow</strong>
                <span>
                  Make your next edit or drag fail to see the change roll back.
                </span>
              </div>
              <button
                className="button secondary"
                onClick={() => board.setFailNext(!board.failNext)}
              >
                {board.failNext ? "Failure armed · cancel" : "Fail next change"}
              </button>
            </div>
          )}
          {board.error && !drawer && (
            <div className="error-banner" role="alert">
              <span>{board.error}</span>
              <button
                className="text-button"
                onClick={() => void board.reload()}
              >
                <RefreshCw size={15} /> Retry
              </button>
              <button
                className="icon-button"
                onClick={() => board.setError("")}
                aria-label="Dismiss error"
              >
                <X size={16} />
              </button>
            </div>
          )}
          {board.revision >= 0 && !board.tasks.length && (
            <div className="empty-board-intro">
              <span className="empty-board-mark">
                <Layers3 size={24} />
              </span>
              <div>
                <strong>Your next release starts here.</strong>
                <p>Create the first task, or explore a sample product slate.</p>
              </div>
              <button
                className="button secondary"
                onClick={async (event) => {
                  const button = event.currentTarget;
                  button.disabled = true;
                  try {
                    const response = await fetch("/api/demo", {
                      method: "POST",
                    });
                    if (!response.ok)
                      throw new Error(
                        "Unable to load sample tasks. Please retry.",
                      );
                    await board.reload();
                  } catch (error) {
                    board.setError(String(error));
                  } finally {
                    button.disabled = false;
                  }
                }}
              >
                Load sample tasks
              </button>
            </div>
          )}
          {filtered && (
            <div className="filter-summary">
              <span>
                Showing {visible.length} of {board.tasks.length} tasks
              </span>
              <button
                className="text-button"
                onClick={() => filter({ q: "", priority: "", assignee: "" })}
              >
                Clear filters <X size={14} />
              </button>
            </div>
          )}

          {board.revision < 0 ? (
            <div className="loading-board" aria-label="Loading board">
              {STATUSES.map((status) => (
                <div className="skeleton-column" key={status}>
                  <span />
                  {[1, 2, 3].map((n) => (
                    <div key={n} />
                  ))}
                </div>
              ))}
            </div>
          ) : (
            <DndContext
              sensors={sensors}
              collisionDetection={closestCorners}
              onDragEnd={dragEnd}
            >
              <div className="kanban-board">
                {STATUSES.map((status) => (
                  <Column
                    key={status}
                    status={status}
                    tasks={visible.filter((task) => task.status === status)}
                    total={
                      board.tasks.filter((task) => task.status === status)
                        .length
                    }
                    pending={board.pending}
                    onOpen={(task) => setDrawer({ task, status })}
                    onAdd={() => setDrawer({ task: null, status })}
                  />
                ))}
              </div>
            </DndContext>
          )}
          <footer className="board-footnote">
            <span>Drag to move. Open a task for the whole story.</span>
            <span>
              Hoichoi-inspired workspace{" "}
              <span className="footer-separator">/</span> Prathamesh Prasad
            </span>
          </footer>
        </section>
      </main>
      {drawer && (
        <TaskDrawer
          key={drawer.task?.id || "new"}
          task={drawer.task}
          initialStatus={drawer.status}
          newAssignee={drawer.newAssignee}
          assignees={assignees.filter((name) => name !== "Unassigned")}
          error={board.error}
          remoteTask={board.tasks.find((task) => task.id === drawer.task?.id)}
          onReviewLatest={(task) => {
            setDrawer({ task, status: task.status });
            board.setError("");
          }}
          onClose={() => setDrawer(null)}
          onSave={save}
          onDelete={() => board.mutate(drawer.task)}
        />
      )}
    </div>
  );
}
