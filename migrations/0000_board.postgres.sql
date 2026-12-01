CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  priority TEXT NOT NULL CHECK(priority IN ('low','medium','high')),
  assignee TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK(status IN ('Backlog','Todo','In Progress','Done')),
  position DOUBLE PRECISION NOT NULL,
  updatedAt TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS tasks_order ON tasks(status, position, id);
CREATE TABLE IF NOT EXISTS events (
  revision BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  kind TEXT NOT NULL,
  payload TEXT NOT NULL,
  createdAt TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
