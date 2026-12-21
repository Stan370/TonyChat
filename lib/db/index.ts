// Lazy PostgreSQL + Drizzle client. Returns null when DATABASE_URL is unset so
// TonyChat still runs out of the box in zero-database guest mode.
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

export type TonyChatDb = PostgresJsDatabase<typeof schema>;

const globalForDb = globalThis as unknown as {
  __tonychatSql?: ReturnType<typeof postgres>;
  __tonychatDb?: TonyChatDb;
};

export function isDatabaseConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL?.trim());
}

export function getDb(): TonyChatDb | null {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) return null;

  if (!globalForDb.__tonychatDb) {
    // prepare: false ensures compatibility with Supabase Transaction Pooler & PgBouncer.
    const sql = postgres(url, {
      max: 5,
      idle_timeout: 20,
      connect_timeout: 10,
      prepare: false,
    });
    globalForDb.__tonychatSql = sql;
    globalForDb.__tonychatDb = drizzle(sql, { schema });
  }

  return globalForDb.__tonychatDb;
}
