import crypto from "node:crypto";
import { query } from "./database.mjs";

const makeId = (prefix) => `${prefix}-${crypto.randomUUID()}`;
const iso = (value) => value == null ? null : new Date(value).toISOString();

function mapVerification(row) {
  return {
    id: row.id,
    sequence: Number(row.sequence),
    runId: row.run_id,
    fusionAuditId: row.fusion_audit_id,
    verifierVersion: row.verifier_version,
    classification: row.classification,
    status: row.status,
    findings: row.findings,
    sourceCoverage: Number(row.source_coverage),
    expectedChannels: row.expected_channels,
    observedChannels: row.observed_channels,
    missingChannels: row.missing_channels,
    recommendedRoute: row.recommended_route,
    verificationHash: row.verification_hash,
    createdBy: row.created_by,
    idempotencyKey: row.idempotency_key,
    createdAt: iso(row.created_at)
  };
}

export async function listRunRetrievalFusionVerifications(runId) {
  const result = await query("SELECT * FROM agent_retrieval_fusion_verifications WHERE run_id = $1 ORDER BY sequence", [runId]);
  return result.rows.map(mapVerification);
}

export async function createRetrievalFusionVerification({ runId, fusionAuditId, verifierVersion, classification, status, findings, sourceCoverage, expectedChannels, observedChannels, missingChannels, recommendedRoute, verificationHash, createdBy = "verifier-auditor", idempotencyKey }) {
  const existing = await query("SELECT * FROM agent_retrieval_fusion_verifications WHERE idempotency_key = $1", [idempotencyKey]);
  if (existing.rowCount) {
    if (existing.rows[0].run_id !== runId || existing.rows[0].verification_hash !== verificationHash) throw new Error("Fusion Verification idempotency key was used with different input");
    return { verification: mapVerification(existing.rows[0]), created: false };
  }
  const result = await query(
    `INSERT INTO agent_retrieval_fusion_verifications (
      id, run_id, fusion_audit_id, verifier_version, classification, status,
      findings, source_coverage, expected_channels, observed_channels,
      missing_channels, recommended_route, verification_hash, created_by,
      idempotency_key
    ) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9::jsonb, $10::jsonb,
      $11::jsonb, $12, $13, $14, $15) RETURNING *`,
    [makeId("RFV"), runId, fusionAuditId, verifierVersion, classification, status, JSON.stringify(findings), sourceCoverage, JSON.stringify(expectedChannels), JSON.stringify(observedChannels), JSON.stringify(missingChannels), recommendedRoute, verificationHash, createdBy, idempotencyKey]
  );
  return { verification: mapVerification(result.rows[0]), created: true };
}
