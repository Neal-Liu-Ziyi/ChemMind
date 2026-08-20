import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import test from "node:test";
import pg from "pg";

const { Pool } = pg;
const run = promisify(execFile);
const enabled = process.env.RUN_DATABASE_TESTS === "1";
const adminUrl = process.env.TEST_DATABASE_SERVER_URL
  || "postgresql://auto_r:auto_r_local@127.0.0.1:54329/postgres";
const testDatabaseUrl = "postgresql://auto_r:auto_r_local@127.0.0.1:54329/auto_r_test";
const repositoryUrl = new URL(
  "../apps/api/src/repositories/research-state-repository.mjs",
  import.meta.url
).href;
const databaseUrl = new URL(
  "../apps/api/src/repositories/database.mjs",
  import.meta.url
).href;

test("project and evidence survive a fresh API process", { skip: !enabled }, async (t) => {
  const admin = new Pool({ connectionString: adminUrl });
  await admin.query("DROP DATABASE IF EXISTS auto_r_test WITH (FORCE)");
  await admin.query("CREATE DATABASE auto_r_test");
  t.after(async () => {
    await admin.query("DROP DATABASE IF EXISTS auto_r_test WITH (FORCE)");
    await admin.end();
  });

  process.env.DATABASE_URL = testDatabaseUrl;
  const repository = await import(repositoryUrl);
  const database = await import(databaseUrl);
  await repository.initializeResearchRepository();
  const created = await repository.createProject({
    name: "Persistence verification",
    objective: "Verify durable project evidence",
    constraints: ["One record at a time"],
    successCriteria: ["Evidence survives process restart"],
    budgetNotes: "Test database only",
    safetyConstraints: ["No wet-lab execution"],
    stopConditions: ["Persistence is confirmed"]
  });
  const evidenceInput = {
    type: "literature",
    title: "Durable evidence",
    summary: "This evidence should remain after the first connection pool closes.",
    sourceType: "literature",
    sourceTitle: "Integration test source",
    sourceLocator: "test:1",
    evidenceBasis: "reported",
    provenance: { test: true },
    confidence: 0.8,
    observedAt: "2026-08-20T00:00:00.000Z",
    availableToSystemAt: "2026-08-20T00:01:00.000Z"
  };
  const withEvidence = await repository.appendEvidence(created.project.id, evidenceInput);
  const evidenceId = withEvidence.evidence[0].id;

  const archived = await repository.archiveProject(created.project.id);
  assert.equal(archived.project.status, "archived");
  await assert.rejects(
    repository.appendEvidence(created.project.id, evidenceInput),
    /read-only/
  );
  await assert.rejects(
    repository.deleteProject(created.project.id, "Wrong project name"),
    /does not match/
  );
  const restored = await repository.restoreProject(created.project.id);
  assert.equal(restored.project.status, "active");
  await assert.rejects(
    repository.archiveProject(repository.PUBLIC_PROJECT_ID),
    /cannot be archived/
  );
  await assert.rejects(
    repository.deleteProject(repository.PUBLIC_PROJECT_ID, "Public Simulation Sandbox"),
    /cannot be deleted/
  );

  const verifier = new Pool({ connectionString: testDatabaseUrl });
  await assert.rejects(
    verifier.query("UPDATE evidence_records SET title = 'changed' WHERE id = $1", [evidenceId]),
    /append-only/
  );
  await verifier.end();
  await database.closeDatabase();

  const script = `
    const repository = await import(process.env.REPOSITORY_MODULE_URL);
    const database = await import(process.env.DATABASE_MODULE_URL);
    await repository.initializeResearchRepository();
    const state = await repository.loadState(process.env.TEST_PROJECT_ID);
    await repository.archiveProject(process.env.TEST_PROJECT_ID);
    const deletion = await repository.deleteProject(
      process.env.TEST_PROJECT_ID,
      process.env.TEST_PROJECT_NAME
    );
    let deletedStateUnavailable = false;
    try {
      await repository.loadState(process.env.TEST_PROJECT_ID);
    } catch (error) {
      deletedStateUnavailable = error.message === "Research project not found";
    }
    console.log(JSON.stringify({
      projectId: state.project.id,
      evidenceTitle: state.evidence[0].title,
      auditTypes: state.events.map((event) => event.type),
      deletion,
      deletedStateUnavailable
    }));
    await database.closeDatabase();
  `;
  const { stdout } = await run(process.execPath, ["--input-type=module", "-e", script], {
    env: {
      ...process.env,
      DATABASE_URL: testDatabaseUrl,
      REPOSITORY_MODULE_URL: repositoryUrl,
      DATABASE_MODULE_URL: databaseUrl,
      TEST_PROJECT_ID: created.project.id,
      TEST_PROJECT_NAME: created.project.name
    }
  });
  const persisted = JSON.parse(stdout.trim());

  assert.equal(persisted.projectId, created.project.id);
  assert.equal(persisted.evidenceTitle, "Durable evidence");
  assert.deepEqual(persisted.auditTypes, [
    "project-created",
    "evidence-added",
    "project-archived",
    "project-restored"
  ]);
  assert.equal(persisted.deletion.deleted, true);
  assert.deepEqual(persisted.deletion.deletedCounts, {
    evidence: 1,
    auditEvents: 5,
    hypotheses: 0,
    experiments: 0
  });
  assert.equal(persisted.deletedStateUnavailable, true);
});
