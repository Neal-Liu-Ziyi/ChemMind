import assert from "node:assert/strict";
import test from "node:test";
import { compileContextManifest, evaluateContextManifestContract } from "@auto-r/agent";
import { generateWithAgentModel } from "../src/services/model-adapter-service.mjs";

const manifest = { id: "CTX-1", ...compileContextManifest({ run: { id: "RUN-1", status: "running", stateVersion: 2, budget: { maxTokens: 2000 }, proposedState: {}, verifiedState: {} }, brief: { id: "BRF-1", version: 1, researchMode: "reaction-optimization", objective: "Synthesize sources", scope: [], successCriteria: [], safetyBoundaries: [], informationCutoff: "2026-08-30T00:00:00Z" }, step: { id: "STEP-1", objective: "Synthesize", outputSchema: "finding-v1", sideEffectLevel: "draft-only", allowedTools: [], allowedSkills: [], allowedWorkerCapabilities: [], allowedSources: ["program-library"] }, roleId: "retrieval-worker", agentId: "retrieval-1", executionKind: "model" }) };
const evaluation = { id: "CCE-1", ...evaluateContextManifestContract({ manifest, expected: { executionKind: "model" } }), contextContractHash: manifest.contextContractHash, contextHash: manifest.contextHash };

test("Model Context tampering is blocked before Provider routing", async () => {
  let routeCalled = false;
  const records = [];
  await assert.rejects(generateWithAgentModel({ runId: "RUN-1", stepId: "STEP-1", contextManifestId: manifest.id, researchMode: "reaction-optimization", operation: "literature-synthesis", requiredCapabilities: ["structured-generation"], context: { ...manifest.context, extra: "tampered" }, outputSchema: {}, maxOutputTokens: 100 }, { getContextManifest: async () => manifest, getContextEvaluation: async () => evaluation, routeProvider: async () => { routeCalled = true; return {}; }, recordModelCall: async (input) => { records.push(input); return { id: "MOD-1" }; } }), (error) => error.code === "MODEL_CONTEXT_CONTRACT_INVALID");
  assert.equal(routeCalled, false);
  assert.equal(records[0].status, "blocked");
  assert.equal(records[0].contextEvaluationId, evaluation.id);
});

test("Valid evaluated Model Context reaches the selected Adapter and ledger", async () => {
  const records = [];
  const result = await generateWithAgentModel({ runId: "RUN-1", stepId: "STEP-1", contextManifestId: manifest.id, researchMode: "reaction-optimization", operation: "literature-synthesis", requiredCapabilities: ["structured-generation"], context: manifest.context, outputSchema: { type: "object" }, maxOutputTokens: 100 }, { getContextManifest: async () => manifest, getContextEvaluation: async () => evaluation, routeProvider: async () => ({ id: "ROUTE-1", status: "selected", requestHash: "sha256:route", selectedProfile: { profileHash: "sha256:profile" }, selectedProfileId: "PROVIDER-1" }), adapter: { generate: async () => ({ provider: "test", protocol: "responses", model: "test-model", requestHash: "sha256:req", responseHash: "sha256:res", usage: { input_tokens: 10, output_tokens: 5 }, toolCalls: [], output: { summary: "ok" } }) }, recordModelCall: async (input) => { records.push(input); return { id: "MOD-1" }; } });
  assert.equal(result.output.summary, "ok");
  assert.equal(records[0].contextEvaluationId, evaluation.id);
});
