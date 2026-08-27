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

test("Failure Router never retries unsafe or postflight budget failures", () => {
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
  assert.equal(budget.recommendedRoute, "escalate");
  assert.equal(budget.recoverable, false);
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
