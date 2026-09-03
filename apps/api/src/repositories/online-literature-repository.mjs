import crypto from "node:crypto";
import { query, withTransaction } from "./database.mjs";

const makeId = (prefix) => `${prefix}-${crypto.randomUUID()}`;
const iso = (value) => value ? new Date(value).toISOString() : null;

function databaseDateOrNull(value) {
  const candidate = String(value || "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(candidate)) return null;
  const date = new Date(`${candidate}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== candidate
    ? null
    : candidate;
}

function mapSearch(row) {
  return { id: row.id, sequence: Number(row.sequence), runId: row.run_id, stepId: row.step_id, projectId: row.project_id, programId: row.program_id, toolId: row.tool_id, capabilityRequestId: row.capability_request_id, capabilityAuthorizationId: row.capability_authorization_id, capabilityLoadId: row.capability_load_id, toolInvocationId: row.tool_invocation_id, adapterVersion: row.adapter_version, query: row.query_text, queryHash: row.query_hash, queryPrivacy: row.query_privacy, providers: row.providers, queryVariants: row.query_variants || [], informationCutoff: iso(row.information_cutoff), maxResults: Number(row.max_results), providerCalls: row.provider_calls, resultHash: row.result_hash, status: row.status, metadataOnly: row.metadata_only, fullTextRetrieved: row.full_text_retrieved, evidenceEligible: row.evidence_eligible, formalRecordWrite: row.formal_record_write, reason: row.reason, researcherConfirmed: row.researcher_confirmed, createdBy: row.created_by, idempotencyKey: row.idempotency_key, createdAt: iso(row.created_at) };
}

function mapCandidate(row) {
  return { id: row.id, sequence: Number(row.sequence), searchId: row.search_id, runId: row.run_id, rank: Number(row.rank), doi: row.doi, title: row.title, language: row.language || null, authors: row.authors, publicationDate: row.publication_date ? String(row.publication_date).slice(0, 10) : null, venue: row.venue, workType: row.work_type, landingUrl: row.landing_url, citedByCount: row.cited_by_count == null ? null : Number(row.cited_by_count), abstractAvailable: row.abstract_available, providers: row.providers, access: row.access, candidateHash: row.candidate_hash, metadataOnly: row.metadata_only, fullTextRetrieved: row.full_text_retrieved, evidenceEligible: row.evidence_eligible, createdAt: iso(row.created_at) };
}

function mapDecision(row) {
  return { id: row.id, sequence: Number(row.sequence), searchId: row.search_id, candidateId: row.candidate_id, runId: row.run_id, decision: row.decision, expectedCandidateHash: row.expected_candidate_hash, reason: row.reason, researcherConfirmed: row.researcher_confirmed, createdBy: row.created_by, autopilotDecisionId: row.autopilot_decision_id || null, idempotencyKey: row.idempotency_key, createdAt: iso(row.created_at) };
}

function mapAcquisition(row) {
  return { id: row.id, sequence: Number(row.sequence), searchId: row.search_id, candidateId: row.candidate_id, candidateDecisionId: row.candidate_decision_id, runId: row.run_id, projectId: row.project_id, literatureDocumentId: row.literature_document_id, adapterVersion: row.adapter_version, candidateHash: row.candidate_hash, sourceUrlHash: row.source_url_hash, license: row.license, contentVersion: row.content_version, byteCount: Number(row.byte_count), contentSha256: row.content_sha256, receipt: row.receipt, receiptHash: row.receipt_hash, status: row.status, evidenceWritten: row.evidence_written, formalRecordWrite: row.formal_record_write, reason: row.reason, researcherConfirmed: row.researcher_confirmed, createdBy: row.created_by, autopilotDecisionId: row.autopilot_decision_id || null, createdAt: iso(row.created_at) };
}

export async function recordOnlineLiteratureSearch(input) {
  let searchId;
  await withTransaction(async (client) => {
    const existing = await client.query(
      "SELECT * FROM agent_online_literature_searches WHERE run_id = $1 AND idempotency_key = $2",
      [input.runId, input.idempotencyKey]
    );
    if (existing.rowCount) {
      if (existing.rows[0].query_hash !== input.queryHash || existing.rows[0].result_hash !== input.resultHash) throw new Error("Online Literature Search idempotency conflict");
      searchId = existing.rows[0].id;
      return;
    }
    const binding = await client.query(
      `SELECT run.project_id, run.program_id, step.run_id AS step_run_id,
        invocation.run_id AS invocation_run_id, invocation.step_id AS invocation_step_id,
        invocation.project_id AS invocation_project_id, invocation.tool_id,
        invocation.capability_request_id, invocation.capability_authorization_id,
        invocation.capability_load_id
       FROM agent_runs run
       JOIN agent_steps step ON step.id = $2
       JOIN agent_tool_invocations invocation ON invocation.id = $3
       WHERE run.id = $1`,
      [input.runId, input.stepId, input.toolInvocationId]
    );
    if (!binding.rowCount) throw new Error("Online Literature Search binding is incomplete");
    const row = binding.rows[0];
    if (row.step_run_id !== input.runId || row.invocation_run_id !== input.runId
      || row.invocation_step_id !== input.stepId || row.invocation_project_id !== row.project_id
      || row.tool_id !== input.toolId || row.capability_request_id !== input.capabilityRequestId
      || row.capability_authorization_id !== input.capabilityAuthorizationId
      || row.capability_load_id !== input.capabilityLoadId) throw new Error("Online Literature Search authority binding mismatch");
    searchId = makeId("OLS");
    await client.query(
      `INSERT INTO agent_online_literature_searches (
        id, run_id, step_id, project_id, program_id, tool_id,
        capability_request_id, capability_authorization_id, capability_load_id,
        tool_invocation_id, adapter_version, query_text, query_hash, query_privacy,
        providers, query_variants, information_cutoff, max_results, provider_calls, result_hash,
        status, metadata_only, full_text_retrieved, evidence_eligible,
        formal_record_write, reason, researcher_confirmed, idempotency_key
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12,
        $13, 'public', $14::jsonb, $15::jsonb, $16, $17, $18::jsonb, $19,
        'candidates-ready', TRUE, FALSE, FALSE, FALSE, $20, TRUE, $21)`,
      [searchId, input.runId, input.stepId, row.project_id, row.program_id, input.toolId,
        input.capabilityRequestId, input.capabilityAuthorizationId, input.capabilityLoadId,
        input.toolInvocationId, input.adapterVersion, input.query, input.queryHash,
        JSON.stringify(input.providers), JSON.stringify(input.queryVariants || []), input.informationCutoff, input.maxResults,
        JSON.stringify(input.providerCalls), input.resultHash, input.reason, input.idempotencyKey]
    );
    for (const candidate of input.candidates) {
      await client.query(
        `INSERT INTO agent_online_literature_candidates (
          id, search_id, run_id, rank, doi, title, language, authors, publication_date,
          venue, work_type, landing_url, cited_by_count, abstract_available,
          providers, access, candidate_hash, metadata_only, full_text_retrieved,
          evidence_eligible
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, $10, $11, $12,
          $13, $14, $15::jsonb, $16::jsonb, $17, TRUE, FALSE, FALSE)`,
        [makeId("OLC"), searchId, input.runId, candidate.rank, candidate.doi,
          candidate.title, candidate.language, JSON.stringify(candidate.authors), databaseDateOrNull(candidate.publicationDate),
          candidate.venue, candidate.workType, candidate.landingUrl, candidate.citedByCount,
          candidate.abstractAvailable, JSON.stringify(candidate.providers),
          JSON.stringify(candidate.access), candidate.candidateHash]
      );
    }
  });
  return getOnlineLiteratureSearch(searchId);
}

export async function getOnlineLiteratureSearch(searchId) {
  const [search, candidates, decisions, acquisitions] = await Promise.all([
    query("SELECT * FROM agent_online_literature_searches WHERE id = $1", [searchId]),
    query("SELECT * FROM agent_online_literature_candidates WHERE search_id = $1 ORDER BY rank", [searchId]),
    query("SELECT * FROM agent_online_literature_candidate_decisions WHERE search_id = $1 ORDER BY sequence", [searchId]),
    query("SELECT * FROM agent_online_literature_acquisitions WHERE search_id = $1 ORDER BY sequence", [searchId])
  ]);
  if (!search.rowCount) throw new Error("Online Literature Search not found");
  return { search: mapSearch(search.rows[0]), candidates: candidates.rows.map(mapCandidate), decisions: decisions.rows.map(mapDecision), acquisitions: acquisitions.rows.map(mapAcquisition) };
}

export async function listRunOnlineLiteratureSearches(runId) {
  const result = await query("SELECT id FROM agent_online_literature_searches WHERE run_id = $1 ORDER BY sequence", [runId]);
  return Promise.all(result.rows.map((row) => getOnlineLiteratureSearch(row.id)));
}

export async function decideOnlineLiteratureCandidate(candidateId, input) {
  let searchId;
  await withTransaction(async (client) => {
    const candidate = await client.query("SELECT * FROM agent_online_literature_candidates WHERE id = $1 FOR SHARE", [candidateId]);
    if (!candidate.rowCount) throw new Error("Online Literature Candidate not found");
    const row = candidate.rows[0];
    searchId = row.search_id;
    if (row.candidate_hash !== input.expectedCandidateHash) throw new Error("Online Literature Candidate hash is stale");
    const autopilot = (input.createdBy || "researcher") === "harness-autopilot";
    if (autopilot) {
      if (!input.autopilotDecisionId) throw new Error("Autopilot source selection requires a Policy Decision");
      const policyDecision = await client.query(
        `SELECT run_id, action, target_type, target_id, decision
         FROM agent_autopilot_decisions WHERE id = $1 FOR SHARE`,
        [input.autopilotDecisionId]
      );
      const boundDecision = policyDecision.rows[0];
      if (!boundDecision || boundDecision.run_id !== row.run_id || boundDecision.action !== "open-pdf-acquisition"
        || boundDecision.target_type !== "online-literature-candidate" || boundDecision.target_id !== candidateId
        || boundDecision.decision !== "auto-execute") throw new Error("Autopilot source Decision binding mismatch");
    } else if (input.autopilotDecisionId) {
      throw new Error("Researcher source selection cannot claim an Autopilot Decision");
    }
    const existing = await client.query("SELECT * FROM agent_online_literature_candidate_decisions WHERE candidate_id = $1", [candidateId]);
    if (existing.rowCount) {
      if (existing.rows[0].decision !== input.decision || existing.rows[0].expected_candidate_hash !== input.expectedCandidateHash) throw new Error("Online Literature Candidate already has a different decision");
      return;
    }
    await client.query(
      `INSERT INTO agent_online_literature_candidate_decisions (
        id, search_id, candidate_id, run_id, decision, expected_candidate_hash,
        reason, researcher_confirmed, created_by, autopilot_decision_id, idempotency_key
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, TRUE, $8, $9, $10)`,
      [makeId("OLD"), row.search_id, candidateId, row.run_id, input.decision,
        input.expectedCandidateHash, input.reason, input.createdBy || "researcher", input.autopilotDecisionId || null, input.idempotencyKey]
    );
  });
  return getOnlineLiteratureSearch(searchId);
}

export async function getOnlineLiteratureCandidateForAcquisition(candidateId, candidateDecisionId) {
  const result = await query(
    `SELECT candidate.*, search.project_id, search.program_id, search.query_hash,
      decision.id AS decision_id, decision.decision, decision.expected_candidate_hash
     FROM agent_online_literature_candidates candidate
     JOIN agent_online_literature_searches search ON search.id = candidate.search_id
     JOIN agent_online_literature_candidate_decisions decision
       ON decision.candidate_id = candidate.id AND decision.id = $2
     WHERE candidate.id = $1`,
    [candidateId, candidateDecisionId]
  );
  if (!result.rowCount) throw new Error("Selected Online Literature Candidate not found");
  const row = result.rows[0];
  if (row.decision !== "selected-for-acquisition" || row.expected_candidate_hash !== row.candidate_hash) throw new Error("Online Literature Candidate is not approved for acquisition");
  return { candidate: mapCandidate(row), projectId: row.project_id, programId: row.program_id, queryHash: row.query_hash, decisionId: row.decision_id };
}

export async function recordOnlineLiteratureAcquisition(input) {
  let stored;
  let created = false;
  await withTransaction(async (client) => {
    const autopilot = (input.createdBy || "researcher") === "harness-autopilot";
    if (autopilot) {
      if (!input.autopilotDecisionId) throw new Error("Autopilot acquisition requires a Policy Decision");
      const policyDecision = await client.query(
        `SELECT run_id, action, target_type, target_id, decision
         FROM agent_autopilot_decisions WHERE id = $1 FOR SHARE`,
        [input.autopilotDecisionId]
      );
      const boundDecision = policyDecision.rows[0];
      if (!boundDecision || boundDecision.run_id !== input.runId || boundDecision.action !== "open-pdf-acquisition"
        || boundDecision.target_type !== "online-literature-candidate" || boundDecision.target_id !== input.candidateId
        || boundDecision.decision !== "auto-execute") throw new Error("Autopilot acquisition Decision binding mismatch");
    } else if (input.autopilotDecisionId) {
      throw new Error("Researcher acquisition cannot claim an Autopilot Decision");
    }
    const result = await client.query(
      `INSERT INTO agent_online_literature_acquisitions (
        id, search_id, candidate_id, candidate_decision_id, run_id, project_id,
        literature_document_id, adapter_version, candidate_hash, source_url_hash,
        license, content_version, byte_count, content_sha256, receipt, receipt_hash,
        status, evidence_written, formal_record_write, reason, researcher_confirmed,
        created_by, autopilot_decision_id, idempotency_key
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12,
        $13, $14, $15::jsonb, $16, 'ingested', FALSE, FALSE, $17, TRUE, $18, $19, $20)
      ON CONFLICT (idempotency_key) DO NOTHING RETURNING *`,
      [makeId("OLA"), input.searchId, input.candidateId, input.candidateDecisionId,
        input.runId, input.projectId, input.literatureDocumentId, input.adapterVersion,
        input.candidateHash, input.sourceUrlHash, input.license, input.contentVersion,
        input.byteCount, input.contentSha256, JSON.stringify(input.receipt),
        input.receiptHash, input.reason, input.createdBy || "researcher", input.autopilotDecisionId || null, input.idempotencyKey]
    );
    if (result.rowCount) { stored = result.rows[0]; created = true; return; }
    const existing = await client.query("SELECT * FROM agent_online_literature_acquisitions WHERE idempotency_key = $1", [input.idempotencyKey]);
    if (!existing.rowCount || existing.rows[0].candidate_hash !== input.candidateHash || existing.rows[0].content_sha256 !== input.contentSha256) throw new Error("Online Literature Acquisition idempotency conflict");
    stored = existing.rows[0];
  });
  return { acquisition: mapAcquisition(stored), created };
}

export async function listRunOnlineLiteratureAcquisitions(runId) {
  const result = await query("SELECT * FROM agent_online_literature_acquisitions WHERE run_id = $1 ORDER BY sequence", [runId]);
  return result.rows.map(mapAcquisition);
}
