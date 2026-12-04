import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import {assertTestDatabaseTarget} from '../services/database-test-policy.mjs';

const { Pool } = pg;
const migrationsDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "migrations");
const defaultDatabaseUrl = "postgresql://auto_r:auto_r_local@127.0.0.1:54329/auto_r";
const poolConnectionString=process.env.DATABASE_URL || defaultDatabaseUrl;

function createPool() {
  const schema=process.env.AUTO_R_WORKSPACE_SCHEMA||'public';
  if(!/^(public|workspace_[a-f0-9]{32})$/.test(schema))throw new Error('Invalid workspace schema');
  return new Pool({
    connectionString: poolConnectionString,
    options: `-c search_path=${schema}`,
    max: Number(process.env.DATABASE_POOL_SIZE || 10),
    ssl: process.env.DATABASE_SSL === "true" ? { rejectUnauthorized: false } : false
  });
}

let pool = createPool();

function databaseError(error) {
  if (["ECONNREFUSED", "ENOTFOUND"].includes(error?.code)) {
    return new Error(
      "PostgreSQL is unavailable. Start Docker Desktop, then run ./start-auto-r.sh again."
    );
  }
  return error;
}

export async function query(text, values = []) {
  assertTestDatabaseTarget(poolConnectionString);
  try {
    return await pool.query(text, values);
  } catch (error) {
    throw databaseError(error);
  }
}

export async function withTransaction(work) {
  assertTestDatabaseTarget(poolConnectionString);
  const client = await pool.connect().catch((error) => {
    throw databaseError(error);
  });
  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

// Bound the work on PostgreSQL itself: a caller-side Promise.race does not
// cancel a running SQL statement and otherwise leaves retrieval consuming CPU.
export async function boundedReadQuery(text, values = [], {timeoutMs=12000,signal}={}) {
  signal?.throwIfAborted();
  if(!Number.isInteger(timeoutMs)||timeoutMs<1||timeoutMs>60000)throw new Error('Invalid read timeout');
  return withTransaction(async client=>{
    await client.query('SET TRANSACTION READ ONLY');
    await client.query("SELECT set_config('statement_timeout',$1,true)",[String(timeoutMs)]);
    signal?.throwIfAborted();
    const result=await client.query(text,values);
    signal?.throwIfAborted();
    return result;
  });
}

export async function initializeDatabase() {
  await query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      name TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  const files = (await readdir(migrationsDir))
    .filter((file) => file.endsWith(".sql"))
    .sort();

  for (const file of files) {
    const applied = await query("SELECT 1 FROM schema_migrations WHERE name = $1", [file]);
    if (applied.rowCount) continue;
    const sql = await readFile(path.join(migrationsDir, file), "utf8");
    await withTransaction(async (client) => {
      await client.query(sql);
      await client.query("INSERT INTO schema_migrations (name) VALUES ($1)", [file]);
    });
  }
}

export async function databaseStatus() {
  const result = await query("SELECT current_database() AS name, version() AS version");
  return result.rows[0];
}

export async function closeDatabase() {
  await pool.end();
}

export function databaseUrl() {
  return process.env.DATABASE_URL || defaultDatabaseUrl;
}
