import { readFileSync } from "node:fs";
import { Client, Pool } from "pg";
import {
  EVENT_SQL,
  TASKS_JSON,
  type Database,
  type Statement,
} from "./database";

const POSTGRES_TASKS_JSON = `(SELECT COALESCE(json_agg(json_build_object('id',id,'title',title,'description',description,'priority',priority,'assignee',assignee,'status',status,'position',position,'updatedAt',updatedAt,'version',version) ORDER BY position,id), '[]'::json)::text FROM tasks)`;
const POSTGRES_EVENT_SQL = `INSERT INTO events(kind,payload) SELECT $1, ${POSTGRES_TASKS_JSON}`;

// All templates are owned by the application; values always use parameters.
function postgresSql(sql: string) {
  let parameter = 0;
  return sql
    .replaceAll(TASKS_JSON, POSTGRES_TASKS_JSON)
    .replace(/\?/g, () => `$${++parameter}`);
}

export async function openPostgresDatabase(
  connectionString: string,
  migrationConnectionString = connectionString,
): Promise<Database & { close(): Promise<void> }> {
  const pool = new Pool({
    connectionString,
    max: 4,
    idleTimeoutMillis: 10000,
    connectionTimeoutMillis: 15000,
    query_timeout: 15000,
  });
  pool.on("error", () => console.error("An idle database connection failed."));
  const migration = readFileSync(
    new URL("../../migrations/0000_board.postgres.sql", import.meta.url),
    "utf8",
  );
  const setup = new Client({
    connectionString: migrationConnectionString || connectionString,
    connectionTimeoutMillis: 15000,
    query_timeout: 15000,
  });
  try {
    await setup.connect();
    await setup.query("BEGIN");
    await setup.query("SET LOCAL statement_timeout = '15s'");
    await setup.query("SELECT pg_advisory_xact_lock(1380273241)");
    await setup.query(migration);
    await setup.query("COMMIT");
  } catch (error) {
    await setup.query("ROLLBACK").catch(() => {});
    await pool.end();
    throw error;
  } finally {
    await setup.end();
  }

  class Query implements Statement {
    values: unknown[] = [];
    constructor(readonly sql: string) {}
    bind(...values: unknown[]) {
      this.values = values;
      return this;
    }
    async all<T>() {
      const result = await pool.query(postgresSql(this.sql), this.values);
      return { results: result.rows as T[] };
    }
  }
  return {
    prepare: (sql) => new Query(sql),
    async batch(statements) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        await client.query("SET LOCAL statement_timeout = '15s'");
        // Serialize rank allocation, mutations, and snapshot logging across instances.
        await client.query("LOCK TABLE tasks IN SHARE ROW EXCLUSIVE MODE");
        const output: {
          results: Record<string, unknown>[];
          meta?: { changes: number };
        }[] = [];
        let changes = 0;
        for (const statement of statements) {
          const query = statement as Query;
          if (query.sql === EVENT_SQL && !changes) {
            output.push({ results: [], meta: { changes: 0 } });
            continue;
          }
          const result = await client.query(
            query.sql === EVENT_SQL
              ? POSTGRES_EVENT_SQL
              : postgresSql(query.sql),
            query.values,
          );
          if (result.command !== "SELECT") changes = result.rowCount ?? 0;
          output.push({
            results: result.rows,
            meta: { changes: result.rowCount ?? 0 },
          });
        }
        await client.query("COMMIT");
        return output;
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }
    },
    close: () => pool.end(),
  };
}
