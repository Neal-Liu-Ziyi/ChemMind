import assert from "node:assert/strict";
import test from "node:test";
import { buildEnvironmentObservation, verifyEnvironmentObservation } from "../src/index.mjs";

const binding = { runId: "RUN-1", projectId: "PRJ-1", programId: "PRG-1", runStateVersion: 3 };

test("Environment Adapter returns bounded read-only evidence", () => {
  const observation = buildEnvironmentObservation({ ...binding, observations: { runtime: { platform: "darwin", architecture: "arm64", nodeMajor: 24 }, "process-isolation": { connected: true, type: "macos-sandbox-exec" }, "active-resources": { sandboxes: 0, capabilityTokens: 0 } } });
  assert.equal(observation.authority.processControl, false);
  assert.equal(verifyEnvironmentObservation(observation, binding).status, "passed");
  assert.match(observation.observationHash, /^sha256:/);
});

test("Environment Adapter rejects raw environment, paths and secrets", () => {
  assert.throws(() => buildEnvironmentObservation({ ...binding, observations: { runtime: { env: { API_KEY: "secret" } } } }), /unsupported or sensitive/);
  assert.throws(() => buildEnvironmentObservation({ ...binding, observations: { runtime: { filePath: "/Users/example/.env" } } }), /unsupported or sensitive/);
});

test("Environment Verifier rejects authority or binding drift", () => {
  const observation = buildEnvironmentObservation({ ...binding, observations: { runtime: { platform: "darwin" } } });
  observation.authority.processControl = true;
  const verification = verifyEnvironmentObservation(observation, { ...binding, runStateVersion: 4 });
  assert.equal(verification.status, "failed");
  assert.ok(verification.findings.some((item) => item.code === "ENVIRONMENT_OBSERVATION_AUTHORITY_INVALID"));
});
