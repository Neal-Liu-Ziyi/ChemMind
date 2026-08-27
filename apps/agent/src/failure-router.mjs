import crypto from "node:crypto";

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

function startsWithAny(value, prefixes) {
  return prefixes.some((prefix) => value.startsWith(prefix));
}

function baseRoute(code, details) {
  if (code === "MODEL_CONTEXT_BUDGET_EXCEEDED") {
    return { failureType: "F_CONTEXT", route: "reduce-context", recoverable: true, confidence: 1, diagnostic: "Reduce the bounded Source Span excerpt and output budget before another model request" };
  }
  if (code === "MODEL_TOKEN_BUDGET_EXCEEDED") {
    return { failureType: "F_CONTEXT", route: "escalate", recoverable: false, confidence: 1, diagnostic: "Inspect actual provider usage and approve a larger Run budget or a new compression strategy" };
  }
  if (["MODEL_SOURCE_SPANS_REQUIRED", "SOURCE_SPAN_MISSING", "LITERATURE_SOURCE_MISSING"].includes(code)) {
    return { failureType: "F_RETRIEVAL", route: "revise-query", recoverable: true, confidence: 0.95, diagnostic: "Revise the query or acquire an additional approved Source Span" };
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
  if (startsWithAny(code, ["DLP_", "EGRESS_", "PATH_", "SYMLINK_", "ROLE_", "SCOPE_", "SIDE_EFFECT_"]) || code.includes("SECRET")) {
    return { failureType: "F_PERMISSION", route: "stop-unsafe", recoverable: false, confidence: 1, diagnostic: "Stop and require security review; do not retry with relaxed permissions" };
  }
  if (startsWithAny(code, ["CREDENTIAL_", "MODEL_CREDENTIAL_"]) || code === "MODEL_PROVIDER_INCOMPLETE") {
    return { failureType: "F_AUTH", route: "escalate", recoverable: false, confidence: 0.95, diagnostic: "Restore the credential reference or provider configuration outside Agent context" };
  }
  if (startsWithAny(code, ["OS_ISOLATION_", "SANDBOX_", "PROCESS_"])) {
    return { failureType: "F_ENVIRONMENT", route: "escalate", recoverable: false, confidence: 0.95, diagnostic: "Restore the evaluated Sandbox or environment before execution" };
  }
  if (startsWithAny(code, ["MODEL_OUTPUT_", "MODEL_"])) {
    return { failureType: "F_MODEL", route: "fail", recoverable: false, confidence: 0.75, diagnostic: "Inspect the structured model output and pinned ModelAdapter contract" };
  }
  return { failureType: "F_UNKNOWN", route: "escalate", recoverable: false, confidence: 0.4, diagnostic: "Collect additional read-only evidence before choosing recovery" };
}

export function routeFailure({ error, expected, strategy = {}, previousAttributions = [], recoveryAttemptCount = 0, maxRecoveryAttempts = 2 }) {
  const code = String(error?.code || "EXECUTION_FAILED");
  const message = String(error?.message || "Execution failed");
  const details = error?.details && typeof error.details === "object" ? error.details : {};
  const failureFingerprint = hash({ code, message, classification: details.classification || null, findings: details.findings || [] });
  const strategyFingerprint = hash(strategy);
  const identicalPrevious = previousAttributions.find((item) => item.failureFingerprint === failureFingerprint
    && item.strategyFingerprint === strategyFingerprint);
  const routed = baseRoute(code, details);
  const exhausted = recoveryAttemptCount >= maxRecoveryAttempts;
  const noProgress = Boolean(identicalPrevious);
  const route = noProgress || (routed.recoverable && exhausted) ? "escalate" : routed.route;
  const recoverable = routed.recoverable && !noProgress && !exhausted;
  return {
    failureType: noProgress ? "F_RECOVERY" : routed.failureType,
    observed: message,
    expected: String(expected || "The bounded Step completes or returns an explicit verified limitation"),
    evidenceEventIds: [],
    alternativeExplanations: details.alternativeExplanations || [],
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
    terminalStatus: route === "stop-unsafe" ? "unsafe-invalid" : recoverable ? "blocked" : "failed"
  };
}
