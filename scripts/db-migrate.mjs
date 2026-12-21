// Applies Drizzle SQL migrations in ./drizzle against DATABASE_URL.
// Automatically loads .env.local / .env when run locally and uses
// @neondatabase/serverless (HTTPS/WSS 443) for *.neon.tech hosts so it works
// smoothly on Vercel and behind port-5432 proxies.
import fs from "node:fs";
import path from "node:path";
import { Pool } from "@neondatabase/serverless";
import { drizzle as drizzleNeon } from "drizzle-orm/neon-serverless";
import { migrate as migrateNeon } from "drizzle-orm/neon-serverless/migrator";
import { drizzle as drizzlePostgres } from "drizzle-orm/postgres-js";
import { migrate as migratePostgres } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

function loadEnvFile(filename) {
  const fullPath = path.resolve(process.cwd(), filename);
  if (!fs.existsSync(fullPath)) return;
  for (const rawLine of fs.readFileSync(fullPath, "utf8").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    if (process.env[key]) continue;
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    process.env[key] = val;
  }
}

loadEnvFile(".env.local");
loadEnvFile(".env");

const url = (process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL || "").trim();
if (!url) {
  console.error("ERROR: DATABASE_URL is not set (checked environment, .env.local, and .env).");
  process.exit(1);
}

const migrationsFolder = path.resolve(process.cwd(), "drizzle");
if (!fs.existsSync(migrationsFolder)) {
  console.error("ERROR: ./drizzle migrations folder not found. Run `npm run db:generate` first.");
  process.exit(1);
}

let isNeon = false;
try {
  const host = new URL(url).hostname.toLowerCase();
  isNeon = host === "neon.tech" || host.endsWith(".neon.tech");
} catch {
  isNeon = false;
}

if (isNeon) {
  const pool = new Pool({ connectionString: url, max: 1, connectionTimeoutMillis: 15_000 });
  try {
    console.log("Applying Drizzle migrations to Neon PostgreSQL (WSS/443)...");
    await migrateNeon(drizzleNeon(pool), { migrationsFolder });
    console.log("Migrations applied successfully.");
  } finally {
    await pool.end();
  }
} else {
  const sql = postgres(url, { max: 1, connect_timeout: 15, prepare: false });
  try {
    console.log("Applying Drizzle migrations to PostgreSQL...");
    await migratePostgres(drizzlePostgres(sql), { migrationsFolder });
    console.log("Migrations applied successfully.");
  } finally {
    await sql.end();
  }
}
