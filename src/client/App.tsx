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
  ChevronDown,
  SlidersHorizontal,
  Circle,
  CircleDashed,
  Clock3,
  CircleCheck,
  ArrowUpRight,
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
    if (!drawer?.task) return board.mutate(null, undefined, input);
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
      <aside className="sidebar">
        <a className="brand" href="/" aria-label="Relay home">
          <span className="brand-symbol">r</span>relay
          <span className="brand-period">.</span>
        </a>
        <div className="workspace-label">YOUR WORKSPACE</div>
        <div className="workspace">
          <span className="workspace-icon">P</span>
          <div>
            <strong>Product studio</strong>
            <span>Let’s build something good</span>
          </div>
          <ChevronDown size={15} />
        </div>
        <div className="nav-label">WORKSPACE</div>
        <nav aria-label="Workspace">
          <a className="nav-item selected" href="/" aria-current="page">
            <LayoutGrid size={18} /> Product board{" "}
            <span>{board.tasks.length}</span>
          </a>
        </nav>
        <div className="sidebar-note">
          <Layers3 size={22} />
          <strong>
            Small steps.
            <br />
            Shared momentum.
          </strong>
          <p>A clear place for your team’s next big thing.</p>
          <span className="note-line" />
        </div>
        <footer className="profile">
          <span className="avatar profile-avatar">PP</span>
          <div>
            <strong>Prathamesh Prasad</strong>
            <span>Product workspace</span>
          </div>
        </footer>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <div className="breadcrumb">
            Workspace <span>/</span>
            <strong>Product board</strong>
          </div>
          <div className={`connection ${board.connection}`} role="status">
            <Radio size={14} />
            {board.connection === "live"
              ? "Live updates on"
              : board.connection === "connecting"
                ? "Connecting…"
                : "Reconnecting…"}
          </div>
        </header>
        <main>
          <div className="page-heading">
            <div>
              <div className="eyebrow">A SHARED SPACE TO MAKE PROGRESS</div>
              <h1>
                Good work, in motion<span>.</span>
              </h1>
              <p>Big ideas to done deals. Keep it all moving, together.</p>
            </div>
            <button
              className="button primary"
              onClick={() => setDrawer({ task: null, status: "Backlog" })}
              disabled={board.revision < 0}
            >
              <Plus size={18} /> New task
            </button>
          </div>
          <div className="board-summary">
            <div className="summary-title">
              <span className="project-mark">
                <Layers3 size={22} />
              </span>
              <div>
                <strong>Product board</strong>
                <span>One team. One clear picture.</span>
              </div>
            </div>
            <div className="progress-block">
              <div>
                <span>Overall progress</span>
                <strong>
                  {done}
                  <span> / {board.tasks.length} done</span>
                </strong>
              </div>
              <div className="progress-track">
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
                {copied ? (
                  <CircleCheck size={17} />
                ) : (
                  <ArrowUpRight size={17} />
                )}
              </button>
            </div>
          </div>
          <div className="board-toolbar">
            <div className="view-tab">
              <LayoutGrid size={16} /> Board <span>{board.tasks.length}</span>
            </div>
            <div className="filter-controls">
              <div className="search-field">
                <Search size={16} />
                <input
                  aria-label="Search tasks"
                  placeholder="Search tasks…"
                  value={filters.q}
                  onChange={(event) => filter({ q: event.target.value })}
                />
                {filters.q && (
                  <button
                    aria-label="Clear search"
                    onClick={() => filter({ q: "" })}
                  >
                    <X size={14} />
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
                onChange={(event) => filter({ assignee: event.target.value })}
              >
                <option value="">All assignees</option>
                {assignees.map((name) => (
                  <option key={name}>{name}</option>
                ))}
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
              <FlaskConical size={18} />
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
            <div className="demo-controls">
              <Layers3 size={20} />
              <div>
                <strong>Your next project starts here.</strong>
                <span>Create a task, or explore a sample product board.</span>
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
                Clear filters <X size={13} />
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
            <span>
              <span className="live-dot" /> A little clarity goes a long way.
            </span>
            <span>Drag to move · Open a task to edit</span>
          </footer>
        </main>
      </div>
      {drawer && (
        <TaskDrawer
          key={drawer.task?.id || "new"}
          task={drawer.task}
          initialStatus={drawer.status}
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
