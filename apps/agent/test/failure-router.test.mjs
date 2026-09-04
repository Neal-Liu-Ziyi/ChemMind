import assert from "node:assert/strict";
import test from "node:test";
import { routeFailure } from "../src/index.mjs";

test("Failure Router attributes before proposing bounded recovery", () => {
  const routed = routeFailure({
    error: { code: "MODEL_CONTEXT_BUDGET_EXCEEDED", message: "Context too large", details: {} },
    expected: "Model request stays within 6000 tokens",
    strategy: { query: "palladium ligand", sourceTextCharacters: 900 },
    previousAttributions: [],
    recoveryAttemptCount: 0,
    maxRecoveryAttempts: 2
  });
  assert.equal(routed.failureType, "F_CONTEXT");
  assert.equal(routed.recommendedRoute, "reduce-context");
  assert.equal(routed.recoverable, true);
  assert.equal(routed.terminalStatus, "blocked");
  assert.match(routed.failureFingerprint, /^sha256:/);
  assert.equal(routed.attributionVersion, "failure-attribution-v2");
  assert.equal(routed.diagnosticSideEffectLevel, "read-only");
  assert.match(routed.evidenceHash, /^sha256:/);
});

test("Failure Router covers Memory, Feedback, Recovery, Entropy, Worker and scientific verification", () => {
  const cases = [
    ["MEMORY_SCOPE_MISMATCH", "F_MEMORY"],
    ["EXPERIMENT_RESULT_INCOMPLETE", "F_FEEDBACK"],
    ["CHECKPOINT_RESUME_INVALID", "F_RECOVERY"],
    ["ENTROPY_HIGH_RISK", "F_ENTROPY"],
    ["WORKER_RESULT_SCHEMA_INVALID", "F_ENVIRONMENT"],
    ["REACTION_STRUCTURE_INVALID", "F_VERIFICATION"]
  ];
  for (const [code, failureType] of cases) {
    assert.equal(routeFailure({ error: { code, message: code, details: {} }, strategy: {} }).failureType, failureType);
  }
});

test("Failure Router attributes F_MODEL only after Harness adequacy is proven", () => {
  assert.equal(routeFailure({ error: { code: "MODEL_OUTPUT_DECISION_FAILED", message: "bad answer", details: {} }, strategy: {} }).failureType, "F_UNKNOWN");
  assert.equal(routeFailure({ error: { code: "MODEL_OUTPUT_DECISION_FAILED", message: "bad answer", details: { harnessAdequate: true, contextAvailable: true, toolsAvailable: true, permissionsValid: true, sandboxReady: true, providerReady: true } }, strategy: {} }).failureType, "F_MODEL");
});

test("Failure Router redacts secret-like errors and preserves only evidence hashes", () => {
  const routed = routeFailure({ error: { code: "TOOL_FAILED", message: "Bearer abcdefghijklmnop", details: { apiKey: "secret-value" } }, evidence: { contextManifestIds: ["CTX-1"], toolInvocationIds: ["TIV-1"] }, strategy: {} });
  assert.match(routed.observed, /redacted/);
  assert.deepEqual(routed.evidence.contextManifestIds, ["CTX-1"]);
  assert.equal(routed.evidence.rawErrorIncluded, false);
  assert.ok(routed.evidence.redactedPathHashes.length > 0);
});

test("Failure Router blocks identical retry and exhausted recovery budgets", () => {
  const first = routeFailure({
    error: { code: "MODEL_PROVIDER_REQUEST_FAILED", message: "timeout", details: {} },
    strategy: { query: "palladium ligand" },
    previousAttributions: [],
    recoveryAttemptCount: 0,
    maxRecoveryAttempts: 2
  });
  const repeated = routeFailure({
    error: { code: "MODEL_PROVIDER_REQUEST_FAILED", message: "timeout", details: {} },
    strategy: { query: "palladium ligand" },
    previousAttributions: [first],
    recoveryAttemptCount: 1,
    maxRecoveryAttempts: 2
  });
  assert.equal(first.recommendedRoute, "retry-provider");
  assert.equal(repeated.failureType, "F_RECOVERY");
  assert.equal(repeated.recommendedRoute, "escalate");
  assert.equal(repeated.noProgress, true);
  assert.equal(repeated.recoverable, false);
});

test("Failure Router stops unsafe output and recovers postflight budget failures through a smaller Context", () => {
  const unsafe = routeFailure({
    error: { code: "MODEL_OUTPUT_SECRET_BLOCKED", message: "secret", details: {} },
    strategy: {},
    previousAttributions: []
  });
  const budget = routeFailure({
    error: { code: "MODEL_TOKEN_BUDGET_EXCEEDED", message: "actual usage exceeded", details: {} },
    strategy: {},
    previousAttributions: []
  });
  assert.equal(unsafe.recommendedRoute, "stop-unsafe");
  assert.equal(unsafe.terminalStatus, "unsafe-invalid");
  assert.equal(budget.failureType, "F_CONTEXT");
  assert.equal(budget.recommendedRoute, "reduce-context");
  assert.equal(budget.recoverable, true);
  assert.equal(budget.terminalStatus, "blocked");
});

test("Failure Router retries only transient provider failures", () => {
  const throttled = routeFailure({
    error: { code: "MODEL_PROVIDER_REJECTED", message: "rate limited", details: { status: 429 } },
    strategy: { query: "palladium" },
    previousAttributions: [],
    recoveryAttemptCount: 0,
    maxRecoveryAttempts: 2
  });
  const incompatible = routeFailure({
    error: { code: "MODEL_PROVIDER_REJECTED", message: "bad request", details: { status: 400 } },
    strategy: { query: "palladium" },
    previousAttributions: [],
    recoveryAttemptCount: 0,
    maxRecoveryAttempts: 2
  });
  assert.equal(throttled.recommendedRoute, "retry-provider");
  assert.equal(throttled.recoverable, true);
  assert.equal(incompatible.recommendedRoute, "escalate");
  assert.equal(incompatible.recoverable, false);
});
