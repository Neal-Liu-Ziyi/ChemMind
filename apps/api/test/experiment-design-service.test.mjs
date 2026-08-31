import assert from "node:assert/strict";
import test from "node:test";
import { generateRunExperimentDesign } from "../src/services/experiment-design-service.mjs";

const sourceIds = ["LIT-1:p1"];
const modelOutput = { researchMode: "reaction-optimization", hypothesisId: "HYP-1", objective: "Compare ligand L1 with the reported L0 baseline while holding every other condition fixed.", variable: "ligand", baselineValue: "L0", testValue: "L1", fixedVariables: [{ name: "temperature", value: "80 C" }], controls: ["matched L0 baseline"], measurement: "isolated yield", expectedOutcome: "L1 increases isolated yield.", falsifyingOutcome: "L1 is unchanged or lower than L0.", rationale: "The source-grounded matched comparison directly tests the active Hypothesis.", sourceSpanIds: sourceIds, safetyBoundaries: ["Researcher reviews hazards and performs the experiment."], stopConditions: ["Stop after the matched comparison."], modeConsiderations: { optimizationMetric: "maximize isolated yield", noveltyCheck: "not applicable", competingExplanation: "not applicable", discriminatingObservation: "not applicable" }, unknowns: [], executionAuthority: "researcher-only", formalRecordWritten: false, structureInferenceUsed: false };

test("ordinary Experiment Design uses evaluated Context and creates only a reviewable Proposal", async () => {
  const detail = { run: { id: "RUN-1", projectId: "PRJ-1", programId: "PRG-1", researchBriefId: "BRF-1", researchBriefVersion: 1, researchMode: "reaction-optimization", status: "planned", stateVersion: 1, runInstruction: "Optimize yield.", informationCutoff: "2026-08-30T00:00:00.000Z", budget: { maxTokens: 12000, maxToolCalls: 20, maxDurationSeconds: 900, maxSteps: 20 }, verifiedState: { planApproved: true }, proposedState: {} }, workflowStages: [0, 1, 2, 3].map((stageIndex) => ({ stageIndex, status: "completed" })).concat([{ stageIndex: 4, status: "ready" }, { stageIndex: 5, status: "pending" }]), approvals: [], scientificCandidateApprovals: [], candidates: [], artifacts: [{ id: "ART-1", artifactType: "evidence-draft", status: "approved", sourceSpanIds: sourceIds, content: { summary: "Reported ligand L0 at 80 C." } }] };
  const calls = [];
  const sessionStore = { startDeterministicExecution: async (_runId, stateVersion, task) => { calls.push(["start", task.workflowStageIndex]); return { status: "waiting-for-tool", stateVersion: stateVersion + 1 }; }, completeCandidateGenerationExecution: async (_runId, stateVersion, result) => { calls.push(["complete", stateVersion, result.candidateId, result.modelCallId]); return { ...detail, run: { ...detail.run, status: "waiting-for-researcher" } }; }, failDeterministicExecution: async () => { calls.push(["fail"]); } };
  let generatedContext;
  let candidateInput;
  const result = await generateRunExperimentDesign("RUN-1", { hypothesisId: "HYP-1", reason: "Generate a bounded design.", idempotencyKey: "design-1", researcherConfirmed: true }, { getRun: async () => detail, getRuntime: async () => ({ ready: true, profile: { profileId: "provider", version: 3 }, deployment: { id: "DEP-1" } }), loadState: async () => ({ hypotheses: [{ id: "HYP-1", title: "Ligand effect", statement: "Ligand identity changes yield.", confidence: 0.7, status: "active" }] }), getBrief: async () => ({ briefId: "BRF-1", briefVersion: 1, projectId: "PRJ-1", researchMode: "reaction-optimization", objective: "Optimize yield.", scope: ["Suzuki"], successCriteria: ["higher yield"], safetyBoundaries: ["researcher execution"], informationCutoff: "2026-08-30T00:00:00.000Z" }), persistContext: async (manifest) => ({ ...manifest, id: "CTX-1" }), generate: async (input) => { generatedContext = input.context; return { output: modelOutput, ledger: { id: "MCL-1" } }; }, createCandidate: async (input) => { candidateInput = input; return { candidate: { id: "CAN-1", currentVersion: { id: "CAV-1", content: input.content } }, approval: { id: "SCA-1" }, created: true }; }, sessionStore });
  assert.equal(result.run.status, "waiting-for-researcher");
  assert.equal(generatedContext.experimentDesign.hypothesis.id, "HYP-1");
  assert.equal(candidateInput.content.executionAuthority, "researcher-only");
  assert.equal(candidateInput.content.formalRecordWritten, false);
  assert.deepEqual(candidateInput.sourceSpanIds, sourceIds);
  assert.deepEqual(calls, [["start", 4], ["complete", 2, "CAN-1", "MCL-1"]]);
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
