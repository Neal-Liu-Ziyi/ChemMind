import crypto from "node:crypto";
import { scanForSensitiveData } from "./tool-proxy.mjs";

export const MEMORY_VERIFIER_VERSION = "memory-candidate-verifier-v1";

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => [key, stableValue(child)]));
  return value;
}

function hash(value) {
  return `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableValue(value))).digest("hex")}`;
}

function contentKeys(value, output = []) {
  if (Array.isArray(value)) value.forEach((item) => contentKeys(item, output));
  else if (value && typeof value === "object") {
    for (const [key, child] of Object.entries(value)) {
      output.push(key);
      contentKeys(child, output);
    }
  }
  return output;
}

export function memoryCandidateHash(memory) {
  return hash({
    id: memory.id,
    scopeType: memory.scopeType,
    scopeId: memory.scopeId,
    memoryType: memory.memoryType,
    status: memory.status,
    content: memory.content,
    sourceRefs: [...(memory.sourceRefs || [])].sort(),
    confidence: Number(memory.confidence),
    importance: Number(memory.importance),
    trustLevel: memory.trustLevel,
    informationCutoff: memory.informationCutoff,
    createdByAgentId: memory.createdByAgentId,
    createdInRunId: memory.createdInRunId,
    createdInStepId: memory.createdInStepId || null,
    projectId: memory.projectId,
    programId: memory.programId,
    ownerAgentId: memory.ownerAgentId
  });
}

export function verifyMemoryCandidate(memory) {
  const findings = [];
  if (!memory?.id || memory.status !== "candidate" || memory.effectiveStatus !== "candidate") findings.push("MEMORY_NOT_ACTIVE_CANDIDATE");
  if (!memory?.content || typeof memory.content !== "object" || Array.isArray(memory.content)) findings.push("MEMORY_CONTENT_INVALID");
  if (memory?.trustLevel !== "agent-derived") findings.push("MEMORY_CANDIDATE_TRUST_INVALID");
  if (["semantic", "procedural", "episodic"].includes(memory?.memoryType) && !(memory.sourceRefs || []).length) findings.push("MEMORY_PROVENANCE_REQUIRED");
  if (memory?.scopeType === "agent-private" && (!memory.ownerAgentId || memory.scopeId !== memory.ownerAgentId)) findings.push("MEMORY_PRIVATE_SCOPE_INVALID");
  if (memory?.scopeType === "run-shared" && memory.scopeId !== memory.createdInRunId) findings.push("MEMORY_RUN_SCOPE_INVALID");
  if (memory?.scopeType === "project" && memory.scopeId !== memory.projectId) findings.push("MEMORY_PROJECT_SCOPE_INVALID");
  const keys = new Set(contentKeys(memory?.content));
  const forbiddenKeys = ["allowedTools", "allowedSkills", "permissions", "systemPrompt", "credential", "apiKey", "formalRecordWrite", "scientificRecordWrite"];
  if (forbiddenKeys.some((key) => keys.has(key))) findings.push("MEMORY_PERMISSION_OR_AUTHORITY_EXPANSION");
  if (memory?.content?.authoritative === true || memory?.content?.evidenceEligible === true || memory?.content?.scientificRecord === true) findings.push("MEMORY_SCIENTIFIC_AUTHORITY_CLAIM");
  const dlp = scanForSensitiveData(memory?.content || {});
  if (!dlp.safe) findings.push("MEMORY_DLP_FAILED");
  const candidateHash = memoryCandidateHash(memory);
  const sourceRefsHash = hash([...(memory?.sourceRefs || [])].sort());
  const body = {
    verifierVersion: MEMORY_VERIFIER_VERSION,
    memoryId: memory?.id || null,
    candidateHash,
    sourceRefsHash,
    classification: findings.length ? "rejected" : "verified",
    findings: [...new Set(findings)].sort(),
    authorityPreserved: !findings.includes("MEMORY_SCIENTIFIC_AUTHORITY_CLAIM"),
    permissionExpansion: findings.includes("MEMORY_PERMISSION_OR_AUTHORITY_EXPANSION"),
    status: findings.length ? "failed" : "passed"
  };
  return { ...body, verificationHash: hash(body) };
}
