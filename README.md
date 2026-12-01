# FrameFlow-Kanban

[Live demo](https://frameflow-kanban.onrender.com/) · [GitHub repository](https://github.com/Prathamesh51-debug/FrameFlow-Kanban)

A Hoichoi-inspired collaborative Kanban board built with React, TypeScript, a Node.js API, and SQL persistence. Four columns, one shared view of the work. The selected Premiere design brings a cinematic red-and-purple hero, original poster artwork, dark task panels, and an accessible matching details drawer.

## Screenshots

### Board

The shared production slate with four workflow columns, combined filters, progress, and live connection status.

![FrameFlow board with cinematic header, task cards, and filters](assets/screenshots/board.png)

### Task details

Open a card to edit its title, description, priority, status, and assignee.

![Task details drawer with editable task fields](assets/screenshots/task-details.png)

### Add an assignee

Choose **Add assignee…** in the assignee filter, enter a name and their first task, then save. Names are shared through saved tasks and become available in filters and suggestions. Any task can also be reassigned by typing a new name in its details drawer.

![New assignee flow with a custom name and first task](assets/screenshots/add-assignee.png)

### Mobile board

Swipe horizontally through columns and open the full-width task drawer on a phone.

<img src="assets/screenshots/mobile-board.png" alt="Mobile board with search, assignee filters, and horizontally scrollable task columns" width="390" />

## Run locally

Requires Node.js **24 or newer** and npm. SQLite works locally without credentials. Setting `DATABASE_URL` switches the server to PostgreSQL, including Neon.

```sh
npm ci
npm run dev
```

Open **http://127.0.0.1:5187**. The API runs on port 3017. Click **Load sample tasks** to populate the board, or create a task directly. The sample loader is idempotent and does not overwrite edits. Data persists in `data/relay.sqlite` across restarts.

For a production build served by Node:

```sh
npm run build
npm start
```

Open **http://127.0.0.1:3000**. The start and development commands load `.env` and `.env.local` when present; existing environment variables take precedence. `PORT`, `HOST`, and `DATABASE_PATH` optionally override the Node server defaults. Bind `HOST=0.0.0.0` inside a container. Set `DEMO_FAILURES=false` to disable the explicit failure simulation header on the Node server.

## Neon and Render

Use Neon’s pooled connection string for `DATABASE_URL` and its direct connection string for `DATABASE_URL_UNPOOLED`. Put credentials in `.env.local` for local development or in Render’s environment settings. Neither connection string belongs in Git. The server applies the PostgreSQL schema at startup; existing tasks are preserved. Without `DATABASE_URL`, local development uses SQLite. On Render, startup requires `DATABASE_URL` to prevent saving tasks to an ephemeral disk.

For Render, choose the free Node web service, set `NODE_VERSION=24` and `HOST=0.0.0.0`, use `npm ci --include=dev && npm run build` as the build command and `npm start` as the start command. Let Render assign `PORT`. Add both database variables above. No separate Neon Auth, Realtime, Functions, or object storage service is required.

The SQLite database and Neon database are separate. Existing local tasks are not copied automatically. Use **Load sample tasks** on a new database or create tasks directly. Tasks stored in Neon survive web-server restarts and redeploys.

```sh
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

Browser checks start their own development servers, use a separate `data/e2e.sqlite` database by default, and exercise two isolated browser sessions. The checks cover collaboration, URL state, rollback, conflicts, persisted dragging, and the mobile task drawer. To verify against a dedicated PostgreSQL database, set `E2E_DATABASE_URL` and `E2E_DATABASE_URL_UNPOOLED`. These browser checks add sample tasks and create/delete their own test tasks.

API contract tests also run against PostgreSQL when `TEST_DATABASE_URL` is set. They clear tables, so they require a dedicated database whose name ends in `_test`. Never point this setting at an application database.

## Features

- Create, edit, delete, and inspect tasks in a native modal drawer with focus containment and Escape support.
- Move cards between Backlog, Todo, In Progress, and Done; reorder within a column. Drag from the grip, or focus the grip and use Space, arrow keys, and Space again. The drawer status selector provides an alternative way to move a task.
- Combine title search, priority, and assignee filters. Their `q`, `priority`, and `assignee` query parameters survive refresh and can be shared.
- Add any assignee by choosing **Add assignee…** in the assignee filter and saving their name with a first task, or type a new name while editing any task. Saved names appear in filters and task suggestions across sessions; there is no fixed three-person limit.
- Apply edits, moves, creation, and deletion immediately, with rollback and an actionable error on failed requests.
- Receive committed changes from other sessions through server-sent events without reloading.
- Display loading, connection, error, empty, filtered-empty, and pending states. The board scrolls horizontally on small screens.
- Use the sliders button, then **Fail next change**, to inspect rollback deterministically. Failures happen before database writes. There are no random failures during ordinary use.

## Optimistic changes and rollback

The client keeps two distinct stores: the latest authoritative board snapshot and a map of pending task overlays. Rendering combines them. A drag overlays only its task; a delete overlays a tombstone; a new task gets a temporary ID. A failed request removes only that operation's overlay, preserving successful remote changes that arrived in the meantime. The client also refreshes the authoritative board after an error to recover writes whose response was lost. A task with an active request cannot be dragged or edited again until that request settles.

## Real-time events and conflicting edits

Task mutations and their event snapshots commit in one SQL transaction. Each event has an increasing revision. Out-of-order HTTP and SSE responses cannot replace a newer snapshot. An incoming event updates the authoritative layer while pending overlays stay visible. This avoids erasing local edits when another session changes the board.

Tasks also have an integer `version`. UI mutations send `expectedVersion`; a stale edit or delete receives HTTP 409 and the latest board. The drawer retains the version that was opened, preventing a stale form from silently overwriting newer work. It shows the latest remote values and offers **Keep my draft and retry** to explicitly accept the newer baseline without losing typed work. Moves update only status and position, preserving task content.

The SSE connection sends the latest board immediately, then streams stored create/update/delete events in revision order, checking the durable log every 1.2 seconds. On reconnect, a fresh snapshot recovers missed events including deletions; heartbeat messages keep idle connections active. This supports multiple server instances sharing one database without relying on an in-memory event bus.

## Ordering

Fractional positions insert a card between its neighbors without updating unrelated tasks. All ordering decisions use the full board, including cards hidden by filters. Equal positions from simultaneous insertions have stable ID tie-breaking. When floating-point precision or the rank range is exhausted, the client supplies neighbor IDs and the server transactionally rebalances the destination column before positioning the moved task and logging its snapshot.

## API

- `GET /api/board` returns `{ tasks, revision }`.
- `POST /api/tasks` accepts title, description, priority, assignee, and status; returns the committed board with HTTP 201.
- `PATCH /api/tasks/:id` accepts changed fields, optional position, and optional `expectedVersion`; returns the committed board.
- `DELETE /api/tasks/:id` accepts an optional `{ expectedVersion }` JSON body; returns the committed board.
- `GET /api/events` streams `board` events with revision IDs and full snapshots.
- `POST /api/demo` adds the sample tasks without replacing existing IDs.
- `GET /api/health` reports process readiness.

Validation errors return HTTP 400, missing tasks 404, version conflicts 409, and explicitly simulated failures 503. Write responses carry the canonical snapshot. Send `X-Demo-Fail: true` on a mutation to exercise failure handling.

## Structure and deployment

`src/client` contains the React board, drawer, reconciliation, and network state. `src/server/app.ts` contains the HTTP API, `src/server/node.ts` serves the application, and the SQLite and PostgreSQL adapters provide persistent storage. `migrations` contains schema SQL for each database. The production build outputs the frontend to `dist/client`, which the Node server serves alongside the API.

SQLite keeps local evaluation credential-free. PostgreSQL uses one checked-out connection per transaction and serializes board mutations with a transaction-scoped table lock, so rank allocation, task changes, event snapshots, and revision order stay consistent across application instances. Full-board snapshots favor correctness for this small shared board; higher write throughput would require narrower locking and incremental events.

## Scope and limitations

All functional requirements in the brief are implemented. This is one shared demonstration board. It does not implement user authentication, permissions, invitations, separate projects, activity history, or offline editing. Assignees are names, not authenticated identities. Access controls must be configured separately before exposing a hosted board containing private data.

Full-board snapshots favor simple, provable reconciliation for a small board over bandwidth efficiency. The event log is not compacted and would need retention at production scale. Live propagation has up to roughly 1.2 seconds of polling latency plus network time. The Node adapter uses the experimental built-in SQLite module in Node 24. Fonts and original decorative artwork work without external asset requests.

## Author

Prathamesh Prasad
