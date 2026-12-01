export interface Statement {
  bind(...values: unknown[]): Statement;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
}
export interface Database {
  prepare(sql: string): Statement;
  batch(
    statements: Statement[],
  ): Promise<
    { results: Record<string, unknown>[]; meta?: { changes?: number } }[]
  >;
}

// Captured in the same transaction as the write. Revision order is commit order.
export const TASKS_JSON = `(SELECT COALESCE(json_group_array(json_object('id',id,'title',title,'description',description,'priority',priority,'assignee',assignee,'status',status,'position',position,'updatedAt',updatedAt,'version',version)), '[]') FROM (SELECT * FROM tasks ORDER BY position,id))`;
export const EVENT_SQL = `INSERT INTO events(kind,payload) SELECT ?, ${TASKS_JSON} WHERE changes() > 0`;
export const SNAPSHOT_SQL = `SELECT COALESCE((SELECT MAX(revision) FROM events),0) AS revision, ${TASKS_JSON} AS payload`;
