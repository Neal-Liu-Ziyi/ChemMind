import assert from "node:assert/strict";
import test from "node:test";
import { observeAgentRunEnvironment } from "../src/services/environment-adapter-service.mjs";

const dependencies = {
  getRun: async () => ({ run: { id: "RUN-1", projectId: "PRJ-1", programId: "PRG-1", stateVersion: 3, status: "planned" } }),
  getGlobalSecurity: async () => ({ boundary: { processIsolationConnected: true, processIsolationAvailable: true, processIsolationType: "macos-sandbox-exec" } }),
  getRunSecurity: async () => ({ sandboxes: [], tokens: [], events: [] }),
  getPythonWorker: async () => ({ enabled: false, ready: false, workerVersion: "chemistry-worker-v1", isolationAvailable: true, isolationVerified: true, operations: ["reaction-input-audit"] }),
  getProviderHealth: async () => ({ states: [{ state: "closed", failureCount: 0 }], events: [] })
};

test("Environment service persists only verified bounded observations", async () => {
  let recorded;
  const result = await observeAgentRunEnvironment("RUN-1", { reason: "Observe runtime.", idempotencyKey: "env-1", researcherConfirmed: true }, { ...dependencies, record: async (input) => { recorded = input; return { id: "ENV-1", ...input.observation, verification: input.verification }; } });
  assert.equal(result.verification.status, "passed");
  assert.equal(recorded.observation.authority.databaseWrite, false);
  assert.equal(JSON.stringify(recorded.observation).includes("tokenId"), false);
});

test("Environment service blocks terminal Runs before observation", async () => {
  await assert.rejects(observeAgentRunEnvironment("RUN-1", { reason: "Too late.", idempotencyKey: "env-2", researcherConfirmed: true }, { ...dependencies, getRun: async () => ({ run: { id: "RUN-1", projectId: "PRJ-1", programId: "PRG-1", stateVersion: 4, status: "completed" } }) }), /Terminal Run/);
});
