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
const serviceUrl = new URL(
  "../apps/api/src/services/research-service.mjs",
  import.meta.url
).href;

test("project, evidence, hypotheses, and reaction data survive a fresh API process", { skip: !enabled }, async (t) => {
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
  const firstHypothesisInput = {
    title: "Electronic activation controls conversion",
    statement: "An electron-withdrawing substituent should increase the target signal.",
    status: "active",
    confidence: 0.55,
    changeReason: "Initial explanation based on the literature record."
  };
  const withFirstHypothesis = await repository.createHypothesis(
    created.project.id,
    firstHypothesisInput
  );
  const firstHypothesisId = withFirstHypothesis.hypotheses[0].id;
  await repository.linkHypothesisEvidence(created.project.id, firstHypothesisId, {
    evidenceId,
    relationship: "supporting",
    rationale: "The source reports the predicted electronic trend."
  });
  await repository.reviseHypothesis(created.project.id, firstHypothesisId, {
    ...firstHypothesisInput,
    status: "leading",
    confidence: 0.68,
    changeReason: "The linked source increases confidence in this explanation."
  });
  const withSecondHypothesis = await repository.createHypothesis(created.project.id, {
    title: "Steric accessibility controls conversion",
    statement: "Reduced steric congestion should increase the target signal independently of electronics.",
    status: "active",
    confidence: 0.5,
    changeReason: "Competing explanation needed for a discriminating experiment."
  });
  const secondHypothesisId = withSecondHypothesis.hypotheses.find(
    (hypothesis) => hypothesis.id !== firstHypothesisId
  ).id;
  assert.ok(secondHypothesisId);
  const history = await repository.getHypothesisHistory(created.project.id, firstHypothesisId);
  assert.equal(history.versions.length, 2);
  assert.equal(history.evidenceLinks.length, 1);
  assert.equal(history.hypothesis.status, "leading");

  const reactionInput = {
    title: "Matched substrate oxidation",
    outcome: "success",
    yieldPercent: 72,
    selectivityPercent: 91,
    temperatureC: 80,
    durationHours: 12,
    notes: "Structured integration-test reaction.",
    sourceEvidenceId: evidenceId,
    observedAt: "2026-08-20T00:00:00.000Z",
    availableToSystemAt: "2026-08-20T00:02:00.000Z",
    components: [
      {
        role: "reactant",
        name: "Ethanol",
        smiles: "CCO",
        amountValue: 1,
        amountUnit: "mmol",
        equivalents: 1
      },
      {
        role: "product",
        name: "Acetaldehyde",
        smiles: "CC=O",
        amountValue: null,
        amountUnit: "",
        equivalents: null
      },
      {
        role: "catalyst",
        name: "Catalyst C",
        smiles: "",
        amountValue: null,
        amountUnit: "",
        equivalents: 0.05
      }
    ]
  };
  const withReaction = await repository.appendReaction(created.project.id, reactionInput);
  const reactionId = withReaction.reactions[0].id;
  const componentId = withReaction.reactions[0].components[0].id;
  assert.equal(withReaction.reactions[0].reactionSmiles, "CCO>>CC=O");
  assert.equal(withReaction.reactions[0].components[0].structureStatus, "unvalidated");
  const service = await import(serviceUrl);
  const exported = await service.exportProjectReactions(created.project.id);
  assert.match(exported.csv, /reaction_id,title,outcome,reaction_smiles/);
  assert.match(exported.csv, /CCO>>CC=O/);
  assert.match(exported.filename, /persistence-verification-reactions\.csv/);

  const archived = await repository.archiveProject(created.project.id);
  assert.equal(archived.project.status, "archived");
  await assert.rejects(
    repository.appendEvidence(created.project.id, evidenceInput),
    /read-only/
  );
  await assert.rejects(
    repository.reviseHypothesis(created.project.id, firstHypothesisId, firstHypothesisInput),
    /read-only/
  );
  await assert.rejects(
    repository.appendReaction(created.project.id, reactionInput),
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
  await assert.rejects(
    repository.appendReaction(repository.PUBLIC_PROJECT_ID, reactionInput),
    /read-only/
  );

  const verifier = new Pool({ connectionString: testDatabaseUrl });
  const compatibilityWorkspace = await verifier.query(
    "SELECT hypotheses FROM research_workspaces WHERE project_id = $1",
    [created.project.id]
  );
  const compatibilityHypothesis = compatibilityWorkspace.rows[0].hypotheses.find(
    (hypothesis) => hypothesis.id === firstHypothesisId
  );
  assert.equal(compatibilityHypothesis.currentVersion, 2);
  assert.deepEqual(compatibilityHypothesis.supportingEvidence, [evidenceId]);
  await assert.rejects(
    verifier.query("UPDATE evidence_records SET title = 'changed' WHERE id = $1", [evidenceId]),
    /append-only/
  );
  await assert.rejects(
    verifier.query(
      "UPDATE hypothesis_versions SET change_reason = 'changed' WHERE hypothesis_id = $1",
      [firstHypothesisId]
    ),
    /append-only/
  );
  await assert.rejects(
    verifier.query(
      "DELETE FROM hypothesis_evidence_links WHERE hypothesis_id = $1 AND evidence_id = $2",
      [firstHypothesisId, evidenceId]
    ),
    /append-only/
  );
  await assert.rejects(
    verifier.query("UPDATE reaction_records SET title = 'changed' WHERE id = $1", [reactionId]),
    /append-only/
  );
  await assert.rejects(
    verifier.query("DELETE FROM reaction_components WHERE id = $1", [componentId]),
    /append-only/
  );
  await verifier.end();
  await database.closeDatabase();

  const script = `
    const repository = await import(process.env.REPOSITORY_MODULE_URL);
    const database = await import(process.env.DATABASE_MODULE_URL);
    await repository.initializeResearchRepository();
    const state = await repository.loadState(process.env.TEST_PROJECT_ID);
    const history = await repository.getHypothesisHistory(
      process.env.TEST_PROJECT_ID,
      process.env.TEST_HYPOTHESIS_ID
    );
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
      hypothesisTitles: state.hypotheses.map((hypothesis) => hypothesis.title),
      reactionTitle: state.reactions[0].title,
      reactionSmiles: state.reactions[0].reactionSmiles,
      reactionStructureStatuses: state.reactions[0].components.map((component) => component.structureStatus),
      historyVersionCount: history.versions.length,
      evidenceLinkCount: history.evidenceLinks.length,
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
      TEST_PROJECT_NAME: created.project.name,
      TEST_HYPOTHESIS_ID: firstHypothesisId
    }
  });
  const persisted = JSON.parse(stdout.trim());

  assert.equal(persisted.projectId, created.project.id);
  assert.equal(persisted.evidenceTitle, "Durable evidence");
  assert.equal(persisted.reactionTitle, "Matched substrate oxidation");
  assert.equal(persisted.reactionSmiles, "CCO>>CC=O");
  assert.deepEqual(new Set(persisted.reactionStructureStatuses), new Set(["unvalidated"]));
  assert.deepEqual(new Set(persisted.hypothesisTitles), new Set([
    "Electronic activation controls conversion",
    "Steric accessibility controls conversion"
  ]));
  assert.equal(persisted.historyVersionCount, 2);
  assert.equal(persisted.evidenceLinkCount, 1);
  for (const type of [
    "project-created",
    "evidence-added",
    "hypothesis-created",
    "hypothesis-evidence-linked",
    "hypothesis-revised",
    "reaction-recorded",
    "project-archived",
    "project-restored"
  ]) {
    assert.ok(persisted.auditTypes.includes(type), `missing audit event ${type}`);
  }
  assert.equal(persisted.deletion.deleted, true);
  assert.deepEqual(persisted.deletion.deletedCounts, {
    evidence: 1,
    auditEvents: 10,
    hypotheses: 2,
    reactions: 1,
    experiments: 0
  });
  assert.equal(persisted.deletedStateUnavailable, true);
});
