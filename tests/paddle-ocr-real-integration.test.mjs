import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import test from "node:test";
import { promisify } from "node:util";
import pg from "pg";

const { Pool } = pg;
const run = promisify(execFile);
const enabled = process.env.RUN_REAL_PADDLE_OCR_TESTS === "1";
const adminUrl = process.env.TEST_DATABASE_SERVER_URL
  || "postgresql://auto_r:auto_r_local@127.0.0.1:54329/postgres";
const testDatabaseUrl = "postgresql://auto_r:auto_r_local@127.0.0.1:54329/auto_r_ocr_test";
const fixtureOne = process.env.AUTO_R_OCR_HELDOUT_ONE || "";
const fixtureTwo = process.env.AUTO_R_OCR_HELDOUT_TWO || "";
const ocrRepositoryUrl = new URL("../apps/api/src/repositories/ocr-repository.mjs", import.meta.url).href;
const literatureRepositoryUrl = new URL("../apps/api/src/repositories/literature-repository.mjs", import.meta.url).href;
const databaseUrl = new URL("../apps/api/src/repositories/database.mjs", import.meta.url).href;

test("real PaddleOCR held-out scans pass exact deployment and source gates", { skip: !enabled, timeout: 20 * 60 * 1000 }, async (t) => {
  assert.ok(fixtureOne && fixtureTwo, "Two real held-out scan paths are required");
  assert.notEqual(fixtureOne, fixtureTwo);

  const admin = new Pool({ connectionString: adminUrl });
  await admin.query("DROP DATABASE IF EXISTS auto_r_ocr_test WITH (FORCE)");
  await admin.query("CREATE DATABASE auto_r_ocr_test");
  const uploadsRoot = await mkdtemp("/tmp/auto-r-real-ocr-uploads-");
  const previousEnvironment = Object.fromEntries([
    "DATABASE_URL",
    "AUTO_R_UPLOADS_ROOT",
    "AUTO_R_ENABLE_PADDLE_OCR",
    "AUTO_R_PADDLE_OCR_PYTHON",
    "AUTO_R_PADDLE_OCR_SITE_PACKAGES",
    "AUTO_R_PADDLE_OCR_MODEL_ROOT"
  ].map((key) => [key, process.env[key]]));

  process.env.DATABASE_URL = testDatabaseUrl;
  process.env.AUTO_R_UPLOADS_ROOT = uploadsRoot;
  process.env.AUTO_R_ENABLE_PADDLE_OCR = "false";
  process.env.AUTO_R_PADDLE_OCR_PYTHON ||= "/Library/Developer/CommandLineTools/usr/bin/python3";
  process.env.AUTO_R_PADDLE_OCR_SITE_PACKAGES ||= "/Users/Shared/AutoR/paddleocr/site-packages";
  process.env.AUTO_R_PADDLE_OCR_MODEL_ROOT ||= "/Users/Shared/AutoR/paddleocr/models";

  let database;
  let databaseClosed = false;
  t.after(async () => {
    if (database && !databaseClosed) await database.closeDatabase();
    await admin.query("DROP DATABASE IF EXISTS auto_r_ocr_test WITH (FORCE)");
    await admin.end();
    await rm(uploadsRoot, { recursive: true, force: true });
    for (const [key, value] of Object.entries(previousEnvironment)) {
      if (value == null) delete process.env[key];
      else process.env[key] = value;
    }
  });

  const repository = await import("../apps/api/src/repositories/research-state-repository.mjs");
  const literatureService = await import("../apps/api/src/services/literature-service.mjs");
  const paddleOcrService = await import("../apps/api/src/services/paddle-ocr-service.mjs");
  const researchService = await import("../apps/api/src/services/research-service.mjs");
  database = await import("../apps/api/src/repositories/database.mjs");

  await repository.initializeResearchRepository();
  const { program } = await researchService.createResearchProgram({
    name: "Real PaddleOCR held-out evaluation",
    description: "Temporary isolated evaluation Program."
  });
  const state = await researchService.createResearchProject({
    programId: program.id,
    name: "Real chemistry scan evaluation",
    objective: "Verify local OCR without granting scientific authority.",
    constraints: ["Use only the two frozen held-out scans."],
    successCriteria: ["Both exact OCR Cases pass."],
    budgetNotes: "Local evaluation only.",
    safetyConstraints: ["No network inside the OCR Worker."],
    stopConditions: ["Stop on any verification or binding failure."]
  });
  const projectId = state.project.id;

  const documents = await Promise.all([
    literatureService.ingestLiteratureDocument(projectId, {
      title: "Held-out Organoborane coupling scan",
      doi: "",
      originalFilename: "heldout-suzuki-scan.pdf"
    }, await readFile(fixtureOne)),
    literatureService.ingestLiteratureDocument(projectId, {
      title: "Held-out automated reaction discovery scan",
      doi: "10.48550/arXiv.1505.01041",
      originalFilename: "heldout-reaction-discovery-scan.pdf"
    }, await readFile(fixtureTwo))
  ]);
  assert.equal(new Set(documents.map((document) => document.sha256)).size, 2);
  assert.deepEqual(documents.map((document) => document.status), ["ocr-required", "ocr-required"]);
  assert.deepEqual(documents.map((document) => document.pageCount), [1, 1]);

  const statusBefore = await paddleOcrService.getPaddleOcrStatus();
  assert.equal(statusBefore.installed, true);
  assert.equal(statusBefore.evaluationReady, true);
  assert.equal(statusBefore.ready, false);
  assert.deepEqual(statusBefore.versions, { paddle: "3.2.1", paddleocr: "3.6.0", python: "3.9.23" });

  const caseDefinitions = [
    { document: documents[0], name: "Organoborane scan", expectedTerms: ["organoborane", "coupling", "Suzuki"] },
    { document: documents[1], name: "Reaction discovery scan", expectedTerms: ["automated", "reaction", "optimization"] }
  ];
  const evaluations = [];
  for (const [index, definition] of caseDefinitions.entries()) {
    const created = await paddleOcrService.createPaddleOcrEvaluationCase({
      name: definition.name,
      projectId,
      documentId: definition.document.id,
      expectedPageCount: 1,
      expectedTerms: definition.expectedTerms,
      researcherConfirmed: true,
      idempotencyKey: `real-ocr-case-${index + 1}`
    });
    const executed = await paddleOcrService.executePaddleOcrEvaluationCase(created.case.id, {
      reason: "Run the exact local held-out chemistry scan.",
      researcherConfirmed: true,
      idempotencyKey: `real-ocr-run-${index + 1}`
    });
    assert.equal(executed.run.status, "passed");
    assert.equal(executed.run.evaluationOnly, true);
    assert.equal(executed.run.isolationType, "macos-sandbox-exec");
    assert.equal(executed.verification.status, "passed");
    assert.equal(executed.evaluation.status, "passed");
    assert.ok(executed.run.totalCharacters >= statusBefore.profile.minimumTotalCharacters);
    assert.ok(executed.pages[0].textItems.length > 0);
    assert.ok(executed.pages[0].textItems.every((item) => item.boundingBox.length === 4));
    evaluations.push(executed.evaluation);
  }

  const evaluationSet = await paddleOcrService.createPaddleOcrEvaluationSet({
    evaluationRunIds: evaluations.map((evaluation) => evaluation.id),
    researcherConfirmed: true,
    idempotencyKey: "real-ocr-evaluation-set"
  });
  assert.equal(evaluationSet.set.status, "passed");
  assert.deepEqual(evaluationSet.set.gates, {
    minimumCases: true,
    allPassing: true,
    fullMeanTermRecall: true,
    fullMeanPageCoverage: true
  });

  await paddleOcrService.decidePaddleOcrDeployment({
    evaluationSetId: evaluationSet.set.id,
    action: "activate",
    expectedSetHash: evaluationSet.set.setHash,
    expectedProfileHash: evaluationSet.set.profileHash,
    expectedModelDigest: evaluationSet.set.modelDigest,
    expectedRuntimeHash: evaluationSet.set.runtimeHash,
    reason: "Activate only the exact Profile that passed both real held-out scans.",
    researcherConfirmed: true,
    idempotencyKey: "real-ocr-deployment"
  });
  process.env.AUTO_R_ENABLE_PADDLE_OCR = "true";
  const deployedStatus = await paddleOcrService.getPaddleOcrStatus();
  assert.equal(deployedStatus.ready, true);
  assert.equal(deployedStatus.profile.profileHash, evaluationSet.set.profileHash);

  const ordinary = await paddleOcrService.executePaddleOcr(projectId, documents[0].id, {
    reason: "Create one ordinary OCR result for exact researcher source approval.",
    researcherConfirmed: true,
    idempotencyKey: "real-ocr-ordinary-run"
  });
  assert.equal(ordinary.run.status, "passed");
  assert.equal(ordinary.run.evaluationOnly, false);
  const sourceDecision = await paddleOcrService.decidePaddleOcrSource(ordinary.run.id, {
    decision: "approved",
    expectedResultHash: ordinary.run.resultHash,
    expectedVerificationHash: ordinary.verification.verificationHash,
    reason: "Approve the exact passing OCR output as a searchable local source.",
    researcherConfirmed: true,
    idempotencyKey: "real-ocr-source-approval"
  });
  assert.equal(sourceDecision.decision, "approved");

  const search = await literatureService.searchProjectLiterature(projectId, documents[0].id, "palladium coupling");
  assert.ok(search.results.length > 0);
  const sourceResult = search.results[0];
  await literatureService.createProjectLiteratureEvidence(projectId, documents[0].id, {
    pageNumber: sourceResult.pageNumber,
    quote: sourceResult.quote,
    contextText: sourceResult.context,
    locatorLabel: `PDF p.${sourceResult.pageNumber}`,
    title: "Real OCR held-out Evidence",
    summary: "Researcher-confirmed OCR passage used only to verify provenance.",
    evidenceBasis: "reported",
    confidence: 0.8,
    observedAt: new Date().toISOString(),
    availableToSystemAt: new Date().toISOString()
  });
  const finalState = await researchService.getResearchState(projectId);
  const evidence = finalState.evidence.find((item) => item.title === "Real OCR held-out Evidence");
  assert.equal(evidence.provenance.extractionSource, "paddleocr-approved");
  assert.equal(evidence.provenance.ocrRunId, ordinary.run.id);
  assert.equal(evidence.provenance.ocrProfileHash, deployedStatus.profile.profileHash);
  const span = await database.query("SELECT * FROM literature_evidence_spans WHERE evidence_id = $1", [evidence.id]);
  assert.equal(span.rowCount, 1);
  assert.ok(span.rows[0].bounding_boxes.length > 0);
  assert.ok(span.rows[0].bounding_boxes.every((item) => item.ocrRunId === ordinary.run.id));

  await database.closeDatabase();
  databaseClosed = true;
  const replayScript = `
    process.env.DATABASE_URL = ${JSON.stringify(testDatabaseUrl)};
    const ocr = await import(${JSON.stringify(ocrRepositoryUrl)});
    const literature = await import(${JSON.stringify(literatureRepositoryUrl)});
    const database = await import(${JSON.stringify(databaseUrl)});
    const replay = await ocr.listOcrRuntime();
    const documents = await literature.listLiteratureDocuments(${JSON.stringify(projectId)});
    console.log(JSON.stringify({
      setHash: replay.evaluationSets.at(-1)?.setHash,
      deploymentAction: replay.deployments.at(-1)?.action,
      sourceDecision: replay.decisions.at(-1)?.decision,
      searchable: documents.find((document) => document.id === ${JSON.stringify(documents[0].id)})?.ocrSearchable
    }));
    await database.closeDatabase();
  `;
  const replayProcess = await run(process.execPath, ["--input-type=module", "-e", replayScript], {
    cwd: process.cwd(),
    env: { ...process.env, DATABASE_URL: testDatabaseUrl },
    timeout: 60_000,
    maxBuffer: 1024 * 1024
  });
  const replay = JSON.parse(replayProcess.stdout.trim().split("\n").at(-1));
  assert.equal(replay.setHash, evaluationSet.set.setHash);
  assert.equal(replay.deploymentAction, "activate");
  assert.equal(replay.sourceDecision, "approved");
  assert.equal(replay.searchable, true);
});
