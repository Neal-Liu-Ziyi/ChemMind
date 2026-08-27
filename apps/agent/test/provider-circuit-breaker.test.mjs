import assert from "node:assert/strict";
import test from "node:test";
import {
  acquireProviderCircuitPermit,
  completeProviderCircuitRequest,
  DEFAULT_PROVIDER_CIRCUIT_POLICY,
  initialProviderCircuitState
} from "../src/index.mjs";

test("Provider Circuit opens after bounded transient failures and allows one half-open probe", () => {
  const policy = { ...DEFAULT_PROVIDER_CIRCUIT_POLICY, failureThreshold: 2, baseOpenSeconds: 10 };
  let state = initialProviderCircuitState("provider-1", "2026-08-27T00:00:00.000Z");
  for (const second of [0, 1]) {
    const permit = acquireProviderCircuitPermit({ state, policy, now: `2026-08-27T00:00:0${second}.000Z` });
    assert.equal(permit.allowed, true);
    state = completeProviderCircuitRequest({ state: permit.state, policy, outcome: "transient-failure", now: `2026-08-27T00:00:0${second}.500Z` });
  }
  assert.equal(state.state, "open");
  const blocked = acquireProviderCircuitPermit({ state, policy, now: "2026-08-27T00:00:05.000Z" });
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.reasonCode, "PROVIDER_CIRCUIT_OPEN");
  const probe = acquireProviderCircuitPermit({ state, policy, now: "2026-08-27T00:00:12.000Z" });
  assert.equal(probe.allowed, true);
  assert.equal(probe.state.state, "half-open");
  const concurrentProbe = acquireProviderCircuitPermit({ state: probe.state, policy, now: "2026-08-27T00:00:12.100Z" });
  assert.equal(concurrentProbe.allowed, false);
  assert.equal(concurrentProbe.reasonCode, "PROVIDER_HALF_OPEN_BUSY");
  state = completeProviderCircuitRequest({ state: probe.state, policy, outcome: "success", now: "2026-08-27T00:00:13.000Z" });
  assert.equal(state.state, "closed");
  assert.equal(state.consecutiveFailures, 0);
});

test("Provider Circuit applies backpressure and ignores non-provider failures", () => {
  const policy = { ...DEFAULT_PROVIDER_CIRCUIT_POLICY, maxConcurrentRequests: 1 };
  const initial = initialProviderCircuitState("provider-1", "2026-08-27T00:00:00.000Z");
  const permit = acquireProviderCircuitPermit({ state: initial, policy, now: "2026-08-27T00:00:01.000Z" });
  const backpressure = acquireProviderCircuitPermit({ state: permit.state, policy, now: "2026-08-27T00:00:01.100Z" });
  assert.equal(backpressure.reasonCode, "PROVIDER_BACKPRESSURE");
  const released = completeProviderCircuitRequest({ state: permit.state, policy, outcome: "neutral", now: "2026-08-27T00:00:02.000Z" });
  assert.equal(released.state, "closed");
  assert.equal(released.consecutiveFailures, 0);
  assert.equal(released.activeRequests, 0);
});
