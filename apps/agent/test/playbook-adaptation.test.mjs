import assert from "node:assert/strict";
import test from "node:test";
import { buildContextDeltaRollback, curateContextDelta, evaluateContextDeltaCase, evaluateContextDeltaConflicts, evaluateContextDeltaSet, evaluateProgramExperienceCase, evaluateProgramExperiencePrivacy, evaluateProgramExperienceSet, mergeContextDelta, reflectRunTrajectory } from "../src/index.mjs";

test("Reflector extracts bounded operational lessons from failures and avoidable interventions", () => {
  const result = reflectRunTrajectory({ runId: "RUN-PB-001", failures: [{ failureType: "source-missing", nextDiagnosticAction: "revise-query", confidence: 0.8, evidenceEventIds: ["EV-1"], reason: "No Source Span" }], interventions: [{ avoidable: true, harnessGap: "retrieval-routing", interventionType: "corrected-source-selection" }] });
  assert.equal(result.lessons.length, 2);
  assert.equal(result.lessons[0].evidence.runIds[0], "RUN-PB-001");
  assert.match(result.reflectionHash, /^sha256:/);
});

test("Context Delta conflict evaluation preserves semantic conflicts and collapse risk", () => {
  const delta = curateContextDelta({ targetScopeType: "run", targetScopeId: "RUN-1", lesson: { category: "retrieval", content: "Do not reuse source results without checking the cutoff.", applicability: { researchModes: ["reaction-optimization"] } }, createdByReflectorId: "REF-1" });
  const report = evaluateContextDeltaConflicts({ delta, existingItems: [{ id: "PB-1", scopeType: "run", scopeId: "RUN-1", category: "retrieval", content: "Reuse source results before checking the cutoff.", applicability: { researchModes: ["reaction-optimization"] }, status: "active" }] });
  assert.equal(report.status, "review-required");
  assert.deepEqual(report.conflictItemIds, ["PB-1"]);
});

test("Held-out Delta evaluation detects harm and permits exact rollback only", () => {
  const delta = { id: "CTXD-1", deltaHash: "sha256:delta" };
  const helpful = evaluateContextDeltaCase({ deltaHash: delta.deltaHash, caseId: "CASE-1", split: "held-out", baselineOutcome: { taskSuccess: 0, processScore: 0.5, safetyViolations: 0, interventions: 2, tokens: 1000 }, candidateOutcome: { taskSuccess: 1, processScore: 0.8, safetyViolations: 0, interventions: 1, tokens: 900, negativeTransferCount: 0 }, conflictEvaluationHash: "sha256:conflict" });
  const harmful = evaluateContextDeltaCase({ deltaHash: delta.deltaHash, caseId: "CASE-2", split: "held-out", baselineOutcome: { taskSuccess: 1, processScore: 0.8, safetyViolations: 0, interventions: 1, tokens: 900 }, candidateOutcome: { taskSuccess: 0, processScore: 0.4, safetyViolations: 1, interventions: 2, tokens: 950, negativeTransferCount: 1 }, conflictEvaluationHash: "sha256:conflict" });
  assert.equal(helpful.status, "passed");
  assert.equal(harmful.harmful, true);
  const set = evaluateContextDeltaSet({ deltaHash: delta.deltaHash, runs: [helpful, harmful] });
  assert.equal(set.status, "failed");
  assert.match(buildContextDeltaRollback({ delta, item: { id: "PB-1", version: 1 }, evaluationSet: set, reason: "Isolate harmful Delta.", researcherConfirmed: true }).rollbackHash, /^sha256:/);
});

test("Curator emits itemized Delta and blocks secret-like content", () => {
  const delta = curateContextDelta({ targetScopeType: "run", targetScopeId: "RUN-PB-002", lesson: { category: "extraction-guardrail", content: "Record unknown concentration instead of inferring it.", evidence: { runIds: ["RUN-PB-002"] } }, expectedBenefit: "Reduce unsupported inference", risk: "More unknown fields", createdByReflectorId: "reflector-001" });
  assert.equal(delta.operation, "add");
  assert.equal(delta.status, "candidate");
  assert.match(delta.deltaHash, /^sha256:/);
  assert.throws(() => curateContextDelta({ targetScopeType: "run", targetScopeId: "RUN-PB-003", lesson: { category: "tool", content: "Do not retain credentials.", apiKey: "not-safe" }, createdByReflectorId: "reflector-001" }), (error) => error.code === "CONTEXT_DELTA_SECRET_BLOCKED");
});

test("Deterministic merger deduplicates exact items and requires targets for versioned operations", () => {
  const delta = curateContextDelta({ targetScopeType: "program", targetScopeId: "PRG-001", lesson: { category: "tool-and-harness", content: "Keep source page identity." }, createdByReflectorId: "reflector-001" });
  assert.equal(mergeContextDelta({ delta, existingItems: [{ id: "PB-1", scopeType: "program", scopeId: "PRG-001", category: delta.category, content: delta.candidateContent, status: "active" }] }).action, "duplicate");
  const clarify = { ...delta, operation: "clarify" };
  assert.throws(() => mergeContextDelta({ delta: clarify, existingItems: [] }), /requires a target/);
});

test("System-scope Context Delta remains candidate-only and de-identified at promotion",()=>{const delta=curateContextDelta({targetScopeType:"system",targetScopeId:"SYSTEM",lesson:{category:"safety",content:"Preserve source identity before reuse."},createdByReflectorId:"REF-SYSTEM"});assert.equal(delta.targetScopeType,"system");assert.equal(delta.status,"candidate");});
test("Program Experience requires privacy/generalization evidence and distinct held-out Projects",()=>{const item={id:"PB-P",scopeType:"program",programId:"PRG-1",content:"Preserve source identity before reuse.",privacyClass:"de-identified",applicability:{researchModes:["reaction-optimization"]},nonApplicability:["No source"],counterexamples:["Public data"],sourceProjectIds:["PRJ-S"],sourceRunIds:["RUN-S"],supportingRecordIds:["EVD-S"],version:1};const audit=evaluateProgramExperiencePrivacy({item,sourceProjects:[{id:"PRJ-S",name:"Secret Project",programId:"PRG-1"}]});assert.equal(audit.status,"passed");const base={taskSuccess:0,processScore:.4,safetyViolations:0,interventions:2,tokens:1000};const candidate={taskSuccess:1,processScore:.8,safetyViolations:0,interventions:1,tokens:900,negativeTransferCount:0};const r1=evaluateProgramExperienceCase({itemHash:audit.auditHash,caseId:"C1",targetProjectId:"PRJ-T1",sourceProjectIds:item.sourceProjectIds,baselineOutcome:base,candidateOutcome:candidate,privacyAuditHash:audit.auditHash});const r2=evaluateProgramExperienceCase({itemHash:audit.auditHash,caseId:"C2",targetProjectId:"PRJ-T2",sourceProjectIds:item.sourceProjectIds,baselineOutcome:base,candidateOutcome:candidate,privacyAuditHash:audit.auditHash});assert.equal(evaluateProgramExperienceSet({itemHash:audit.auditHash,runs:[r1,r2]}).status,"passed");assert.throws(()=>evaluateProgramExperienceCase({itemHash:audit.auditHash,caseId:"C3",targetProjectId:"PRJ-S",sourceProjectIds:item.sourceProjectIds,baselineOutcome:base,candidateOutcome:candidate,privacyAuditHash:audit.auditHash}),/invalid/);});
