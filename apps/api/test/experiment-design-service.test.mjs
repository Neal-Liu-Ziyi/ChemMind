import assert from "node:assert/strict";
import test from "node:test";
import { generateRunExperimentDesign } from "../src/services/experiment-design-service.mjs";

const sourceIds = ["LIT-1:p1"];
const modelOutput = { researchMode: "reaction-optimization", hypothesisId: "HYP-1", objective: "Compare ligand L1 with the reported L0 baseline while holding every other condition fixed.", variable: "ligand", baselineValue: "L0", testValue: "L1", fixedVariables: [{ name: "temperature", value: "80 C" }], controls: ["matched L0 baseline"], measurement: "isolated yield", expectedOutcome: "L1 increases isolated yield.", falsifyingOutcome: "L1 is unchanged or lower than L0.", rationale: "The source-grounded matched comparison directly tests the active Hypothesis.", sourceSpanIds: sourceIds, safetyBoundaries: ["Researcher reviews hazards and performs the experiment."], stopConditions: ["Stop after the matched comparison."], modeConsiderations: { optimizationMetric: "maximize isolated yield", noveltyCheck: "not applicable", competingExplanation: "not applicable", discriminatingObservation: "not applicable" }, unknowns: [], executionAuthority: "researcher-only", formalRecordWritten: false, structureInferenceUsed: false };

test("ordinary Experiment Design uses evaluated Context and creates only a reviewable Proposal", async () => {
  const detail = { run: { id: "RUN-1", projectId: "PRJ-1", programId: "PRG-1", researchBriefId: "BRF-1", researchBriefVersion: 1, researchMode: "reaction-optimization", status: "planned", stateVersion: 1, runInstruction: "Optimize yield.", informationCutoff: "2026-08-30T00:00:00.000Z", budget: { maxTokens: 12000, maxToolCalls: 20, maxDurationSeconds: 900, maxSteps: 20 }, verifiedState: { planApproved: true }, proposedState: {} }, workflowStages: [0, 1, 2, 3].map((stageIndex) => ({ stageIndex, status: "completed" })).concat([{ stageIndex: 4, status: "ready" }, { stageIndex: 5, status: "pending" }]), approvals: [], scientificCandidateApprovals: [], candidates: [], artifacts: [{ id: "ART-1", artifactType: "evidence-draft", status: "approved", sourceSpanIds: sourceIds, content: { summary: "Reported ligand L0 at 80 C.", sourceCitations: [{ quote: "FULL-CITATION-MUST-NOT-ENTER-CONTEXT" }] } }, { id: "ART-2", artifactType: "structured-extraction", status: "approved", sourceSpanIds: sourceIds, content: { reactionRecords: [{ completeness: "complete", encodingStatus: "validated", components: { substrates: [{ name: "4-bromoanisole", rawSmiles: "COc1ccc(Br)cc1", encoding: { canonicalSmiles: "COc1ccc(Br)cc1", morganFingerprint: "FINGERPRINT-MUST-NOT-ENTER-CONTEXT" } }], products: [{ name: "4-methoxybiphenyl", encoding: { canonicalSmiles: "COc1ccc(-c2ccccc2)cc1" } }] }, conditions: {}, structureEvidence: { kind: "researcher-confirmed-brief-structure", literatureClaim: false, researcherConfirmed: true }, unknowns: ["reported yield"] }] } }] };
  const calls = [];
  const sessionStore = { startDeterministicExecution: async (_runId, stateVersion, task) => { calls.push(["start", task.workflowStageIndex]); return { status: "waiting-for-tool", stateVersion: stateVersion + 1 }; }, completeCandidateGenerationExecution: async (_runId, stateVersion, result) => { calls.push(["complete", stateVersion, result.candidateId, result.modelCallId]); return { ...detail, run: { ...detail.run, status: "waiting-for-researcher" } }; }, failDeterministicExecution: async () => { calls.push(["fail"]); } };
  let generatedContext;
  let candidateInput;
  const result = await generateRunExperimentDesign("RUN-1", { hypothesisId: "HYP-1", reason: "Generate a bounded design.", idempotencyKey: "design-1", researcherConfirmed: true }, { getRun: async () => detail, getRuntime: async () => ({ ready: true, profile: { profileId: "provider", version: 3 }, deployment: { id: "DEP-1" } }), loadState: async () => ({ hypotheses: [{ id: "HYP-1", title: "Ligand effect", statement: "Ligand identity changes yield.", confidence: 0.7, status: "active" }] }), getBrief: async () => ({ briefId: "BRF-1", briefVersion: 1, projectId: "PRJ-1", researchMode: "reaction-optimization", objective: "Optimize yield.", scope: ["Suzuki"], successCriteria: ["higher yield"], safetyBoundaries: ["researcher execution"], informationCutoff: "2026-08-30T00:00:00.000Z" }), persistContext: async (manifest) => ({ ...manifest, id: "CTX-1" }), generate: async (input) => { generatedContext = input.context; return { output: modelOutput, ledger: { id: "MCL-1" } }; }, createCandidate: async (input) => { candidateInput = input; return { candidate: { id: "CAN-1", currentVersion: { id: "CAV-1", content: input.content } }, approval: { id: "SCA-1" }, created: true }; }, sessionStore });
  assert.equal(result.run.status, "waiting-for-researcher");
  assert.equal(generatedContext.experimentDesign.hypothesis.id, "HYP-1");
  assert.equal(generatedContext.experimentDesign.responseLanguage.code, "en");
  const serializedContext = JSON.stringify(generatedContext);
  assert.match(serializedContext, /COc1ccc\(Br\)cc1/);
  assert.match(serializedContext, /researcher-confirmed-brief-structure/);
  assert.doesNotMatch(serializedContext, /FINGERPRINT-MUST-NOT-ENTER-CONTEXT/);
  assert.doesNotMatch(serializedContext, /FULL-CITATION-MUST-NOT-ENTER-CONTEXT/);
  assert.equal(candidateInput.content.executionAuthority, "researcher-only");
  assert.equal(candidateInput.content.formalRecordWritten, false);
  assert.deepEqual(candidateInput.sourceSpanIds, sourceIds);
  assert.deepEqual(calls, [["start", 4], ["complete", 2, "CAN-1", "MCL-1"]]);
});

test("Experiment Design asks for Chinese prose when the approved research context is Chinese", async () => {
  const detail = { run: { id: "RUN-ZH", projectId: "PRJ-1", programId: "PRG-1", researchBriefId: "BRF-ZH", researchBriefVersion: 1, researchMode: "reaction-optimization", status: "planned", stateVersion: 1, budget: { maxTokens: 12000, maxDurationSeconds: 900 }, verifiedState: { planApproved: true } }, workflowStages: [{}, {}, {}, {}, { status: "ready" }], approvals: [], scientificCandidateApprovals: [], candidates: [], artifacts: [{ id: "ART-1", status: "approved", sourceSpanIds: sourceIds, content: {} }] };
  let task;
  const sessionStore = { startDeterministicExecution: async (_runId, _version, input) => { task = input; throw new Error("language-captured"); }, failDeterministicExecution: async () => {} };
  await assert.rejects(generateRunExperimentDesign("RUN-ZH", { hypothesisId: "HYP-1", reason: "生成方案", idempotencyKey: "design-zh", researcherConfirmed: true }, {
    getRun: async () => detail,
    getRuntime: async () => ({ ready: true, profile: {}, deployment: {} }),
    loadState: async () => ({ hypotheses: [{ id: "HYP-1", title: "配体效应", statement: "配体会影响分离产率", status: "active" }] }),
    getBrief: async () => ({ briefId: "BRF-ZH", briefVersion: 1, researchMode: "reaction-optimization", objective: "优化 Suzuki 偶联分离产率", scope: [], successCriteria: [], safetyBoundaries: [], informationCutoff: "2026-08-30T00:00:00.000Z" }),
    sessionStore
  }), /language-captured/);
  assert.match(task.objective, /生成一个/);
});

test("Experiment Design blocks before model access when deployment is not ready", async () => {
  let modelCalled = false;
  await assert.rejects(generateRunExperimentDesign("RUN-1", { hypothesisId: "HYP-1", reason: "Generate.", idempotencyKey: "blocked", researcherConfirmed: true }, { getRun: async () => ({ run: { id: "RUN-1", projectId: "PRJ-1", status: "planned", verifiedState: { planApproved: true } }, workflowStages: [0, 1, 2, 3].map((stageIndex) => ({ stageIndex, status: "completed" })).concat([{ stageIndex: 4, status: "ready" }]), approvals: [], scientificCandidateApprovals: [], artifacts: [], candidates: [] }), getRuntime: async () => ({ ready: false, reason: "passing Set required" }), generate: async () => { modelCalled = true; } }), /not ready/);
  assert.equal(modelCalled, false);
});

test("Experiment Design resumes a settled researcher review boundary without bypassing approval", async () => {
  let settledCandidateResume = false;
  const base = { run: { id: "RUN-2", projectId: "PRJ-1", programId: "PRG-1", researchBriefId: "BRF-1", researchBriefVersion: 1, researchMode: "reaction-optimization", status: "waiting-for-researcher", stateVersion: 4, budget: { maxTokens: 12000, maxToolCalls: 20, maxDurationSeconds: 900 }, verifiedState: { planApproved: true }, proposedState: {}, informationCutoff: "2026-08-30T00:00:00.000Z" }, workflowStages: [0,1,2,3].map((stageIndex)=>({stageIndex,status:"completed"})).concat([{stageIndex:4,status:"ready"}]), approvals: [], scientificCandidateApprovals: [], candidates: [], artifacts: [{id:"ART-1",artifactType:"evidence-draft",status:"approved",sourceSpanIds:sourceIds,content:{summary:"Source"}}] };
  const sessionStore = { startDeterministicExecution: async (_runId,_version,task)=>{settledCandidateResume=task.settledCandidateResume===true; throw new Error("stop-after-start-check");}, failDeterministicExecution: async()=>{} };
  await assert.rejects(generateRunExperimentDesign("RUN-2",{hypothesisId:"HYP-1",reason:"Resume safely.",idempotencyKey:"resume-1",researcherConfirmed:true},{getRun:async()=>base,getRuntime:async()=>({ready:true,profile:{},deployment:{}}),loadState:async()=>({hypotheses:[{id:"HYP-1",status:"active",statement:"Statement"}]}),getBrief:async()=>({briefId:"BRF-1",briefVersion:1,researchMode:"reaction-optimization",objective:"Objective",scope:[],successCriteria:[],safetyBoundaries:[],informationCutoff:"2026-08-30T00:00:00.000Z"}),sessionStore}),/stop-after-start-check/);
  assert.equal(settledCandidateResume,true);
});

test("Experiment Design rejects an Autopilot Decision from another Run", async () => {
  const detail = { run: { id: "RUN-1", projectId: "PRJ-1", programId: "PRG-1", researchBriefId: "BRF-1", researchBriefVersion: 1, researchMode: "reaction-optimization", status: "planned", stateVersion: 4, verifiedState: { planApproved: true }, budget: { maxTokens: 12000, maxDurationSeconds: 900 } }, workflowStages: [{}, {}, {}, {}, { status: "ready" }], approvals: [], scientificCandidateApprovals: [], artifacts: [], candidates: [] };
  await assert.rejects(generateRunExperimentDesign("RUN-1", { hypothesisId: "HYP-1", reason: "Auto design.", idempotencyKey: "auto-design", autopilotDecisionId: "APD-1" }, { getRun: async () => detail, getRuntime: async () => ({ ready: true, profile: {}, deployment: {} }), loadState: async () => ({ hypotheses: [{ id: "HYP-1", status: "active", statement: "Statement" }] }), getAutopilotDecision: async () => ({ id: "APD-1", runId: "RUN-OTHER", action: "experiment-design-generation", targetType: "hypothesis", targetId: "HYP-1", decision: "auto-execute" }) }), /binding mismatch/);
});

test("Experiment Design applies a reduced Context strategy and records token overflow as recoverable", async () => {
  const detail = { run: { id: "RUN-3", projectId: "PRJ-1", programId: "PRG-1", researchBriefId: "BRF-1", researchBriefVersion: 1, researchMode: "reaction-optimization", workflowProtocolId: "reaction-optimization-v1", workflowProtocolVersion: 2, status: "waiting-for-researcher", stateVersion: 7, runInstruction: "Optimize yield.", informationCutoff: "2026-08-30T00:00:00.000Z", budget: { maxTokens: 12000, maxDurationSeconds: 900 }, verifiedState: { planApproved: true }, proposedState: { recoveryStrategy: { action: "reduce-context", contextProfile: { sourceTextCharacters: 250, maxOutputTokens: 300 } } } }, workflowStages: [{}, {}, {}, {}, { status: "ready" }], approvals: [], scientificCandidateApprovals: [], candidates: [], failureAttributions: [], recoveryAttempts: [], contextCheckpoints: [], artifacts: [{ id: "ART-1", artifactType: "evidence-draft", status: "approved", sourceSpanIds: sourceIds, content: { summary: "x".repeat(2000) } }] };
  let failureContext;
  const sessionStore = { startDeterministicExecution: async (_runId, stateVersion) => ({ status: "waiting-for-tool", stateVersion: stateVersion + 1 }), failDeterministicExecution: async (_runId, _version, _stepId, _error, context) => { failureContext = context; } };
  await assert.rejects(generateRunExperimentDesign("RUN-3", { hypothesisId: "HYP-1", reason: "Retry with reduced Context.", idempotencyKey: "reduced-design", researcherConfirmed: true }, {
    getRun: async () => detail,
    getRuntime: async () => ({ ready: true, profile: {}, deployment: {} }),
    loadState: async () => ({ hypotheses: [{ id: "HYP-1", title: "Ligand effect", statement: "y".repeat(1000), status: "active" }] }),
    getBrief: async () => ({ briefId: "BRF-1", briefVersion: 1, researchMode: "reaction-optimization", objective: "Optimize yield.", scope: [], successCriteria: [], safetyBoundaries: [], informationCutoff: "2026-08-30T00:00:00.000Z" }),
    persistContext: async (manifest) => ({ ...manifest, id: "CTX-REDUCED" }),
    generate: async (input) => {
      assert.equal(input.maxOutputTokens, 300);
      assert.ok(input.context.experimentDesign.hypothesis.statement.length <= 250);
      assert.ok(input.context.experimentDesign.approvedArtifacts[0].content.summary.length <= 250);
      throw Object.assign(new Error("Actual usage exceeded"), { code: "MODEL_TOKEN_BUDGET_EXCEEDED", details: { modelExecutionStarted: true } });
    },
    sessionStore
  }), /Actual usage exceeded/);
  assert.equal(failureContext.failureRouting.failureType, "F_CONTEXT");
  assert.equal(failureContext.failureRouting.recommendedRoute, "reduce-context");
  assert.equal(failureContext.failureRouting.recoverable, true);
  assert.equal(failureContext.failureRouting.strategy.maxOutputTokens, 300);
});
