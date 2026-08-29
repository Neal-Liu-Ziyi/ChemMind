import crypto from "node:crypto";
import { scanForSensitiveData, buildCandidateVersion, validateCandidateRevision } from "@auto-r/agent";
import { query, withTransaction } from "./database.mjs";

const makeId = (prefix) => `${prefix}-${crypto.randomUUID()}`;
const iso = (value) => value == null ? null : new Date(value).toISOString();
const stableHash = (value) => `sha256:${crypto.createHash("sha256").update(JSON.stringify(value)).digest("hex")}`;

function mapVersion(row) {
  return {
    id: row.id,
    candidateVersionId: row.id,
    sequence: Number(row.sequence),
    candidateId: row.candidate_id,
    runId: row.run_id,
    stepId: row.step_id,
    version: Number(row.version),
    parentVersionId: row.parent_version_id,
    artifactId: row.artifact_id,
    artifactType: row.artifact_type,
    content: row.content,
    contentHash: row.content_hash,
    sourceSpanIds: row.source_span_ids,
    changedFields: row.changed_fields,
    verifierFindingIds: row.verifier_finding_ids,
    revisionType: row.revision_type,
    changeReason: row.change_reason,
    createdByAgentId: row.created_by_agent_id,
    idempotencyKey: row.idempotency_key,
    createdAt: iso(row.created_at)
  };
}

function mapFinding(row) {
  return {
    id: row.id,
    sequence: Number(row.sequence),
    candidateId: row.candidate_id,
    candidateVersionId: row.candidate_version_id,
    classification: row.classification,
    route: row.route,
    status: row.status,
    findings: row.findings,
    findingHash: row.finding_hash,
    reason: row.reason,
    createdBy: row.created_by,
    idempotencyKey: row.idempotency_key,
    createdAt: iso(row.created_at)
  };
}

function mapEvent(row) {
  return {
    id: row.id,
    sequence: Number(row.sequence),
    candidateId: row.candidate_id,
    candidateVersionId: row.candidate_version_id,
    findingId: row.finding_id,
    eventType: row.event_type,
    payload: row.payload,
    createdBy: row.created_by,
    idempotencyKey: row.idempotency_key,
    createdAt: iso(row.created_at)
  };
}

async function getCandidateRows(candidateId) {
  const [candidate, versions, findings, events] = await Promise.all([
    query("SELECT * FROM agent_candidate_records WHERE id = $1", [candidateId]),
    query("SELECT * FROM agent_candidate_versions WHERE candidate_id = $1 ORDER BY version", [candidateId]),
    query("SELECT * FROM agent_candidate_findings WHERE candidate_id = $1 ORDER BY sequence", [candidateId]),
    query("SELECT * FROM agent_candidate_events WHERE candidate_id = $1 ORDER BY sequence", [candidateId])
  ]);
  if (!candidate.rowCount) throw new Error("Candidate not found");
  return { candidate: candidate.rows[0], versions: versions.rows, findings: findings.rows, events: events.rows };
}

function mapCandidate(rows) {
  const versions = rows.versions.map(mapVersion);
  const closedFindingIds = new Set(rows.events.filter((event) => event.event_type === "finding-closed").map((event) => event.finding_id).filter(Boolean));
  const findings = rows.findings.map((finding) => ({ ...mapFinding(finding), status: closedFindingIds.has(finding.id) ? "closed" : finding.status }));
  return {
    id: rows.candidate.id,
    sequence: Number(rows.candidate.sequence),
    runId: rows.candidate.run_id,
    projectId: rows.candidate.project_id,
    artifactType: rows.candidate.artifact_type,
    scope: rows.candidate.scope,
    currentVersion: versions.at(-1) || null,
    versions,
    findings,
    openFindings: findings.filter((finding) => finding.status === "open"),
    events: rows.events.map(mapEvent),
    createdBy: rows.candidate.created_by,
    idempotencyKey: rows.candidate.idempotency_key,
    createdAt: iso(rows.candidate.created_at)
  };
}

export async function getAgentCandidate(candidateId) {
  return mapCandidate(await getCandidateRows(candidateId));
}

export async function listRunAgentCandidates(runId) {
  const candidates = await query("SELECT * FROM agent_candidate_records WHERE run_id = $1 ORDER BY sequence", [runId]);
  return Promise.all(candidates.rows.map(async (row) => mapCandidate(await getCandidateRows(row.id))));
}

export async function createAgentCandidateWithClient(client, { runId, projectId, artifactType, scope = "run", stepId, content, sourceSpanIds = [], createdByAgentId, idempotencyKey }) {
  const dlp = scanForSensitiveData(content);
  if (!dlp.safe) {
    const error = new Error("Candidate content contains secret-like data");
    error.code = "CANDIDATE_SECRET_LIKE_CONTENT";
    throw error;
  }
  const existing = await client.query("SELECT id FROM agent_candidate_records WHERE idempotency_key = $1", [idempotencyKey]);
  if (existing.rowCount) {
    const version = await client.query(
      "SELECT id FROM agent_candidate_versions WHERE candidate_id = $1 ORDER BY version DESC LIMIT 1",
      [existing.rows[0].id]
    );
    return { candidateId: existing.rows[0].id, candidateVersionId: version.rows[0]?.id || null, created: false };
  }
  const candidateId = `CAND-${crypto.randomUUID()}`;
  const version = buildCandidateVersion({ candidateId, version: 1, artifactType, content, runId, stepId, sourceSpanIds, createdByAgentId });
  await client.query(
    `INSERT INTO agent_candidate_records (id, run_id, project_id, artifact_type, scope, created_by, idempotency_key)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [candidateId, runId, projectId, artifactType, scope, createdByAgentId, idempotencyKey]
  );
  await client.query(
    `INSERT INTO agent_candidate_versions (
      id, candidate_id, run_id, step_id, version, parent_version_id,
      artifact_id, artifact_type, content, content_hash, source_span_ids,
      changed_fields, verifier_finding_ids, revision_type, change_reason,
      created_by_agent_id, idempotency_key
    ) VALUES ($1, $2, $3, $4, 1, NULL, NULL, $5, $6::jsonb, $7, $8::jsonb,
      $9::jsonb, $10::jsonb, 'initial', $11, $12, $13)`,
    [version.candidateVersionId, candidateId, runId, stepId, artifactType, JSON.stringify(content), version.contentHash,
      JSON.stringify(version.sourceSpanIds), JSON.stringify([]), JSON.stringify([]), version.changeReason, createdByAgentId, `${idempotencyKey}:version-1`]
  );
  await client.query(
    `INSERT INTO agent_candidate_events (id, candidate_id, candidate_version_id, event_type, payload, created_by, idempotency_key)
     VALUES ($1, $2, $3, 'created', $4::jsonb, $5, $6)`,
    [makeId("CANE"), candidateId, version.candidateVersionId, JSON.stringify({ artifactType, sourceSpanCount: sourceSpanIds.length }), createdByAgentId, `${idempotencyKey}:created`]
  );
  return { candidateId, candidateVersionId: version.candidateVersionId, created: true };
}

export async function createAgentCandidate(input) {
  let stored;
  await withTransaction(async (client) => {
    stored = await createAgentCandidateWithClient(client, input);
  });
  return { candidate: await getAgentCandidate(stored.candidateId), created: stored.created };
}

export async function createAgentCandidateRevisionWithClient(client, { candidateId, stepId, content, sourceSpanIds = [], changedFields = [], allowedFields = [], verifierFindingIds = [], revisionType, changeReason, createdByAgentId, idempotencyKey }) {
  const existing = await client.query("SELECT * FROM agent_candidate_versions WHERE idempotency_key = $1", [idempotencyKey]);
  if (existing.rowCount) return { candidateId, version: mapVersion(existing.rows[0]), created: false };
  const currentResult = await client.query("SELECT * FROM agent_candidate_versions WHERE candidate_id = $1 ORDER BY version DESC LIMIT 1 FOR UPDATE", [candidateId]);
  const current = currentResult.rows[0];
  if (!current) throw new Error("Candidate has no current version");
  const nextVersion = buildCandidateVersion({ candidateId, version: Number(current.version) + 1, parentVersionId: current.id, artifactType: current.artifact_type, content, runId: current.run_id, stepId, sourceSpanIds, createdByAgentId, changedFields, changeReason });
  nextVersion.verifierFindingIds = [...new Set(verifierFindingIds)].sort();
  validateCandidateRevision({ previousVersion: mapVersion(current), nextVersion, allowedFields, verifierFindingIds });
  const dlp = scanForSensitiveData(content);
  if (!dlp.safe) {
    const error = new Error("Candidate revision contains secret-like data");
    error.code = "CANDIDATE_SECRET_LIKE_CONTENT";
    throw error;
  }
  const result = await client.query(
    `INSERT INTO agent_candidate_versions (
      id, candidate_id, run_id, step_id, version, parent_version_id,
      artifact_id, artifact_type, content, content_hash, source_span_ids,
      changed_fields, verifier_finding_ids, revision_type, change_reason,
      created_by_agent_id, idempotency_key
    ) VALUES ($1, $2, $3, $4, $5, $6, NULL, $7, $8::jsonb, $9, $10::jsonb,
      $11::jsonb, $12::jsonb, $13, $14, $15, $16)
    RETURNING *`,
    [nextVersion.candidateVersionId, candidateId, current.run_id, stepId, nextVersion.version, current.id, current.artifact_type,
      JSON.stringify(content), nextVersion.contentHash, JSON.stringify(nextVersion.sourceSpanIds), JSON.stringify(nextVersion.changedFields),
      JSON.stringify(nextVersion.verifierFindingIds), revisionType || "minor-fix", nextVersion.changeReason, createdByAgentId, idempotencyKey]
  );
  await client.query(
    `INSERT INTO agent_candidate_events (id, candidate_id, candidate_version_id, event_type, payload, created_by, idempotency_key)
     VALUES ($1, $2, $3, 'version-created', $4::jsonb, $5, $6)`,
    [makeId("CANE"), candidateId, nextVersion.candidateVersionId, JSON.stringify({ revisionType: revisionType || "minor-fix", changedFields: nextVersion.changedFields, verifierFindingIds: nextVersion.verifierFindingIds }), createdByAgentId, `${idempotencyKey}:event`]
  );
  return { candidateId, version: mapVersion(result.rows[0]), created: true };
}

export async function createAgentCandidateRevision(input) {
  let stored;
  await withTransaction(async (client) => {
    stored = await createAgentCandidateRevisionWithClient(client, input);
  });
  return { candidate: await getAgentCandidate(input.candidateId), version: stored.version, created: stored.created };
}

export async function recordAgentCandidateFinding({ candidateId, candidateVersionId, classification, route, findings, findingHash, reason, createdBy = "verifier-auditor", idempotencyKey }) {
  const existing = await query("SELECT * FROM agent_candidate_findings WHERE idempotency_key = $1", [idempotencyKey]);
  if (existing.rowCount) return { candidate: await getAgentCandidate(candidateId), finding: mapFinding(existing.rows[0]), created: false };
  const result = await query(
    `INSERT INTO agent_candidate_findings (id, candidate_id, candidate_version_id, classification, route, status, findings, finding_hash, reason, created_by, idempotency_key)
     VALUES ($1, $2, $3, $4, $5, 'open', $6::jsonb, $7, $8, $9, $10)
     RETURNING *`,
    [makeId("CANF"), candidateId, candidateVersionId, classification, route, JSON.stringify(findings), findingHash, reason, createdBy, idempotencyKey]
  );
  await query(
    `INSERT INTO agent_candidate_events (id, candidate_id, candidate_version_id, finding_id, event_type, payload, created_by, idempotency_key)
     VALUES ($1, $2, $3, $4, 'verified', $5::jsonb, $6, $7)`,
    [makeId("CANE"), candidateId, candidateVersionId, result.rows[0].id, JSON.stringify({ classification, route, findingHash }), createdBy, `${idempotencyKey}:event`]
  );
  return { candidate: await getAgentCandidate(candidateId), finding: mapFinding(result.rows[0]), created: true };
}

export async function closeAgentCandidateFinding({ findingId, candidateVersionId, reason, createdBy = "researcher", idempotencyKey }) {
  const findingResult = await query("SELECT * FROM agent_candidate_findings WHERE id = $1", [findingId]);
  if (!findingResult.rowCount) throw new Error("Candidate Finding not found");
  const finding = findingResult.rows[0];
  if (finding.candidate_version_id !== candidateVersionId) throw new Error("Candidate Finding must close against the exact Candidate Version");
  const existing = await query("SELECT * FROM agent_candidate_events WHERE idempotency_key = $1", [idempotencyKey]);
  if (existing.rowCount) return { candidate: await getAgentCandidate(finding.candidate_id), event: mapEvent(existing.rows[0]), created: false };
  const result = await query(
    `INSERT INTO agent_candidate_events (id, candidate_id, candidate_version_id, finding_id, event_type, payload, created_by, idempotency_key)
     VALUES ($1, $2, $3, $4, 'finding-closed', $5::jsonb, $6, $7)
     RETURNING *`,
    [makeId("CANE"), finding.candidate_id, candidateVersionId, findingId, JSON.stringify({ reason }), createdBy, idempotencyKey]
  );
  return { candidate: await getAgentCandidate(finding.candidate_id), event: mapEvent(result.rows[0]), created: true };
}
