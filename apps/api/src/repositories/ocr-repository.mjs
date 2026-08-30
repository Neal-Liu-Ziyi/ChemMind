import crypto from "node:crypto";
import { query, withTransaction } from "./database.mjs";

const makeId = (prefix) => `${prefix}-${crypto.randomUUID()}`;
const iso = (value) => value == null ? null : new Date(value).toISOString();
function stableValue(value) { if (Array.isArray(value)) return value.map(stableValue); if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => [key, stableValue(child)])); return value; }
const hash = (value) => `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableValue(value))).digest("hex")}`;

function mapRun(row) { return { id: row.id, sequence: Number(row.sequence), programId: row.program_id, projectId: row.project_id, documentId: row.document_id, documentSha256: row.document_sha256, profile: row.profile, profileHash: row.profile_hash, modelDigest: row.model_digest, runtimeHash: row.runtime_hash, status: row.status, pageCount: Number(row.page_count), totalCharacters: Number(row.total_characters), resultHash: row.result_hash, evaluationOnly: row.evaluation_only, errorCode: row.error_code, durationMs: row.duration_ms == null ? null : Number(row.duration_ms), sandboxId: row.sandbox_id, isolationType: row.isolation_type, createdBy: row.created_by, createdAt: iso(row.created_at) }; }
function mapPage(row) { return { id: row.id, sequence: Number(row.sequence), ocrRunId: row.ocr_run_id, programId: row.program_id, documentId: row.document_id, pageNumber: Number(row.page_number), textContent: row.text_content, textItems: row.text_items, characterCount: Number(row.character_count), meanConfidence: Number(row.mean_confidence), minimumConfidence: Number(row.minimum_confidence), pageImageHash: row.page_image_hash, coordinateSpace: row.coordinate_space, createdAt: iso(row.created_at) }; }
function mapVerification(row) { return { id: row.id, sequence: Number(row.sequence), ocrRunId: row.ocr_run_id, verifierVersion: row.verifier_version, status: row.status, classification: row.classification, findings: row.findings, gates: row.gates, verificationHash: row.verification_hash, createdBy: row.created_by, createdAt: iso(row.created_at) }; }
function mapDecision(row) { return { id: row.id, sequence: Number(row.sequence), ocrRunId: row.ocr_run_id, verificationId: row.verification_id, documentId: row.document_id, decision: row.decision, expectedResultHash: row.expected_result_hash, expectedVerificationHash: row.expected_verification_hash, reason: row.reason, researcherConfirmed: row.researcher_confirmed, decisionHash: row.decision_hash, createdBy: row.created_by, createdAt: iso(row.created_at) }; }
function mapCase(row) { return { id: row.id, sequence: Number(row.sequence), name: row.name, projectId: row.project_id, documentId: row.document_id, documentSha256: row.document_sha256, expectedPageCount: Number(row.expected_page_count), expectedTerms: row.expected_terms, split: row.split, caseHash: row.case_hash, researcherConfirmed: row.researcher_confirmed, createdAt: iso(row.created_at) }; }
function mapEvaluationRun(row) { return { id: row.id, sequence: Number(row.sequence), caseId: row.case_id, ocrRunId: row.ocr_run_id, verificationId: row.verification_id, profileHash: row.profile_hash, status: row.status, metrics: row.metrics, gates: row.gates, evaluationHash: row.evaluation_hash, createdBy: row.created_by, createdAt: iso(row.created_at) }; }
function mapSet(row) { return { id: row.id, sequence: Number(row.sequence), evaluationRunIds: row.evaluation_run_ids, profileHash: row.profile_hash, modelDigest: row.model_digest, runtimeHash: row.runtime_hash, status: row.status, metrics: row.metrics, gates: row.gates, setHash: row.set_hash, researcherConfirmed: row.researcher_confirmed, createdAt: iso(row.created_at) }; }
function mapDeployment(row) { return { id: row.id, sequence: Number(row.sequence), evaluationSetId: row.evaluation_set_id, profileHash: row.profile_hash, modelDigest: row.model_digest, runtimeHash: row.runtime_hash, action: row.action, reason: row.reason, researcherConfirmed: row.researcher_confirmed, decisionHash: row.decision_hash, createdBy: row.created_by, createdAt: iso(row.created_at) }; }

export async function recordOcrRun({ projectId, documentId, profile, result, verification, evaluationOnly = false, durationMs = null, errorCode = null, sandboxId = null, isolationType = null, idempotencyKey }) {
  const existing = await query("SELECT * FROM literature_ocr_runs WHERE idempotency_key = $1", [idempotencyKey]);
  if (existing.rowCount) {
    if (existing.rows[0].document_id !== documentId || existing.rows[0].result_hash !== result.resultHash) throw new Error("OCR Run idempotency conflict");
    return getOcrRun(existing.rows[0].id);
  }
  let runId;
  await withTransaction(async (client) => {
    const documentResult = await client.query(`SELECT document.*, project.program_id AS project_program_id, project.status AS project_status, program.status AS program_status FROM literature_documents document JOIN projects project ON project.id = $1 AND project.program_id = document.program_id JOIN research_programs program ON program.id = project.program_id WHERE document.id = $2 FOR SHARE OF document, project, program`, [projectId, documentId]);
    if (!documentResult.rowCount) throw new Error("OCR document not found in the current Program");
    const document = documentResult.rows[0];
    if (document.status !== "ocr-required" || document.lifecycle_status !== "active" || document.project_status !== "active" || document.program_status !== "active") throw new Error("OCR requires an active ocr-required document, Project and Program");
    if (document.sha256 !== result.documentSha256 || result.documentId !== documentId || verification.resultHash !== result.resultHash) throw new Error("OCR Run document/result/verification binding is invalid");
    runId = makeId("OCR");
    await client.query(`INSERT INTO literature_ocr_runs (id,program_id,project_id,document_id,document_sha256,profile,profile_hash,model_digest,runtime_hash,status,page_count,total_characters,result_hash,evaluation_only,error_code,duration_ms,sandbox_id,isolation_type,idempotency_key) VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)`, [runId, document.program_id, projectId, documentId, document.sha256, JSON.stringify(profile), profile.profileHash, profile.modelDigest, profile.runtimeHash, verification.status, result.pageCount, result.totalCharacters, result.resultHash, evaluationOnly, errorCode, durationMs, sandboxId, isolationType, idempotencyKey]);
    for (const page of result.pages) await client.query(`INSERT INTO literature_ocr_pages (id,ocr_run_id,program_id,document_id,page_number,text_content,text_items,character_count,mean_confidence,minimum_confidence,page_image_hash) VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9,$10,$11)`, [makeId("OCP"), runId, document.program_id, documentId, page.pageNumber, page.textContent, JSON.stringify(page.textItems), page.textContent.length, page.meanConfidence, page.minimumConfidence, page.pageImageHash]);
    await client.query(`INSERT INTO literature_ocr_verifications (id,ocr_run_id,verifier_version,status,classification,findings,gates,verification_hash) VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8)`, [makeId("OCV"), runId, verification.verifierVersion, verification.status, verification.classification, JSON.stringify(verification.findings), JSON.stringify(verification.gates), verification.verificationHash]);
  });
  return getOcrRun(runId);
}

export async function getOcrRun(runId) {
  const [run, pages, verification, decision] = await Promise.all([query("SELECT * FROM literature_ocr_runs WHERE id = $1", [runId]), query("SELECT * FROM literature_ocr_pages WHERE ocr_run_id = $1 ORDER BY page_number", [runId]), query("SELECT * FROM literature_ocr_verifications WHERE ocr_run_id = $1", [runId]), query("SELECT * FROM literature_ocr_source_decisions WHERE ocr_run_id = $1", [runId])]);
  if (!run.rowCount) throw new Error("OCR Run not found");
  return { run: mapRun(run.rows[0]), pages: pages.rows.map(mapPage), verification: verification.rowCount ? mapVerification(verification.rows[0]) : null, decision: decision.rowCount ? mapDecision(decision.rows[0]) : null };
}

export async function getOcrDeployment() {
  const result = await query("SELECT * FROM literature_ocr_deployment_decisions ORDER BY sequence DESC LIMIT 1");
  if (!result.rowCount || result.rows[0].action !== "activate") return null;
  return mapDeployment(result.rows[0]);
}

export async function decideOcrSourceUse({ ocrRunId, decision, expectedResultHash, expectedVerificationHash, reason, researcherConfirmed, idempotencyKey }) {
  if (researcherConfirmed !== true) throw new Error("Researcher confirmation is required for OCR source use");
  const existing = await query("SELECT * FROM literature_ocr_source_decisions WHERE idempotency_key = $1", [idempotencyKey]);
  if (existing.rowCount) return mapDecision(existing.rows[0]);
  const detail = await getOcrRun(ocrRunId);
  if (detail.decision) throw new Error("OCR Run already has a source-use decision");
  if (detail.run.resultHash !== expectedResultHash || detail.verification?.verificationHash !== expectedVerificationHash) throw new Error("OCR source decision hash binding is stale");
  if (decision === "approved") {
    if (detail.run.evaluationOnly || detail.verification?.status !== "passed") throw new Error("Only a passing ordinary OCR Run can become a source");
    const deployment = await getOcrDeployment();
    if (!deployment || deployment.profileHash !== detail.run.profileHash || deployment.modelDigest !== detail.run.modelDigest || deployment.runtimeHash !== detail.run.runtimeHash) throw new Error("OCR Profile is not actively deployed for this exact runtime");
  }
  const body = { ocrRunId, verificationId: detail.verification.id, documentId: detail.run.documentId, decision, expectedResultHash, expectedVerificationHash, reason, researcherConfirmed: true };
  const result = await query(`INSERT INTO literature_ocr_source_decisions (id,ocr_run_id,verification_id,document_id,decision,expected_result_hash,expected_verification_hash,reason,researcher_confirmed,decision_hash,idempotency_key) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,TRUE,$9,$10) RETURNING *`, [makeId("OCD"), ocrRunId, detail.verification.id, detail.run.documentId, decision, expectedResultHash, expectedVerificationHash, reason, hash(body), idempotencyKey]);
  return mapDecision(result.rows[0]);
}

export async function createOcrEvaluationCase({ name, projectId, documentId, expectedPageCount, expectedTerms, researcherConfirmed, idempotencyKey }) {
  if (researcherConfirmed !== true || !name || !projectId || !documentId || !Number.isInteger(expectedPageCount) || expectedPageCount < 1 || !Array.isArray(expectedTerms) || !expectedTerms.length || expectedTerms.length > 50) throw new Error("OCR Evaluation Case input is invalid");
  const existing = await query("SELECT * FROM literature_ocr_evaluation_cases WHERE idempotency_key = $1", [idempotencyKey]);
  if (existing.rowCount) return { case: mapCase(existing.rows[0]), created: false };
  const document = await query("SELECT document.id,document.sha256,document.status FROM literature_documents document JOIN projects project ON project.id = $1 AND project.program_id = document.program_id WHERE document.id = $2", [projectId, documentId]);
  if (!document.rowCount || document.rows[0].status !== "ocr-required") throw new Error("OCR Evaluation Case requires an ocr-required document");
  const normalizedTerms = [...new Set(expectedTerms.map((term) => String(term).trim()).filter((term) => term.length >= 2 && term.length <= 200))];
  if (!normalizedTerms.length) throw new Error("OCR Evaluation Case expected terms are invalid");
  const body = { name, projectId, documentId, documentSha256: document.rows[0].sha256, expectedPageCount, expectedTerms: normalizedTerms, split: "held-out" };
  const result = await query(`INSERT INTO literature_ocr_evaluation_cases (id,name,project_id,document_id,document_sha256,expected_page_count,expected_terms,case_hash,researcher_confirmed,idempotency_key) VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,TRUE,$9) RETURNING *`, [makeId("OCC"), name, projectId, documentId, document.rows[0].sha256, expectedPageCount, JSON.stringify(normalizedTerms), hash(body), idempotencyKey]);
  return { case: mapCase(result.rows[0]), created: true };
}

export async function getOcrEvaluationCase(caseId) {
  const result = await query("SELECT * FROM literature_ocr_evaluation_cases WHERE id = $1", [caseId]);
  if (!result.rowCount) throw new Error("OCR Evaluation Case not found");
  return mapCase(result.rows[0]);
}

export async function recordOcrEvaluationRun({ caseId, ocrRunId, idempotencyKey }) {
  const existing = await query("SELECT * FROM literature_ocr_evaluation_runs WHERE idempotency_key = $1", [idempotencyKey]);
  if (existing.rowCount) return { evaluation: mapEvaluationRun(existing.rows[0]), created: false };
  const caseResult = await query("SELECT * FROM literature_ocr_evaluation_cases WHERE id = $1", [caseId]);
  if (!caseResult.rowCount) throw new Error("OCR Evaluation Case not found");
  const evaluationCase = mapCase(caseResult.rows[0]);
  const detail = await getOcrRun(ocrRunId);
  if (!detail.run.evaluationOnly || detail.run.documentId !== evaluationCase.documentId || detail.run.documentSha256 !== evaluationCase.documentSha256) throw new Error("OCR Evaluation Run binding is invalid");
  const text = detail.pages.map((page) => page.textContent).join("\n").toLowerCase();
  const matchedTerms = evaluationCase.expectedTerms.filter((term) => text.includes(term.toLowerCase()));
  const metrics = { expectedTermCount: evaluationCase.expectedTerms.length, matchedTermCount: matchedTerms.length, termRecall: matchedTerms.length / evaluationCase.expectedTerms.length, expectedPageCount: evaluationCase.expectedPageCount, observedPageCount: detail.run.pageCount, pageCoverage: Math.min(1, detail.run.pageCount / evaluationCase.expectedPageCount), totalCharacters: detail.run.totalCharacters };
  const gates = { verificationPassed: detail.verification?.status === "passed", exactPageCount: detail.run.pageCount === evaluationCase.expectedPageCount, fullTermRecall: metrics.termRecall === 1 };
  const status = Object.values(gates).every(Boolean) ? "passed" : detail.verification?.status === "failed" ? "failed" : "limited";
  const body = { caseId, ocrRunId, verificationId: detail.verification.id, profileHash: detail.run.profileHash, status, metrics, gates };
  const result = await query(`INSERT INTO literature_ocr_evaluation_runs (id,case_id,ocr_run_id,verification_id,profile_hash,status,metrics,gates,evaluation_hash,idempotency_key) VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb,$9,$10) RETURNING *`, [makeId("OER"), caseId, ocrRunId, detail.verification.id, detail.run.profileHash, status, JSON.stringify(metrics), JSON.stringify(gates), hash(body), idempotencyKey]);
  return { evaluation: mapEvaluationRun(result.rows[0]), created: true };
}

export async function createOcrEvaluationSet({ evaluationRunIds, researcherConfirmed, idempotencyKey }) {
  if (researcherConfirmed !== true || !Array.isArray(evaluationRunIds) || new Set(evaluationRunIds).size < 2) throw new Error("OCR Evaluation Set requires two distinct Runs and researcher confirmation");
  const existing = await query("SELECT * FROM literature_ocr_evaluation_sets WHERE idempotency_key = $1", [idempotencyKey]);
  if (existing.rowCount) return { set: mapSet(existing.rows[0]), created: false };
  const result = await query(`SELECT evaluation.*, run.model_digest, run.runtime_hash, run.document_id, c.case_hash FROM literature_ocr_evaluation_runs evaluation JOIN literature_ocr_runs run ON run.id = evaluation.ocr_run_id JOIN literature_ocr_evaluation_cases c ON c.id = evaluation.case_id WHERE evaluation.id = ANY($1::text[]) ORDER BY evaluation.id`, [evaluationRunIds]);
  if (result.rowCount !== new Set(evaluationRunIds).size || new Set(result.rows.map((row) => row.case_id)).size < 2 || new Set(result.rows.map((row) => row.document_id)).size < 2) throw new Error("OCR Evaluation Set requires two distinct held-out documents");
  if (new Set(result.rows.map((row) => row.profile_hash)).size !== 1 || new Set(result.rows.map((row) => row.model_digest)).size !== 1 || new Set(result.rows.map((row) => row.runtime_hash)).size !== 1) throw new Error("OCR Evaluation Set Profile/runtime bindings differ");
  const metrics = { caseCount: result.rowCount, meanTermRecall: result.rows.reduce((sum, row) => sum + Number(row.metrics.termRecall), 0) / result.rowCount, meanPageCoverage: result.rows.reduce((sum, row) => sum + Number(row.metrics.pageCoverage), 0) / result.rowCount };
  const gates = { minimumCases: result.rowCount >= 2, allPassing: result.rows.every((row) => row.status === "passed"), fullMeanTermRecall: metrics.meanTermRecall === 1, fullMeanPageCoverage: metrics.meanPageCoverage === 1 };
  const status = Object.values(gates).every(Boolean) ? "passed" : "failed";
  const body = { evaluationRunIds: [...new Set(evaluationRunIds)].sort(), profileHash: result.rows[0].profile_hash, modelDigest: result.rows[0].model_digest, runtimeHash: result.rows[0].runtime_hash, status, metrics, gates };
  const setResult = await query(`INSERT INTO literature_ocr_evaluation_sets (id,evaluation_run_ids,profile_hash,model_digest,runtime_hash,status,metrics,gates,set_hash,researcher_confirmed,idempotency_key) VALUES ($1,$2::jsonb,$3,$4,$5,$6,$7::jsonb,$8::jsonb,$9,TRUE,$10) RETURNING *`, [makeId("OES"), JSON.stringify(body.evaluationRunIds), body.profileHash, body.modelDigest, body.runtimeHash, status, JSON.stringify(metrics), JSON.stringify(gates), hash(body), idempotencyKey]);
  return { set: mapSet(setResult.rows[0]), created: true };
}

export async function decideOcrDeployment({ evaluationSetId, action, expectedSetHash, expectedProfileHash, expectedModelDigest, expectedRuntimeHash, reason, researcherConfirmed, idempotencyKey }) {
  if (researcherConfirmed !== true || !["activate", "deactivate"].includes(action)) throw new Error("OCR Deployment Decision input is invalid");
  const existing = await query("SELECT * FROM literature_ocr_deployment_decisions WHERE idempotency_key = $1", [idempotencyKey]);
  if (existing.rowCount) return { decision: mapDeployment(existing.rows[0]), created: false };
  const setResult = await query("SELECT * FROM literature_ocr_evaluation_sets WHERE id = $1", [evaluationSetId]);
  if (!setResult.rowCount) throw new Error("OCR Evaluation Set not found");
  const set = mapSet(setResult.rows[0]);
  if (set.setHash !== expectedSetHash || set.profileHash !== expectedProfileHash || set.modelDigest !== expectedModelDigest || set.runtimeHash !== expectedRuntimeHash || (action === "activate" && set.status !== "passed")) throw new Error("OCR Deployment exact-hash gate failed");
  const body = { evaluationSetId, profileHash: set.profileHash, modelDigest: set.modelDigest, runtimeHash: set.runtimeHash, action, reason, researcherConfirmed: true };
  const result = await query(`INSERT INTO literature_ocr_deployment_decisions (id,evaluation_set_id,profile_hash,model_digest,runtime_hash,action,reason,researcher_confirmed,decision_hash,idempotency_key) VALUES ($1,$2,$3,$4,$5,$6,$7,TRUE,$8,$9) RETURNING *`, [makeId("ODD"), evaluationSetId, set.profileHash, set.modelDigest, set.runtimeHash, action, reason, hash(body), idempotencyKey]);
  return { decision: mapDeployment(result.rows[0]), created: true };
}

export async function listOcrRuntime() {
  const [runs, pages, verifications, decisions, cases, evaluationRuns, sets, deployments] = await Promise.all([query("SELECT * FROM literature_ocr_runs ORDER BY sequence"), query("SELECT * FROM literature_ocr_pages ORDER BY sequence"), query("SELECT * FROM literature_ocr_verifications ORDER BY sequence"), query("SELECT * FROM literature_ocr_source_decisions ORDER BY sequence"), query("SELECT * FROM literature_ocr_evaluation_cases ORDER BY sequence"), query("SELECT * FROM literature_ocr_evaluation_runs ORDER BY sequence"), query("SELECT * FROM literature_ocr_evaluation_sets ORDER BY sequence"), query("SELECT * FROM literature_ocr_deployment_decisions ORDER BY sequence")]);
  return { runs: runs.rows.map(mapRun), pages: pages.rows.map(mapPage), verifications: verifications.rows.map(mapVerification), decisions: decisions.rows.map(mapDecision), cases: cases.rows.map(mapCase), evaluationRuns: evaluationRuns.rows.map(mapEvaluationRun), evaluationSets: sets.rows.map(mapSet), deployments: deployments.rows.map(mapDeployment) };
}
