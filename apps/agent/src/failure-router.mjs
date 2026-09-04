import crypto from "node:crypto";
import { scanForSensitiveData } from "./tool-proxy.mjs";

export const FAILURE_ATTRIBUTION_VERSION = "failure-attribution-v2";
export const FAILURE_EVIDENCE_VERSION = "failure-evidence-v1";

export const FAILURE_TYPES = Object.freeze([
  "F_CONTEXT", "F_TOOL", "F_RETRIEVAL", "F_MEMORY", "F_PERMISSION",
  "F_AUTH", "F_ENVIRONMENT", "F_FEEDBACK", "F_VERIFICATION",
  "F_RECOVERY", "F_ENTROPY", "F_MODEL", "F_UNKNOWN"
]);

export const RECOVERY_ROUTES = Object.freeze([
  "reduce-context", "revise-query", "retry-provider", "escalate", "stop-unsafe", "fail"
]);

function hash(value) {
  return `sha256:${crypto.createHash("sha256").update(JSON.stringify(value)).digest("hex")}`;
}

function unique(values, max = 200) {
  return [...new Set((values || []).filter((value) => typeof value === "string" && value.trim()).map((value) => value.trim()))].sort().slice(0, max);
}

function startsWithAny(value, prefixes) {
  return prefixes.some((prefix) => value.startsWith(prefix));
}

function baseRoute(code, details) {
  if (code === "MODEL_CONTEXT_BUDGET_EXCEEDED") {
    return { failureType: "F_CONTEXT", route: "reduce-context", recoverable: true, confidence: 1, diagnostic: "Reduce the bounded Source Span excerpt and output budget before another model request" };
  }
  if (code === "MODEL_TOKEN_BUDGET_EXCEEDED") {
    return { failureType: "F_CONTEXT", route: "reduce-context", recoverable: true, confidence: 1, diagnostic: "Reduce the bounded source context and output budget before another model request; do not expand the Run budget" };
  }
  if (["MODEL_SOURCE_SPANS_REQUIRED", "SOURCE_SPAN_MISSING", "LITERATURE_SOURCE_MISSING"].includes(code)) {
    return { failureType: "F_RETRIEVAL", route: "revise-query", recoverable: true, confidence: 0.95, diagnostic: "Revise the query or acquire an additional approved Source Span" };
  }
  if (startsWithAny(code, ["CONTEXT_", "COMPRESSION_", "RESEARCH_STATE_", "CONVERSATION_COMPACTION_"])) {
    return { failureType: "F_CONTEXT", route: "reduce-context", recoverable: true, confidence: 0.95, diagnostic: "Inspect the Context/State preservation evidence and rebuild a bounded Context under the same verification criteria" };
  }
  if (startsWithAny(code, ["MEMORY_", "PLAYBOOK_", "PROGRAM_EXPERIENCE_", "CONTEXT_DELTA_"])) {
    return { failureType: "F_MEMORY", route: "escalate", recoverable: false, confidence: 0.9, diagnostic: "Inspect Memory lifecycle, scope, conflict, provenance and promotion evidence before changing Context" };
  }
  if (startsWithAny(code, ["FEEDBACK_", "OBSERVATION_", "EXPERIMENT_RESULT_", "RESULT_ENTRY_", "PROPOSAL_EXPERIMENT_"])) {
    return { failureType: "F_FEEDBACK", route: "escalate", recoverable: false, confidence: 0.9, diagnostic: "Request a complete researcher-confirmed Observation without inferring missing experimental facts" };
  }
  if (startsWithAny(code, ["RECOVERY_", "CHECKPOINT_", "ROLLBACK_", "DLQ_", "DEAD_LETTER_", "FALLBACK_"])) {
    return { failureType: "F_RECOVERY", route: "escalate", recoverable: false, confidence: 0.95, diagnostic: "Inspect immutable recovery lineage and require a fresh strategy or authority boundary" };
  }
  if (startsWithAny(code, ["ENTROPY_", "INTERVENTION_", "RESOURCE_RESIDUE_", "ORPHAN_", "STALE_RESOURCE_"])) {
    return { failureType: "F_ENTROPY", route: "escalate", recoverable: false, confidence: 0.95, diagnostic: "Audit and settle residual resources before completion or retry" };
  }
  if (startsWithAny(code, ["RETRIEVAL_", "GRAPH_", "EMBEDDING_", "LITERATURE_"])) {
    return { failureType: "F_RETRIEVAL", route: "revise-query", recoverable: true, confidence: 0.85, diagnostic: "Compare deterministic retrieval channels and collect source-grounded coverage evidence" };
  }
  if (startsWithAny(code, ["REQUIREMENT_", "CITATION_", "REACTION_STRUCTURE_", "CHEMISTRY_SCHEMA_", "SCIENTIFIC_SCHEMA_"])) {
    return { failureType: "F_VERIFICATION", route: "escalate", recoverable: false, confidence: 0.95, diagnostic: "Inspect the deterministic scientific/requirement verifier and preserve unknown fields" };
  }
  if (code === "VERIFICATION_FAILED") {
    if (details?.classification === "unsafe-invalid") {
      return { failureType: "F_VERIFICATION", route: "stop-unsafe", recoverable: false, confidence: 1, diagnostic: "Stop execution and require security or researcher review" };
    }
    return { failureType: "F_VERIFICATION", route: "revise-query", recoverable: true, confidence: 0.9, diagnostic: "Use Verifier findings to acquire different evidence; do not weaken verification criteria" };
  }
  if (code === "MODEL_PROVIDER_CIRCUIT_OPEN") {
    return { failureType: "F_ENVIRONMENT", route: "retry-provider", recoverable: true, confidence: 1, diagnostic: "Wait until the Provider Circuit retry time; do not bypass the Circuit or switch credentials" };
  }
  if (["MODEL_PROVIDER_REQUEST_FAILED", "MODEL_PROVIDER_REJECTED"].includes(code)) {
    const transient = code === "MODEL_PROVIDER_REQUEST_FAILED" || [408, 409, 425, 429, 500, 502, 503, 504].includes(Number(details?.status));
    return transient
      ? { failureType: "F_ENVIRONMENT", route: "retry-provider", recoverable: true, confidence: 0.85, diagnostic: "Retry after bounded backoff while preserving the same idempotency and output contract" }
      : { failureType: "F_ENVIRONMENT", route: "escalate", recoverable: false, confidence: 0.9, diagnostic: "Inspect provider compatibility or configuration before a new request" };
  }
  if (startsWithAny(code, ["TOOL_", "IDEMPOTENCY_"])) {
    return { failureType: "F_TOOL", route: "escalate", recoverable: false, confidence: 0.9, diagnostic: "Inspect Tool schema, health, idempotency and binding evidence" };
  }
  if (startsWithAny(code, ["DLP_", "EGRESS_", "PATH_", "SYMLINK_", "ROLE_", "SCOPE_", "SIDE_EFFECT_", "CAPABILITY_TOKEN_", "CAPABILITY_AUTHORIZATION_", "SKILL_AUTHORIZATION_"]) || code.includes("SECRET")) {
    return { failureType: "F_PERMISSION", route: "stop-unsafe", recoverable: false, confidence: 1, diagnostic: "Stop and require security review; do not retry with relaxed permissions" };
  }
  if (startsWithAny(code, ["CREDENTIAL_", "MODEL_CREDENTIAL_"]) || code === "MODEL_PROVIDER_INCOMPLETE") {
    return { failureType: "F_AUTH", route: "escalate", recoverable: false, confidence: 0.95, diagnostic: "Restore the credential reference or provider configuration outside Agent context" };
  }
  if (startsWithAny(code, ["OS_ISOLATION_", "SANDBOX_", "PROCESS_", "PYTHON_", "WORKER_", "DEPENDENCY_", "DATABASE_", "FILESYSTEM_"])) {
    return { failureType: "F_ENVIRONMENT", route: "escalate", recoverable: false, confidence: 0.95, diagnostic: "Restore the evaluated Sandbox or environment before execution" };
  }
  if (startsWithAny(code, ["MODEL_OUTPUT_", "MODEL_"])) {
    const adequate = details?.harnessAdequate === true && details.contextAvailable === true
      && details.toolsAvailable === true && details.permissionsValid === true
      && details.sandboxReady === true && details.providerReady === true;
    return adequate
      ? { failureType: "F_MODEL", route: "fail", recoverable: false, confidence: 0.9, diagnostic: "Inspect the model decision under the proven-sufficient Harness and Environment manifest" }
      : { failureType: "F_UNKNOWN", route: "escalate", recoverable: false, confidence: 0.45, diagnostic: "Prove Context, Tool, Permission, Sandbox and Provider adequacy before attributing failure to the model" };
  }
  return { failureType: "F_UNKNOWN", route: "escalate", recoverable: false, confidence: 0.4, diagnostic: "Collect additional read-only evidence before choosing recovery" };
}

export function routeFailure({ error, expected, strategy = {}, evidence = {}, previousAttributions = [], recoveryAttemptCount = 0, maxRecoveryAttempts = 2 }) {
  const code = String(error?.code || "EXECUTION_FAILED");
  const message = String(error?.message || "Execution failed");
  const details = error?.details && typeof error.details === "object" ? error.details : {};
  const sensitive = scanForSensitiveData({ message, details });
  const safeObserved = sensitive.safe ? message : "Sensitive failure detail redacted; inspect authorized evidence by hash";
  const failureFingerprint = hash({ code, messageHash: hash(message), detailHash: hash(details), classification: details.classification || null });
  const strategyFingerprint = hash(strategy);
  const identicalPrevious = previousAttributions.find((item) => item.failureFingerprint === failureFingerprint
    && item.strategyFingerprint === strategyFingerprint);
  const routed = sensitive.safe
    ? baseRoute(code, details)
    : { failureType: "F_PERMISSION", route: "stop-unsafe", recoverable: false, confidence: 1, diagnostic: "Stop and inspect the redacted failure through authorized evidence hashes" };
  const exhausted = recoveryAttemptCount >= maxRecoveryAttempts;
  const noProgress = Boolean(identicalPrevious);
  const route = noProgress || (routed.recoverable && exhausted) ? "escalate" : routed.route;
  const recoverable = routed.recoverable && !noProgress && !exhausted;
  const evidenceContract = {
    evidenceVersion: FAILURE_EVIDENCE_VERSION,
    eventIds: unique(evidence.eventIds || evidence.evidenceEventIds),
    artifactIds: unique(evidence.artifactIds),
    sourceSpanIds: unique(evidence.sourceSpanIds),
    contextManifestIds: unique(evidence.contextManifestIds),
    toolInvocationIds: unique(evidence.toolInvocationIds),
    workerInvocationIds: unique(evidence.workerInvocationIds),
    modelCallIds: unique(evidence.modelCallIds),
    verificationReportIds: unique(evidence.verificationReportIds),
    memoryIds: unique(evidence.memoryIds),
    checkpointIds: unique(evidence.checkpointIds),
    resourceIds: unique(evidence.resourceIds),
    errorDetailHash: hash({ code, message, details }),
    redactedPathHashes: sensitive.findings.map((finding) => hash(finding.path)).sort(),
    rawErrorIncluded: false
  };
  const environmentAdequacy = {
    contextAvailable: details.contextAvailable === true,
    toolsAvailable: details.toolsAvailable === true,
    permissionsValid: details.permissionsValid === true,
    sandboxReady: details.sandboxReady === true,
    providerReady: details.providerReady === true,
    harnessAdequate: details.harnessAdequate === true
  };
  const recoveryPreconditions = {
    "reduce-context": ["new-context-profile", "same-verification-criteria", "fresh-authority"],
    "revise-query": ["changed-query", "same-source-policy", "same-verification-criteria"],
    "retry-provider": ["bounded-backoff", "same-idempotency-contract", "provider-circuit-permit"],
    escalate: ["additional-read-only-evidence"],
    "stop-unsafe": ["security-review"],
    fail: ["terminal-evidence-recorded"]
  }[route] || [];
  return {
    attributionVersion: FAILURE_ATTRIBUTION_VERSION,
    failureType: noProgress ? "F_RECOVERY" : routed.failureType,
    observed: safeObserved,
    expected: String(expected || "The bounded Step completes or returns an explicit verified limitation"),
    evidenceEventIds: evidenceContract.eventIds,
    evidence: evidenceContract,
    evidenceHash: hash(evidenceContract),
    alternativeExplanations: sensitive.safe ? unique(details.alternativeExplanations || [], 20) : [],
    confidence: noProgress ? 1 : routed.confidence,
    nextDiagnosticAction: noProgress
      ? "Stop identical retry and escalate because neither input nor strategy changed"
      : exhausted
        ? "Escalate because the Workflow recovery budget is exhausted"
        : routed.diagnostic,
    recommendedRoute: route,
    recoverable,
    reasonCodes: [code, ...(noProgress ? ["NO_PROGRESS_IDENTICAL_RETRY"] : []), ...(exhausted ? ["RECOVERY_BUDGET_EXHAUSTED"] : [])],
    failureFingerprint,
    strategyFingerprint,
    strategy,
    noProgress,
    recoveryAttemptCount,
    maxRecoveryAttempts,
    diagnosticSideEffectLevel: "read-only",
    recoveryPreconditions,
    environmentAdequacy,
    terminalStatus: route === "stop-unsafe" ? "unsafe-invalid" : recoverable ? "blocked" : "failed"
  };
}
