import assert from "node:assert/strict";
import test from "node:test";
import { compileContextManifest, evaluateContextManifestContract, ModelAdapterError } from "@auto-r/agent";
import { generateWithAgentModel, generateWithConversationSupervisorModel } from "../src/services/model-adapter-service.mjs";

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
  const checkedScopes = [];
  const adapter = { generate: async () => ({ provider: "test", protocol: "responses", model: "test-model", requestHash: "sha256:req", responseHash: "sha256:res", usage: { input_tokens: 10, output_tokens: 5 }, toolCalls: [], output: { summary: "ok" } }) };
  const result = await generateWithAgentModel({ runId: "RUN-1", stepId: "STEP-1", contextManifestId: manifest.id, researchMode: "reaction-optimization", operation: "literature-synthesis", requiredCapabilities: ["structured-generation"], context: manifest.context, outputSchema: { type: "object" }, maxOutputTokens: 100 }, { getContextManifest: async () => manifest, getContextEvaluation: async () => evaluation, routeProvider: async () => ({ id: "ROUTE-1", status: "selected", requestHash: "sha256:route", selectedProfile: { profileId: "PROVIDER-1", version: 3, profileHash: "sha256:profile", modelRef: "test-model", protocol: "openai-compatible-responses" }, selectedProfileId: "PROVIDER-1", selectedProfileVersion: 3 }), assertProviderScopeActive: async (scope) => checkedScopes.push(scope), adapterForProfile: async (profile) => { assert.equal(profile.protocol, "openai-compatible-responses"); return adapter; }, recordModelCall: async (input) => { records.push(input); return { id: "MOD-1" }; } });
  assert.equal(result.output.summary, "ok");
  assert.equal(records[0].contextEvaluationId, evaluation.id);
  assert.deepEqual(checkedScopes.map((scope) => [scope.scopeType, scope.scopeId]), [["provider", "PROVIDER-1"]]);
});

test("Pre-Run Conversation Supervisor uses an evaluated routed Profile and Circuit", async () => {
  const checks = [];
  const result = await generateWithConversationSupervisorModel({ projectId: "PRJ-1", threadId: "THREAD-1", context: { task: "Classify the greeting", conversation: [{ role: "researcher", content: "Hello" }] }, outputSchema: { type: "object" } }, {
    executionEnabled: true,
    routeProvider: async (request) => { checks.push(["route", request.operation, request.runId]); return { id: "ROUTE-CONVERSATION", status: "selected", selectedProfileId: "PROVIDER-1", selectedProfileVersion: 3, selectedProfile: { profileId: "PROVIDER-1", version: 3, profileHash: "sha256:profile", modelRef: "test-model", protocol: "openai-compatible-responses" } }; },
    assertProviderScopeActive: async (scope) => checks.push(["scope", scope.scopeId, scope.binding.projectId]),
    acquireProviderRequest: async () => ({ allowed: true, requestId: "PERMIT-1" }),
    completeProviderRequest: async (_binding, _permit, completion) => checks.push(["circuit", completion.outcome, completion.reasonCode]),
    adapter: { generate: async () => ({ requestHash: "sha256:req", responseHash: "sha256:res", usage: { input_tokens: 20, output_tokens: 10 }, output: { intent: "greeting" } }) }
  });
  assert.equal(result.output.intent, "greeting");
  assert.equal(result.routingDecisionId, "ROUTE-CONVERSATION");
  assert.deepEqual(checks, [["route", "conversation-supervision", null], ["scope", "PROVIDER-1", "PRJ-1"], ["circuit", "success", "CONVERSATION_SUPERVISOR_REQUEST_SUCCEEDED"]]);
});

test("Researcher-authorized Provider fallback preserves Context and records every attempt", async () => {
  const primary = {
    profileId: "PROVIDER-PRIMARY",
    version: 1,
    profileHash: `sha256:${"1".repeat(64)}`,
    modelRef: "primary-model",
    protocol: "openai-compatible-responses",
    fallbackGroup: "general-generation"
  };
  const fallback = {
    profileId: "PROVIDER-FALLBACK",
    version: 1,
    profileHash: `sha256:${"2".repeat(64)}`,
    modelRef: "fallback-model",
    protocol: "openai-compatible-responses",
    fallbackGroup: "general-generation"
  };
  const contexts = [];
  const calls = [];
  const attemptEvents = [];
  const circuitKeys = [];
  let routedRequest;
  const result = await generateWithAgentModel({
    runId: "RUN-1",
    stepId: "STEP-1",
    contextManifestId: manifest.id,
    researchMode: "reaction-optimization",
    operation: "literature-synthesis",
    requiredCapabilities: ["structured-generation"],
    context: manifest.context,
    outputSchema: { type: "object" },
    maxOutputTokens: 100,
    fallbackRecovery: {
      recoveryAttemptId: "RCV-1",
      jobId: "JOB-1",
      workerId: "WORKER-1",
      leaseToken: "LEASE-1"
    }
  }, {
    executionEnabled: true,
    getContextManifest: async () => manifest,
    getContextEvaluation: async () => evaluation,
    getRun: async () => ({
      recoveryAttempts: [{
        id: "RCV-1",
        action: "retry-provider",
        status: "accepted",
        createdBy: "researcher"
      }]
    }),
    verifyRecoveryDispatch: async () => ({ verified: true }),
    routeProvider: async (request) => {
      routedRequest = request;
      return {
        id: "ROUTE-FALLBACK",
        status: "selected",
        requestHash: "sha256:route",
        selectedProfileId: primary.profileId,
        selectedProfileVersion: 1,
        selectedProfile: primary,
        fallbackAllowed: true,
        fallbackProfileIds: [fallback.profileId],
        fallbackProfiles: [fallback]
      };
    },
    adapterForProfile: async (profile) => ({
      generate: async ({ context }) => {
        contexts.push(context);
        if (profile.profileId === primary.profileId) {
          throw new ModelAdapterError("Primary returned 503", "MODEL_PROVIDER_REJECTED", {
            status: 503,
            requestHash: "sha256:primary-request",
            modelExecutionStarted: true,
            modelCallMetadata: {
              provider: "test",
              protocol: "responses",
              model: primary.modelRef,
              requestHash: "sha256:primary-request",
              responseHash: null,
              usage: null,
              toolCalls: []
            }
          });
        }
        return {
          provider: "test",
          protocol: "responses",
          model: fallback.modelRef,
          requestHash: "sha256:fallback-request",
          responseHash: "sha256:fallback-response",
          usage: { input_tokens: 12, output_tokens: 3 },
          toolCalls: [],
          output: { summary: "fallback result" }
        };
      }
    }),
    acquireProviderRequest: async (binding) => {
      circuitKeys.push(binding.providerKey);
      return { allowed: true, permitId: `permit-${binding.providerKey}` };
    },
    completeProviderRequest: async () => {},
    recordModelCall: async (input) => {
      calls.push(input);
      return { id: `MOD-${calls.length}` };
    },
    recordProviderAttempt: async (input) => {
      attemptEvents.push(input);
      return { event: input, created: true };
    }
  });
  assert.equal(routedRequest.allowFallback, true);
  assert.equal(result.fallbackUsed, true);
  assert.equal(result.providerAttemptNumber, 2);
  assert.equal(result.providerProfileId, fallback.profileId);
  assert.deepEqual(contexts, [manifest.context, manifest.context]);
  assert.equal(new Set(circuitKeys).size, 2);
  assert.equal(calls.length, 2);
  assert.deepEqual(attemptEvents.map((event) => event.eventType), [
    "started", "failed", "started", "succeeded"
  ]);
});

test("Provider fallback fails before routing without the latest accepted Recovery Attempt", async () => {
  let routeCalled = false;
  await assert.rejects(
    generateWithAgentModel({
      runId: "RUN-1",
      stepId: "STEP-1",
      contextManifestId: manifest.id,
      researchMode: "reaction-optimization",
      operation: "literature-synthesis",
      requiredCapabilities: ["structured-generation"],
      context: manifest.context,
      outputSchema: { type: "object" },
      fallbackRecovery: {
        recoveryAttemptId: "RCV-NOT-LATEST",
        jobId: "JOB-2",
        workerId: "WORKER-2",
        leaseToken: "LEASE-2"
      }
    }, {
      getContextManifest: async () => manifest,
      getContextEvaluation: async () => evaluation,
      getRun: async () => ({ recoveryAttempts: [] }),
      routeProvider: async () => { routeCalled = true; return {}; }
    }),
    (error) => error.code === "MODEL_PROVIDER_FALLBACK_NOT_AUTHORIZED"
  );
  assert.equal(routeCalled, false);
});

test("Provider fallback fails before routing when the Scheduler lease is not valid", async () => {
  let routeCalled = false;
  await assert.rejects(
    generateWithAgentModel({
      runId: "RUN-1",
      stepId: "STEP-1",
      contextManifestId: manifest.id,
      researchMode: "reaction-optimization",
      operation: "literature-synthesis",
      requiredCapabilities: ["structured-generation"],
      context: manifest.context,
      outputSchema: { type: "object" },
      fallbackRecovery: {
        recoveryAttemptId: "RCV-LEASE",
        jobId: "JOB-LEASE",
        workerId: "WORKER-LEASE",
        leaseToken: "INVALID-LEASE"
      }
    }, {
      getContextManifest: async () => manifest,
      getContextEvaluation: async () => evaluation,
      getRun: async () => ({
        recoveryAttempts: [{
          id: "RCV-LEASE",
          action: "retry-provider",
          status: "accepted",
          createdBy: "researcher"
        }]
      }),
      verifyRecoveryDispatch: async () => {
        const error = new Error("Lease is not valid");
        error.code = "RECOVERY_JOB_LEASE_INVALID";
        throw error;
      },
      routeProvider: async () => { routeCalled = true; return {}; }
    }),
    (error) => error.code === "RECOVERY_JOB_LEASE_INVALID"
  );
  assert.equal(routeCalled, false);
});

test("Provider fallback never switches on Context, Schema, DLP or output failures", async () => {
  const primary = {
    profileId: "PRIMARY-NON-TRANSIENT",
    version: 1,
    profileHash: `sha256:${"3".repeat(64)}`,
    modelRef: "primary",
    protocol: "openai-compatible-responses",
    fallbackGroup: "group-1"
  };
  const fallback = {
    profileId: "FALLBACK-NOT-CALLED",
    version: 1,
    profileHash: `sha256:${"4".repeat(64)}`,
    modelRef: "fallback",
    protocol: "openai-compatible-responses",
    fallbackGroup: "group-1"
  };
  let fallbackCalls = 0;
  await assert.rejects(
    generateWithAgentModel({
      runId: "RUN-1",
      stepId: "STEP-1",
      contextManifestId: manifest.id,
      researchMode: "reaction-optimization",
      operation: "literature-synthesis",
      requiredCapabilities: ["structured-generation"],
      context: manifest.context,
      outputSchema: { type: "object" },
      fallbackRecovery: {
        recoveryAttemptId: "RCV-2",
        jobId: "JOB-3",
        workerId: "WORKER-3",
        leaseToken: "LEASE-3"
      }
    }, {
      getContextManifest: async () => manifest,
      getContextEvaluation: async () => evaluation,
      getRun: async () => ({
        recoveryAttempts: [{
          id: "RCV-2",
          action: "retry-provider",
          status: "accepted",
          createdBy: "researcher"
        }]
      }),
      verifyRecoveryDispatch: async () => ({ verified: true }),
      routeProvider: async () => ({
        id: "ROUTE-NON-TRANSIENT",
        status: "selected",
        selectedProfileId: primary.profileId,
        selectedProfileVersion: 1,
        selectedProfile: primary,
        fallbackAllowed: true,
        fallbackProfileIds: [fallback.profileId],
        fallbackProfiles: [fallback]
      }),
      adapterForProfile: async (profile) => ({
        generate: async () => {
          if (profile.profileId === fallback.profileId) fallbackCalls += 1;
          throw new ModelAdapterError(
            "Output was invalid",
            "MODEL_OUTPUT_INVALID_JSON",
            { modelExecutionStarted: true }
          );
        }
      }),
      recordModelCall: async () => ({ id: "MOD-FAILED" }),
      recordProviderAttempt: async (input) => ({ event: input, created: true })
    }),
    (error) => error.code === "MODEL_OUTPUT_INVALID_JSON"
  );
  assert.equal(fallbackCalls, 0);
});
