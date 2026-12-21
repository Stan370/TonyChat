// Lazy PostgreSQL + Drizzle client. Returns null when DATABASE_URL is unset so
// TonyChat still runs out of the box in zero-database guest mode.
// Uses @neondatabase/serverless (WSS/443) for Neon URLs and postgres.js for all other PostgreSQL hosts.
import { Pool } from "@neondatabase/serverless";
import { drizzle as drizzleNeon } from "drizzle-orm/neon-serverless";
import { drizzle as drizzlePostgres } from "drizzle-orm/postgres-js";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import postgres from "postgres";
import * as schema from "./schema";

export type TonyChatDb = PgDatabase<PgQueryResultHKT, typeof schema>;

const globalForDb = globalThis as unknown as {
  __tonychatDbUrl?: string;
  __tonychatDb?: TonyChatDb;
};

export function isDatabaseConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL?.trim());
}

export function isNeonDatabaseUrl(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return host === "neon.tech" || host.endsWith(".neon.tech");
  } catch {
    return false;
  }
}

export function getDb(): TonyChatDb | null {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) return null;

  if (!globalForDb.__tonychatDb || globalForDb.__tonychatDbUrl !== url) {
    globalForDb.__tonychatDbUrl = url;
    if (isNeonDatabaseUrl(url)) {
      const pool = new Pool({
        connectionString: url,
        max: 5,
        idleTimeoutMillis: 20_000,
        connectionTimeoutMillis: 10_000,
      });
      globalForDb.__tonychatDb = drizzleNeon(pool, { schema }) as unknown as TonyChatDb;
    } else {
      // prepare: false ensures compatibility with Supabase Transaction Pooler & PgBouncer.
      const sql = postgres(url, {
        max: 5,
        idle_timeout: 20,
        connect_timeout: 10,
        prepare: false,
      });
      globalForDb.__tonychatDb = drizzlePostgres(sql, { schema }) as unknown as TonyChatDb;
    }
  }

  return globalForDb.__tonychatDb;
}
