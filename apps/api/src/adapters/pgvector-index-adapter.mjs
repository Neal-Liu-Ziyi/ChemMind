import crypto from "node:crypto";
import pg from "pg";
import { normalizeEmbeddingVector } from "@auto-r/agent";

const { Pool } = pg;
export const PGVECTOR_INDEX_ADAPTER_VERSION = "pgvector-index-adapter-v1";
export const PGVECTOR_INDEX_SCHEMA_VERSION = "pgvector-derived-index-v1";

const stableHash = (value) => `sha256:${crypto.createHash("sha256").update(JSON.stringify(value)).digest("hex")}`;

export function parsePgvectorIndexSettings({ enabled = process.env.AUTO_R_ENABLE_PGVECTOR_INDEX, databaseUrl = process.env.PGVECTOR_INDEX_DATABASE_URL } = {}) {
  // The optional external index predates account workspaces. Private workspaces use
  // their own PostgreSQL exact-vector retrieval until that derivative is namespaced.
  if(process.env.AUTO_R_WORKSPACE_SCHEMA && process.env.AUTO_R_WORKSPACE_SCHEMA!=="public")return {enabled:false,configured:false,endpointHash:null,databaseUrl:null};
  const active = String(enabled || "").toLowerCase() === "true";
  if (!databaseUrl) return { enabled: active, configured: false, endpointHash: null, databaseUrl: null };
  const parsed = new URL(databaseUrl);
  if (!new Set(["postgresql:", "postgres:"]).has(parsed.protocol) || parsed.hostname !== "127.0.0.1" || !parsed.pathname || parsed.pathname === "/" || parsed.search || parsed.hash) throw new Error("pgvector index requires a local PostgreSQL URL on literal 127.0.0.1");
  const endpoint = { protocol: parsed.protocol, hostname: parsed.hostname, port: parsed.port || "5432", database: parsed.pathname.slice(1) };
  return { enabled: active, configured: true, endpointHash: stableHash(endpoint), databaseUrl };
}

function vectorLiteral(vector, dimensions) {
  return `[${normalizeEmbeddingVector(vector, dimensions).vector.join(",")}]`;
}

export class PgvectorIndexAdapter {
  constructor(settings = {}) {
    this.settings = parsePgvectorIndexSettings(settings);
    this.namespace = settings.namespace === "literature" ? "literature" : "memory";
    this.metadataTable = this.namespace === "literature" ? "auto_r_literature_vector_index_metadata" : "auto_r_vector_index_metadata";
    this.indexTable = this.namespace === "literature" ? "auto_r_literature_embedding_index" : "auto_r_memory_embedding_index";
    this.pool = this.settings.configured ? new Pool({ connectionString: this.settings.databaseUrl, max: 2, ssl: false }) : null;
  }

  assertUsable() {
    if (!this.settings.enabled || !this.settings.configured || !this.pool) throw new Error("pgvector index adapter is disabled or not configured");
  }

  async inspect() {
    if (!this.settings.enabled || !this.settings.configured || !this.pool) return { adapterVersion: PGVECTOR_INDEX_ADAPTER_VERSION, schemaVersion: PGVECTOR_INDEX_SCHEMA_VERSION, enabled: this.settings.enabled, configured: this.settings.configured, reachable: null, endpointHash: this.settings.endpointHash, extensionInstalled: false, extensionVersion: null, tableReady: false, dimensions: null, profileHash: null, sourceSnapshotHash: null };
    try {
      const capability = await this.pool.query(`SELECT
        (SELECT extversion FROM pg_extension WHERE extname = 'vector') AS extension_version,
        to_regclass('public.${this.indexTable}') IS NOT NULL AS index_table_ready,
        to_regclass('public.${this.metadataTable}') IS NOT NULL AS metadata_table_ready`);
      const status = capability.rows[0];
      const tableReady = status.index_table_ready === true && status.metadata_table_ready === true;
      if (!tableReady) return { adapterVersion: PGVECTOR_INDEX_ADAPTER_VERSION, schemaVersion: PGVECTOR_INDEX_SCHEMA_VERSION, enabled: true, configured: true, reachable: true, endpointHash: this.settings.endpointHash, extensionInstalled: Boolean(status.extension_version), extensionVersion: status.extension_version || null, tableReady: false, dimensions: null, profileHash: null, sourceSnapshotHash: null };
      const metadata = await this.pool.query(`SELECT dimensions, profile_hash, source_snapshot_hash FROM ${this.metadataTable} WHERE singleton = TRUE`);
      const row = metadata.rows[0] || {};
      return { adapterVersion: PGVECTOR_INDEX_ADAPTER_VERSION, schemaVersion: PGVECTOR_INDEX_SCHEMA_VERSION, enabled: true, configured: true, reachable: true, endpointHash: this.settings.endpointHash, extensionInstalled: Boolean(status.extension_version), extensionVersion: status.extension_version || null, tableReady: true, dimensions: row.dimensions == null ? null : Number(row.dimensions), profileHash: row.profile_hash || null, sourceSnapshotHash: row.source_snapshot_hash || null };
    } catch (error) {
      return { adapterVersion: PGVECTOR_INDEX_ADAPTER_VERSION, schemaVersion: PGVECTOR_INDEX_SCHEMA_VERSION, enabled: true, configured: true, reachable: false, endpointHash: this.settings.endpointHash, extensionInstalled: false, extensionVersion: null, tableReady: false, dimensions: null, profileHash: null, sourceSnapshotHash: null, errorCode: error?.code || "PGVECTOR_UNAVAILABLE" };
    }
  }

  async prepare({ dimensions, profileHash }) {
    this.assertUsable();
    if (!Number.isInteger(Number(dimensions)) || Number(dimensions) < 2 || Number(dimensions) > 4096 || !profileHash) throw new Error("pgvector index preparation input is invalid");
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("CREATE EXTENSION IF NOT EXISTS vector");
      await client.query(`CREATE TABLE IF NOT EXISTS ${this.metadataTable} (
        singleton BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (singleton = TRUE),
        schema_version TEXT NOT NULL,
        dimensions INTEGER NOT NULL CHECK (dimensions BETWEEN 2 AND 4096),
        profile_hash TEXT NOT NULL,
        source_snapshot_hash TEXT,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`);
      const metadata = await client.query(`SELECT * FROM ${this.metadataTable} WHERE singleton = TRUE FOR UPDATE`);
      if (metadata.rowCount && Number(metadata.rows[0].dimensions) !== Number(dimensions)) throw new Error("pgvector derivative database is bound to a different vector dimension");
      await client.query(`CREATE TABLE IF NOT EXISTS ${this.indexTable} (
        embedding_id TEXT PRIMARY KEY,
        memory_id TEXT NOT NULL,
        memory_input_hash TEXT NOT NULL,
        source_refs_hash TEXT NOT NULL,
        vector_hash TEXT NOT NULL,
        embedding vector(${Number(dimensions)}) NOT NULL,
        source_snapshot_hash TEXT NOT NULL,
        indexed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`);
      await client.query(`INSERT INTO ${this.metadataTable} (singleton, schema_version, dimensions, profile_hash)
        VALUES (TRUE, $1, $2, $3)
        ON CONFLICT (singleton) DO UPDATE SET profile_hash = EXCLUDED.profile_hash, schema_version = EXCLUDED.schema_version, updated_at = NOW()`, [PGVECTOR_INDEX_SCHEMA_VERSION, Number(dimensions), profileHash]);
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
    return this.inspect();
  }

  async replaceSnapshot({ dimensions, profileHash, sourceSnapshotHash, records }) {
    this.assertUsable();
    if (!sourceSnapshotHash || !profileHash || !Array.isArray(records) || records.length > 10000) throw new Error("pgvector snapshot input is invalid");
    await this.prepare({ dimensions, profileHash });
    const normalized = records.map((record) => ({ ...record, vectorLiteral: vectorLiteral(record.vector, Number(dimensions)) }));
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(`LOCK TABLE ${this.indexTable} IN ACCESS EXCLUSIVE MODE`);
      await client.query(`DELETE FROM ${this.indexTable}`);
      for (const record of normalized) {
        await client.query(`INSERT INTO ${this.indexTable} (
          embedding_id, memory_id, memory_input_hash, source_refs_hash, vector_hash,
          embedding, source_snapshot_hash
        ) VALUES ($1, $2, $3, $4, $5, $6::vector, $7)`, [record.embeddingId, record.memoryId, record.memoryInputHash, record.sourceRefsHash, record.vectorHash, record.vectorLiteral, sourceSnapshotHash]);
      }
      await client.query(`UPDATE ${this.metadataTable} SET source_snapshot_hash = $1, profile_hash = $2, updated_at = NOW() WHERE singleton = TRUE`, [sourceSnapshotHash, profileHash]);
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
    return this.readSnapshot();
  }

  async readSnapshot() {
    this.assertUsable();
    const [metadata, rows] = await Promise.all([
      this.pool.query(`SELECT * FROM ${this.metadataTable} WHERE singleton = TRUE`),
      this.pool.query(`SELECT embedding_id, memory_id, memory_input_hash, source_refs_hash, vector_hash FROM ${this.indexTable} ORDER BY embedding_id`)
    ]);
    const records = rows.rows.map((row) => ({ embeddingId: row.embedding_id, memoryId: row.memory_id, memoryInputHash: row.memory_input_hash, sourceRefsHash: row.source_refs_hash, vectorHash: row.vector_hash }));
    const descriptor = { schemaVersion: PGVECTOR_INDEX_SCHEMA_VERSION, dimensions: Number(metadata.rows[0]?.dimensions || 0), profileHash: metadata.rows[0]?.profile_hash || null, sourceSnapshotHash: metadata.rows[0]?.source_snapshot_hash || null, records };
    return { ...descriptor, snapshotHash: stableHash(descriptor) };
  }

  async rankExact({ queryVector, dimensions, allowedEmbeddingIds, maxResults = 10 }) {
    this.assertUsable();
    if (!Array.isArray(allowedEmbeddingIds) || allowedEmbeddingIds.length > 10000 || !Number.isInteger(maxResults) || maxResults < 1 || maxResults > 100) throw new Error("pgvector exact query input is invalid");
    if (!allowedEmbeddingIds.length) return [];
    const result = await this.pool.query(`SELECT embedding_id, memory_id,
      1 - (embedding <=> $1::vector) AS score
      FROM ${this.indexTable}
      WHERE embedding_id = ANY($2::text[])
      ORDER BY embedding <=> $1::vector, memory_id, embedding_id
      LIMIT $3`, [vectorLiteral(queryVector, Number(dimensions)), allowedEmbeddingIds, maxResults]);
    return result.rows.map((row, index) => ({ embeddingId: row.embedding_id, memoryId: row.memory_id, score: Number(row.score), rank: index + 1 }));
  }

  async close() {
    if (this.pool) await this.pool.end();
  }
}
