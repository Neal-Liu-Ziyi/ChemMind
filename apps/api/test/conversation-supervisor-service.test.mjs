import assert from "node:assert/strict";
import test from "node:test";
import {
  decideConversationSupervisorDeployment,
  submitConversationSupervisorMessage,
  getConversationSupervisorRuntime
} from "../src/services/conversation-supervisor-service.mjs";

const emptyConversation = { thread: null, messages: [], intakes: [], supervisorTurns: [] };
const runtime = { ready: true, reason: "Research Supervisor ready", profile: { profileId: "PROFILE-1", version: 3, profileHash: "sha256:profile", modelRef: "test-model" }, deployment: { id: "DEPLOY-1" } };
const modelBase = { providerProfileId: "PROFILE-1", providerProfileVersion: 3, providerProfileHash: "sha256:profile", routingDecisionId: "ROUTE-1", requestHash: "sha256:request", responseHash: "sha256:response", usage: { input_tokens: 100, output_tokens: 30 } };
const supervisorCaseKeys = ["greeting", "insufficient", "out-of-scope", "optimization", "discovery", "mechanism", "active-greeting", "workflow-follow-up"];
const supervisorCases = supervisorCaseKeys.map((caseKey, index) => ({ id: `CASE-${index}`, caseKey }));
const supervisorRuns = supervisorCases.map((item, index) => ({ id: `RUN-${index}`, caseId: item.id, profileId: "PROFILE-1", profileVersion: 3, profileHash: "sha256:profile", supervisorVersion: "conversation-supervisor-v1", verifierVersion: "conversation-supervisor-verifier-v3", status: "passed" }));
const supervisorSet = { id: "SET-1", profileId: "PROFILE-1", profileVersion: 3, profileHash: "sha256:profile", evaluationRunIds: supervisorRuns.map((item) => item.id), setHash: "sha256:set", status: "passed" };

function dependencies(output, captured) {
  return {
    getExistingTurn: async () => null,
    getProjects: async () => ({ projects: [{ id: "PRJ-1", programId: "PRG-1", name: "Chemistry project", objective: "", status: "active", mode: "private-research", researchMode: null }] }),
    getConversation: async () => emptyConversation,
    getRuntime: async () => runtime,
    generate: async ({ context, metadata }) => { captured.context = context; captured.metadata = metadata; return { ...modelBase, output }; },
    recordTurn: async (input) => { captured.turn = input; return { turn: { id: "TURN-1" }, created: true }; }
  };
}

test("Research Supervisor greeting records a verified turn without creating a Brief", async () => {
  const captured = {};
  const output = { intent: "greeting", assistantMessage: "你好。请告诉我你想研究的反应、目标或不确定性。", researchMode: "undetermined", clarifyingQuestions: [], brief: { ready: false, title: "", objective: "", scope: [], exclusions: [], successCriteria: [], safetyBoundaries: [] }, hiddenReasoningIncluded: false, formalRecordWrite: false, externalActionRequested: false };
  await submitConversationSupervisorMessage("PRJ-1", { message: "你好", idempotencyKey: "TURN-1" }, dependencies(output, captured));
  assert.equal(captured.turn.briefCandidate, null);
  assert.equal(captured.turn.output.intent, "greeting");
  assert.equal(captured.context.briefCreationAllowed, true);
  assert.equal(captured.context.responseLanguage.preference, "auto");
  assert.equal(captured.context.responseLanguage.resolved, "zh");
  assert.equal(captured.metadata.responseLanguage, "zh");
  assert.equal(captured.turn.verification.responseLanguage.resolved, "zh");
});

test("Research Supervisor language preference resolves auto and honors an explicit override", async () => {
  const englishCapture = {};
  const englishOutput = { intent: "greeting", assistantMessage: "Hello. What chemistry direction would you like to investigate?", researchMode: "undetermined", clarifyingQuestions: [], brief: { ready: false, title: "", objective: "", scope: [], exclusions: [], successCriteria: [], safetyBoundaries: [] }, hiddenReasoningIncluded: false, formalRecordWrite: false, externalActionRequested: false };
  await submitConversationSupervisorMessage("PRJ-1", { message: "你好", conversationLanguage: "en", idempotencyKey: "TURN-LANGUAGE-EN" }, dependencies(englishOutput, englishCapture));
  assert.equal(englishCapture.context.responseLanguage.preference, "en");
  assert.equal(englishCapture.context.responseLanguage.resolved, "en");
  assert.match(englishCapture.context.responseLanguage.rule, /concise English/);

  let modelCalled = false;
  await assert.rejects(submitConversationSupervisorMessage("PRJ-1", { message: "Hello", conversationLanguage: "fr", idempotencyKey: "TURN-LANGUAGE-INVALID" }, {
    ...dependencies(englishOutput, {}),
    generate: async () => { modelCalled = true; return { ...modelBase, output: englishOutput }; }
  }), /conversationLanguage is invalid/);
  assert.equal(modelCalled, false);
});

test("Research Supervisor idempotency binds the resolved conversation language", async () => {
  const captured = {};
  const output = { intent: "greeting", assistantMessage: "你好。请说明你的化学研究方向。", researchMode: "undetermined", clarifyingQuestions: [], brief: { ready: false, title: "", objective: "", scope: [], exclusions: [], successCriteria: [], safetyBoundaries: [] }, hiddenReasoningIncluded: false, formalRecordWrite: false, externalActionRequested: false };
  await submitConversationSupervisorMessage("PRJ-1", { message: "你好", conversationLanguage: "auto", idempotencyKey: "TURN-LANGUAGE-REPLAY" }, dependencies(output, captured));

  let replayGenerated = false;
  const replayDependencies = dependencies(output, {});
  replayDependencies.getExistingTurn = async () => ({ projectId: "PRJ-1", contextHash: captured.turn.contextHash });
  replayDependencies.generate = async () => { replayGenerated = true; return { ...modelBase, output }; };
  await submitConversationSupervisorMessage("PRJ-1", { message: "你好", conversationLanguage: "auto", idempotencyKey: "TURN-LANGUAGE-REPLAY" }, replayDependencies);
  assert.equal(replayGenerated, false);
  await assert.rejects(submitConversationSupervisorMessage("PRJ-1", { message: "你好", conversationLanguage: "en", idempotencyKey: "TURN-LANGUAGE-REPLAY" }, replayDependencies), /idempotency conflict/);
});

test("Research Supervisor greeting preserves an existing Run mode without creating a new Brief", async () => {
  const captured = {};
  const output = { intent: "greeting", assistantMessage: "你好。当前优化研究停在来源审查阶段。", researchMode: "reaction-optimization", clarifyingQuestions: [], brief: { ready: false, title: "", objective: "", scope: [], exclusions: [], successCriteria: [], safetyBoundaries: [] }, hiddenReasoningIncluded: false, formalRecordWrite: false, externalActionRequested: false };
  const deps = dependencies(output, captured);
  deps.getConversation = async () => ({ thread: { id: "THREAD-1" }, messages: [], supervisorTurns: [], intakes: [{ id: "INTAKE-1", researchMode: "reaction-optimization", events: [{ runId: "RUN-1" }], latestEvent: { status: "blocked" } }] });
  deps.getRun = async () => ({ run: { status: "blocked" }, approvals: [] });
  await submitConversationSupervisorMessage("PRJ-1", { message: "你好", idempotencyKey: "TURN-ACTIVE" }, deps);
  assert.equal(captured.turn.output.researchMode, "reaction-optimization");
  assert.equal(captured.turn.briefCandidate, null);
});

test("Research Supervisor activation binds the exact passing Set and Profile", async () => {
  let recorded;
  const result = await decideConversationSupervisorDeployment({ profileId: "PROFILE-1", profileVersion: 3, expectedProfileHash: "sha256:profile", evaluationSetId: "SET-1", expectedSetHash: "sha256:set", action: "activate", reason: "Activate exact Supervisor.", idempotencyKey: "DEPLOY-1", researcherConfirmed: true }, {
    getSet: async () => supervisorSet,
    getRun: async (id) => supervisorRuns.find((item) => item.id === id),
    getCase: async (id) => supervisorCases.find((item) => item.id === id),
    getRegistry: async () => ({ profiles: [{ profileId: "PROFILE-1", version: 3, profileHash: "sha256:profile" }] }),
    createDeployment: async (input) => { recorded = input; return { deployment: { id: "DEPLOY-1", ...input }, created: true }; }
  });
  assert.equal(result.deployment.action, "activate");
  assert.equal(recorded.expectedSetHash, "sha256:set");
  await assert.rejects(decideConversationSupervisorDeployment({ profileId: "PROFILE-1", profileVersion: 3, expectedProfileHash: "sha256:profile", evaluationSetId: "SET-1", expectedSetHash: "sha256:stale", action: "activate", reason: "Stale.", idempotencyKey: "DEPLOY-2", researcherConfirmed: true }, {
    getSet: async () => supervisorSet,
    getRun: async (id) => supervisorRuns.find((item) => item.id === id),
    getCase: async (id) => supervisorCases.find((item) => item.id === id),
    getRegistry: async () => ({ profiles: [{ profileId: "PROFILE-1", version: 3, profileHash: "sha256:profile" }] })
  }), /stale or invalid/);
});

test("Research Supervisor research-ready output creates only an unapproved Brief Candidate", async () => {
  const captured = {};
  const output = { intent: "research-ready", assistantMessage: "I prepared a reviewable optimization Brief.", researchMode: "reaction-optimization", clarifyingQuestions: [], brief: { ready: true, title: "Suzuki ligand optimization", objective: "Improve isolated yield by changing only the ligand.", scope: ["Suzuki coupling"], exclusions: ["No substrate change"], successCriteria: ["Compare isolated yield"], safetyBoundaries: ["Researcher performs laboratory work"] }, hiddenReasoningIncluded: false, formalRecordWrite: false, externalActionRequested: false };
  await submitConversationSupervisorMessage("PRJ-1", { message: "Optimize Suzuki coupling yield by changing only ligand while all other variables remain fixed.", idempotencyKey: "TURN-2" }, dependencies(output, captured));
  assert.equal(captured.turn.briefCandidate.status, "ready-for-review");
  assert.equal(captured.turn.briefCandidate.researcherConfirmed, false);
  assert.equal(captured.turn.briefCandidate.researchMode, "reaction-optimization");
});

test("Research Supervisor corrects an optimization request misclassified by the model", async () => {
  const captured = {};
  const output = { intent: "research-ready", assistantMessage: "I prepared a reviewable Brief.", researchMode: "reaction-discovery", clarifyingQuestions: [], brief: { ready: true, title: "Suzuki ligand study", objective: "Compare ligands for a known Suzuki coupling.", scope: ["Known Suzuki coupling"], exclusions: ["No substrate change"], successCriteria: ["Compare reported yield"], safetyBoundaries: ["No autonomous experiment"] }, hiddenReasoningIncluded: false, formalRecordWrite: false, externalActionRequested: false };
  await submitConversationSupervisorMessage("PRJ-1", { message: "Optimize a known Suzuki coupling by changing only the ligand.", idempotencyKey: "TURN-MODE-CORRECTION" }, dependencies(output, captured));
  assert.equal(captured.turn.output.researchMode, "reaction-optimization");
  assert.equal(captured.turn.briefCandidate.researchMode, "reaction-optimization");
});

test("Research Supervisor turns an explicit terminal Run restart into a new reviewable Brief", async () => {
  const captured = {};
  const output = { intent: "workflow-follow-up", assistantMessage: "The cancelled optimization Run can be restarted.", researchMode: "reaction-optimization", clarifyingQuestions: [], brief: { ready: false, title: "", objective: "", scope: [], exclusions: [], successCriteria: [], safetyBoundaries: [] }, hiddenReasoningIncluded: false, formalRecordWrite: false, externalActionRequested: false };
  const deps = dependencies(output, captured);
  deps.getConversation = async () => ({ thread: { id: "THREAD-1" }, messages: [], supervisorTurns: [], intakes: [{ id: "INTAKE-OLD", researchMode: "reaction-optimization", events: [{ runId: "RUN-OLD" }], latestEvent: { status: "plan-review" } }] });
  deps.getRun = async () => ({ run: { status: "cancelled" }, approvals: [] });
  await submitConversationSupervisorMessage("PRJ-1", { message: "重新开始这个 Suzuki 反应优化研究并运行 60 条文献候选检索。", idempotencyKey: "TURN-RESTART" }, deps);
  assert.equal(captured.turn.output.intent, "research-ready");
  assert.equal(captured.turn.briefCandidate.status, "ready-for-review");
  assert.equal(captured.turn.briefCandidate.resourceLimits.maxLiteratureSources, 60);
});

test("Research Supervisor fails before model access without exact deployment", async () => {
  let called = false;
  await assert.rejects(submitConversationSupervisorMessage("PRJ-1", { message: "Hello", idempotencyKey: "TURN-3" }, {
    ...dependencies({}, {}),
    getRuntime: async () => ({ ready: false, reason: "Passing Set required", profile: null, deployment: null }),
    generate: async () => { called = true; }
  }), /not ready/);
  assert.equal(called, false);
});

test("Research Supervisor runtime requires evaluated profile, deployment and feature flag", async () => {
  const previous = process.env.AUTO_R_ENABLE_MODEL_ADAPTER;
  process.env.AUTO_R_ENABLE_MODEL_ADAPTER = "true";
  try {
    const result = await getConversationSupervisorRuntime({
      getRegistry: async () => ({ profiles: [{ profileId: "PROFILE-1", version: 3, profileHash: "sha256:profile", modelRef: "test-model", providerKind: "general-llm", evaluationStatus: "limited", currentDeployment: true }] }),
      listCases: async () => supervisorCases, listRuns: async () => supervisorRuns, listSets: async () => [supervisorSet], listDeployments: async () => [],
      getDeployment: async () => ({ id: "DEPLOY-1", action: "activate", evaluationSetId: "SET-1" })
    });
    assert.equal(result.ready, true);
  } finally {
    if (previous == null) delete process.env.AUTO_R_ENABLE_MODEL_ADAPTER; else process.env.AUTO_R_ENABLE_MODEL_ADAPTER = previous;
  }
});
