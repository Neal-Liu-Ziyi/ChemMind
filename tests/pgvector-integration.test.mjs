import assert from "node:assert/strict";
import test from "node:test";
import crypto from "node:crypto";
import pg from "pg";
import { PgvectorIndexAdapter } from "../apps/api/src/adapters/pgvector-index-adapter.mjs";

const { Pool } = pg;
const enabled = process.env.RUN_PGVECTOR_TESTS === "1";
const adminUrl = process.env.PGVECTOR_TEST_SERVER_URL || "postgresql://auto_r_vector:auto_r_vector_local@127.0.0.1:54330/postgres";

test("isolated pgvector derivative store preserves exact bounded ranking", { skip: !enabled }, async (t) => {
  const admin = new Pool({ connectionString: adminUrl });
  const testDatabaseName = `auto_r_vector_test_${crypto.randomBytes(8).toString('hex')}`;
  const isolatedUrl = new URL(adminUrl);
  isolatedUrl.pathname = `/${testDatabaseName}`;
  const testUrl = isolatedUrl.href;
  try { await admin.query(`CREATE DATABASE ${testDatabaseName}`); }
  catch (error) { await admin.end(); throw error; }

  const adapter = new PgvectorIndexAdapter({ enabled: true, databaseUrl: testUrl });
  const literatureAdapter = new PgvectorIndexAdapter({ enabled: true, databaseUrl: testUrl, namespace: "literature" });
  t.after(async () => {
    await adapter.close();
    await literatureAdapter.close();
    try { await admin.query(`DROP DATABASE ${testDatabaseName}`); }
    finally { await admin.end(); }
  });
  const testDatabase = new Pool({ connectionString: testUrl });
  await testDatabase.query("CREATE EXTENSION IF NOT EXISTS vector");
  await testDatabase.end();
  const unprepared = await adapter.inspect();
  assert.equal(unprepared.reachable, true);
  assert.equal(unprepared.extensionInstalled, true);
  assert.equal(unprepared.tableReady, false);
  const profileHash = `sha256:${"a".repeat(64)}`;
  const sourceSnapshotHash = `sha256:${"b".repeat(64)}`;
  const prepared = await adapter.prepare({ dimensions: 3, profileHash });
  assert.equal(prepared.reachable, true);
  assert.equal(prepared.extensionInstalled, true);
  assert.equal(prepared.tableReady, true);
  assert.equal(prepared.dimensions, 3);

  const records = [
    { embeddingId: "EMB-1", memoryId: "MEM-1", memoryInputHash: "sha256:input-1", sourceRefsHash: "sha256:source-1", vectorHash: "sha256:vector-1", vector: [1, 0, 0] },
    { embeddingId: "EMB-2", memoryId: "MEM-2", memoryInputHash: "sha256:input-2", sourceRefsHash: "sha256:source-2", vectorHash: "sha256:vector-2", vector: [0.8, 0.2, 0] },
    { embeddingId: "EMB-BLOCKED", memoryId: "MEM-BLOCKED", memoryInputHash: "sha256:input-blocked", sourceRefsHash: "sha256:source-blocked", vectorHash: "sha256:vector-blocked", vector: [1, 0, 0] }
  ];
  const snapshot = await adapter.replaceSnapshot({ dimensions: 3, profileHash, sourceSnapshotHash, records });
  assert.equal(snapshot.records.length, 3);
  assert.equal(snapshot.sourceSnapshotHash, sourceSnapshotHash);
  assert.equal(JSON.stringify(snapshot).includes("[1,0,0]"), false);

  const ranked = await adapter.rankExact({ queryVector: [1, 0, 0], dimensions: 3, allowedEmbeddingIds: ["EMB-1", "EMB-2"], maxResults: 2 });
  assert.deepEqual(ranked.map((item) => item.embeddingId), ["EMB-1", "EMB-2"]);
  assert.equal(ranked.some((item) => item.embeddingId === "EMB-BLOCKED"), false);
  assert.ok(Math.abs(ranked[0].score - 1) < 1e-6);

  const replacement = await adapter.replaceSnapshot({ dimensions: 3, profileHash, sourceSnapshotHash: `sha256:${"c".repeat(64)}`, records: records.slice(1, 2) });
  assert.deepEqual(replacement.records.map((record) => record.embeddingId), ["EMB-2"]);
  assert.deepEqual(await adapter.rankExact({ queryVector: [1, 0, 0], dimensions: 3, allowedEmbeddingIds: ["EMB-1"], maxResults: 2 }), []);

  const literatureSnapshot = await literatureAdapter.replaceSnapshot({ dimensions: 3, profileHash: `sha256:${"d".repeat(64)}`, sourceSnapshotHash: `sha256:${"e".repeat(64)}`, records: [
    { embeddingId: "LEMB-1", memoryId: "LIT-1:p7", memoryInputHash: "sha256:page-1", sourceRefsHash: "sha256:literature-source-1", vectorHash: "sha256:literature-vector-1", vector: [1, 0, 0] },
    { embeddingId: "LEMB-2", memoryId: "LIT-2:p3", memoryInputHash: "sha256:page-2", sourceRefsHash: "sha256:literature-source-2", vectorHash: "sha256:literature-vector-2", vector: [0, 1, 0] }
  ] });
  assert.deepEqual(literatureSnapshot.records.map((record) => record.memoryId), ["LIT-1:p7", "LIT-2:p3"]);
  assert.deepEqual((await literatureAdapter.rankExact({ queryVector: [1, 0, 0], dimensions: 3, allowedEmbeddingIds: ["LEMB-1", "LEMB-2"], maxResults: 2 })).map((item) => item.memoryId), ["LIT-1:p7", "LIT-2:p3"]);
  assert.deepEqual((await adapter.readSnapshot()).records.map((record) => record.embeddingId), ["EMB-2"]);
});
