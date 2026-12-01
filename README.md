# Hoichoi Premiere

A Hoichoi-inspired collaborative Kanban board built with React, TypeScript, a Node.js API, and SQL persistence. Four columns, one shared view of the work. The selected Premiere design brings a cinematic red-and-purple hero, original poster artwork, dark task panels, and an accessible matching details drawer.

## Run locally

Requires Node.js **24 or newer** and npm. No credentials or external database are needed.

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

Open **http://127.0.0.1:3000**. `PORT`, `HOST`, and `DATABASE_PATH` optionally override the Node server defaults. Bind `HOST=0.0.0.0` inside a container. Set `DEMO_FAILURES=false` to disable the explicit failure simulation header on the Node server.

```sh
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

Browser checks start their own development servers, use a separate `data/e2e.sqlite` database, and exercise two isolated browser sessions. The production application keeps its normal `data/relay.sqlite` database. The checks cover collaboration, URL state, rollback, conflicts, persisted dragging, and the mobile task drawer.

## Features

- Create, edit, delete, and inspect tasks in a native modal drawer with focus containment and Escape support.
- Move cards between Backlog, Todo, In Progress, and Done; reorder within a column. Drag from the grip, or focus the grip and use Space, arrow keys, and Space again. The drawer status selector provides an alternative way to move a task.
- Combine title search, priority, and assignee filters. Their `q`, `priority`, and `assignee` query parameters survive refresh and can be shared.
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

`src/client` contains the React board, drawer, reconciliation, and network state. `src/server/app.ts` contains the HTTP API, `src/server/node.ts` serves the application, and `src/server/sqlite.ts` provides persistent SQLite storage. `migrations` contains the schema SQL. The production build outputs the frontend to `dist/client`, which the Node server serves alongside the API.

SQLite was chosen for a one-day assignment so reviewers can run the full product without provisioning PostgreSQL. The migration and transactional boundaries are explicit; production PostgreSQL would need an adapter and equivalent transaction semantics.

## Scope and limitations

All functional requirements in the brief are implemented. This is one shared demonstration board. It does not implement user authentication, permissions, invitations, separate projects, activity history, or offline editing. Assignees are names, not authenticated identities. Access controls must be configured separately before exposing a hosted board containing private data.

Full-board snapshots favor simple, provable reconciliation for a small board over bandwidth efficiency. The event log is not compacted and would need retention at production scale. Live propagation has up to roughly 1.2 seconds of polling latency plus network time. The Node adapter uses the experimental built-in SQLite module in Node 24. Fonts and original decorative artwork work without external asset requests.

## Author

Prathamesh Prasad
