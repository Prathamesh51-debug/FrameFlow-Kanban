import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import type { Database, Statement } from "./database";

export function openDatabase(path: string): Database & { close(): void } {
  const connection = new DatabaseSync(path);
  connection.exec("PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;");
  connection.exec(
    readFileSync(
      new URL("../../migrations/0000_board.sql", import.meta.url),
      "utf8",
    ),
  );
  class Query implements Statement {
    values: unknown[] = [];
    constructor(readonly sql: string) {}
    bind(...values: unknown[]) {
      this.values = values;
      return this;
    }
    async all<T>() {
      return {
        results: connection
          .prepare(this.sql)
          .all(...(this.values as never[])) as T[],
      };
    }
  }
  return {
    prepare: (sql) => new Query(sql),
    async batch(statements) {
      connection.exec("BEGIN IMMEDIATE");
      try {
        const results = statements.map((statement) => {
          const query = statement as Query;
          const prepared = connection.prepare(query.sql);
          if (/^\s*SELECT/i.test(query.sql))
            return {
              results: prepared.all(...(query.values as never[])) as Record<
                string,
                unknown
              >[],
            };
          const result = prepared.run(...(query.values as never[]));
          return { results: [], meta: { changes: Number(result.changes) } };
        });
        connection.exec("COMMIT");
        return results;
      } catch (error) {
        connection.exec("ROLLBACK");
        throw error;
      }
    },
    close: () => connection.close(),
  };
}
