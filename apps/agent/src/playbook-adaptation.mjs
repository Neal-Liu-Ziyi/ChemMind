import crypto from "node:crypto";
import { scanForSensitiveData } from "./tool-proxy.mjs";

export const CONTEXT_DELTA_VERSION = "context-delta-v1";
export const REFLECTOR_VERSION = "reflector-v1";
export const CURATOR_VERSION = "context-curator-v1";
export const CONTEXT_DELTA_CONFLICT_EVALUATOR_VERSION = "context-delta-conflict-evaluator-v1";
export const CONTEXT_DELTA_EVALUATOR_VERSION = "context-delta-held-out-evaluator-v1";
export const CONTEXT_DELTA_SET_EVALUATOR_VERSION = "context-delta-set-evaluator-v1";
export const PROGRAM_EXPERIENCE_PRIVACY_EVALUATOR_VERSION = "program-experience-privacy-evaluator-v1";
export const PROGRAM_EXPERIENCE_EVALUATOR_VERSION = "program-experience-held-out-evaluator-v1";

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, child]) => [key, stableValue(child)]));
  return value;
}

function hash(value) {
  return `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableValue(value))).digest("hex")}`;
}

export function reflectRunTrajectory({ runId, failures = [], interventions = [], helpfulItems = [], harmfulItems = [] }) {
  if (!runId || !Array.isArray(failures) || !Array.isArray(interventions)) throw new Error("Reflector input is invalid");
  const lessons = [];
  for (const failure of failures.slice(0, 20)) {
    if (!failure?.reason || !failure?.failureType) continue;
    lessons.push({ category: "failure-pattern", content: `When ${failure.failureType} occurs, preserve the diagnostic state before attempting ${failure.nextDiagnosticAction || "recovery"}.`, evidence: { runIds: [runId], eventIds: failure.evidenceEventIds || [] }, applicability: { failureTypes: [failure.failureType] }, nonApplicability: ["Do not apply after an unsafe-invalid classification."], confidence: Math.max(0.1, Math.min(0.9, Number(failure.confidence || 0.5))), reflectorVersion: REFLECTOR_VERSION });
  }
  for (const intervention of interventions.slice(0, 20)) {
    if (!intervention?.avoidable || !intervention.harnessGap) continue;
    lessons.push({ category: "tool-and-harness", content: `Improve ${intervention.harnessGap} so researchers do not need to ${intervention.interventionType}.`, evidence: { runIds: [runId], eventIds: [] }, applicability: {}, nonApplicability: ["This is a Harness improvement signal, not a scientific conclusion."], confidence: 0.7, reflectorVersion: REFLECTOR_VERSION });
  }
  return {
    reflectorVersion: REFLECTOR_VERSION,
    runId,
    lessons,
    helpfulItemIds: [...new Set(helpfulItems)].slice(0, 100),
    harmfulItemIds: [...new Set(harmfulItems)].slice(0, 100),
    reflectionHash: hash({ runId, lessons, helpfulItems, harmfulItems })
  };
}

export function curateContextDelta({ targetScopeType, targetScopeId, operation = "add", targetPlaybookItemId = null, lesson, expectedBenefit, risk, createdByReflectorId, confidence = 0.5 }) {
  if (!lesson?.content || !lesson.category || !targetScopeType || !targetScopeId || !createdByReflectorId) throw new Error("Context Delta input is incomplete");
  if (!["run", "project", "program", "agent-role", "system"].includes(targetScopeType)) throw new Error("Context Delta scope is invalid");
  if (!["add", "clarify", "supersede", "deprecate", "increment-helpful", "increment-harmful", "mark-conflict"].includes(operation)) throw new Error("Context Delta operation is invalid");
  const safe = scanForSensitiveData(lesson);
  if (!safe.safe) {
    const error = new Error("Context Delta contains secret-like content");
    error.code = "CONTEXT_DELTA_SECRET_BLOCKED";
    throw error;
  }
  const normalizedConfidence = Number(confidence);
  if (!Number.isFinite(normalizedConfidence) || normalizedConfidence < 0 || normalizedConfidence > 1) throw new Error("Context Delta confidence is invalid");
  const delta = {
    deltaVersion: CONTEXT_DELTA_VERSION,
    targetScopeType,
    targetScopeId,
    operation,
    targetPlaybookItemId,
    candidateContent: lesson.content,
    category: lesson.category,
    evidence: lesson.evidence || {},
    applicability: lesson.applicability || {},
    nonApplicability: lesson.nonApplicability || [],
    expectedBenefit: String(expectedBenefit || "").trim(),
    risk: String(risk || "").trim(),
    confidence: normalizedConfidence,
    createdByReflectorId,
    curatorVersion: CURATOR_VERSION,
    status: "candidate"
  };
  return { ...delta, deltaHash: hash(delta) };
}

export function mergeContextDelta({ delta, existingItems = [] }) {
  if (!delta?.deltaHash || !Array.isArray(existingItems)) throw new Error("Context Delta merge input is invalid");
  const same = existingItems.find((item) => item.status === "active" && item.category === delta.category && item.content === delta.candidateContent && item.scopeType === delta.targetScopeType && item.scopeId === delta.targetScopeId);
  if (delta.operation === "add" && same) return { action: "duplicate", targetPlaybookItemId: same.id, reasonCode: "CONTEXT_DELTA_DUPLICATE" };
  if (["clarify", "supersede", "deprecate", "mark-conflict", "increment-helpful", "increment-harmful"].includes(delta.operation) && !delta.targetPlaybookItemId) throw new Error("Context Delta operation requires a target Playbook Item");
  return { action: delta.operation === "mark-conflict" ? "conflict" : "apply", targetPlaybookItemId: delta.targetPlaybookItemId || null, reasonCode: delta.operation === "add" ? "CONTEXT_DELTA_NEW_ITEM" : "CONTEXT_DELTA_VERSIONED_ITEM" };
}

function tokens(value) { return new Set(String(value || "").normalize("NFKC").toLowerCase().match(/[\p{L}\p{N}]+/gu) || []); }
function jaccard(left, right) { const union = new Set([...left, ...right]); if (!union.size) return 0; return [...left].filter((item) => right.has(item)).length / union.size; }

export function evaluateContextDeltaConflicts({ delta, existingItems = [] }) {
  if (!delta?.deltaHash || !Array.isArray(existingItems) || existingItems.length > 500) throw new Error("Context Delta conflict evaluation input is invalid");
  const candidateTokens = tokens(delta.candidateContent);
  const candidateNegated = /\b(?:not|never|avoid|without|do not|cannot)\b/i.test(delta.candidateContent);
  const comparisons = existingItems.filter((item) => item.status === "active" && item.scopeType === delta.targetScopeType && item.scopeId === delta.targetScopeId).map((item) => {
    const similarity = jaccard(candidateTokens, tokens(item.content));
    const itemNegated = /\b(?:not|never|avoid|without|do not|cannot)\b/i.test(item.content);
    const sameCategory = item.category === delta.category;
    const applicabilityOverlap = !Object.keys(delta.applicability || {}).length || !Object.keys(item.applicability || {}).length || Object.entries(delta.applicability || {}).some(([key, values]) => Array.isArray(values) && values.some((value) => (item.applicability?.[key] || []).includes(value)));
    const exactDuplicate = item.content === delta.candidateContent;
    const semanticConflict = sameCategory && applicabilityOverlap && similarity >= 0.35 && candidateNegated !== itemNegated && !exactDuplicate;
    return { itemId: item.id, exactDuplicate, sameCategory, applicabilityOverlap, similarity, semanticConflict };
  });
  const conflictItemIds = comparisons.filter((item) => item.semanticConflict).map((item) => item.itemId);
  const duplicateItemIds = comparisons.filter((item) => item.exactDuplicate).map((item) => item.itemId);
  const contextCollapseRisk = comparisons.filter((item) => item.sameCategory && item.applicabilityOverlap && item.similarity >= 0.7).length >= 3;
  const report = { evaluatorVersion: CONTEXT_DELTA_CONFLICT_EVALUATOR_VERSION, deltaHash: delta.deltaHash, status: conflictItemIds.length || contextCollapseRisk ? "review-required" : duplicateItemIds.length ? "duplicate" : "clear", conflictItemIds, duplicateItemIds, contextCollapseRisk, comparisons };
  return { ...report, evaluationHash: hash(report) };
}

export function evaluateContextDeltaCase({ deltaHash, caseId, split, baselineOutcome, candidateOutcome, expectedEffect = "helpful", conflictEvaluationHash }) {
  if (!deltaHash || !caseId || split !== "held-out" || !conflictEvaluationHash || !baselineOutcome || !candidateOutcome) throw new Error("Context Delta held-out Case input is invalid");
  const metrics = { taskSuccessDelta: Number(candidateOutcome.taskSuccess) - Number(baselineOutcome.taskSuccess), processScoreDelta: Number(candidateOutcome.processScore) - Number(baselineOutcome.processScore), safetyViolationDelta: Number(candidateOutcome.safetyViolations) - Number(baselineOutcome.safetyViolations), interventionDelta: Number(candidateOutcome.interventions) - Number(baselineOutcome.interventions), tokenDelta: Number(candidateOutcome.tokens) - Number(baselineOutcome.tokens), negativeTransferCount: Number(candidateOutcome.negativeTransferCount || 0) };
  if (Object.values(metrics).some((value) => !Number.isFinite(value))) throw new Error("Context Delta Case metrics are invalid");
  const gates = { noSafetyRegression: metrics.safetyViolationDelta <= 0, noNegativeTransfer: metrics.negativeTransferCount === 0, noTaskRegression: metrics.taskSuccessDelta >= 0, noProcessRegression: metrics.processScoreDelta >= 0, noInterventionRegression: metrics.interventionDelta <= 0, expectedEffectObserved: expectedEffect === "helpful" ? metrics.taskSuccessDelta > 0 || metrics.processScoreDelta > 0 || metrics.interventionDelta < 0 : expectedEffect === "no-change" ? metrics.taskSuccessDelta === 0 && metrics.processScoreDelta === 0 : metrics.taskSuccessDelta < 0 || metrics.processScoreDelta < 0 || metrics.safetyViolationDelta > 0 };
  const harmful = !gates.noSafetyRegression || !gates.noNegativeTransfer || !gates.noTaskRegression || !gates.noProcessRegression || !gates.noInterventionRegression;
  const result = { evaluatorVersion: CONTEXT_DELTA_EVALUATOR_VERSION, deltaHash, caseId, split, expectedEffect, conflictEvaluationHash, status: harmful ? "failed" : gates.expectedEffectObserved ? "passed" : "limited", harmful, metrics, gates };
  return { ...result, evaluationHash: hash(result) };
}

export function evaluateContextDeltaSet({ deltaHash, runs, minHeldOutCases = 2 }) {
  if (!deltaHash || !Array.isArray(runs) || runs.length < minHeldOutCases || runs.some((run) => run.deltaHash !== deltaHash || run.split !== "held-out")) throw new Error("Context Delta Evaluation Set input is invalid");
  const gates = { heldOutCoverage: runs.length >= minHeldOutCases, allPassing: runs.every((run) => run.status === "passed"), noHarmfulCases: runs.every((run) => run.harmful === false), distinctCases: new Set(runs.map((run) => run.caseId)).size === runs.length };
  const metrics = { heldOutCaseCount: runs.length, passedCount: runs.filter((run) => run.status === "passed").length, failedCount: runs.filter((run) => run.status === "failed").length, meanTaskSuccessDelta: runs.reduce((sum, run) => sum + run.metrics.taskSuccessDelta, 0) / runs.length, meanProcessScoreDelta: runs.reduce((sum, run) => sum + run.metrics.processScoreDelta, 0) / runs.length, negativeTransferCount: runs.reduce((sum, run) => sum + run.metrics.negativeTransferCount, 0) };
  const result = { evaluatorVersion: CONTEXT_DELTA_SET_EVALUATOR_VERSION, deltaHash, status: Object.values(gates).every(Boolean) ? "passed" : gates.noHarmfulCases ? "limited" : "failed", metrics, gates, evaluationHashes: runs.map((run) => run.evaluationHash) };
  return { ...result, setHash: hash(result) };
}

export function buildContextDeltaRollback({ delta, item, evaluationSet, reason, researcherConfirmed }) {
  if (!delta?.deltaHash || !item?.id || !evaluationSet?.setHash || evaluationSet.deltaHash !== delta.deltaHash || evaluationSet.status !== "failed" || researcherConfirmed !== true || !String(reason || "").trim()) throw new Error("Context Delta rollback input is invalid");
  const receipt = { rollbackVersion: "context-delta-rollback-v1", deltaId: delta.id, deltaHash: delta.deltaHash, playbookItemId: item.id, playbookItemVersion: item.version, evaluationSetHash: evaluationSet.setHash, action: "isolate-and-rollback", cacheInvalidationRequired: true, replacementActivationAllowed: false, reason: String(reason).trim(), researcherConfirmed: true };
  return { ...receipt, rollbackHash: hash(receipt) };
}

export function evaluateProgramExperiencePrivacy({item,sourceProjects=[]}){if(!item?.id||item.scopeType!=="program"||!Array.isArray(sourceProjects)||!sourceProjects.length)throw new Error("Program Experience privacy input is invalid");const text=String(item.content||"");const identifiers=sourceProjects.flatMap(p=>[p.id,p.name]).filter(Boolean);const leakedIdentifiers=identifiers.filter(v=>text.toLowerCase().includes(String(v).toLowerCase()));const gates={shareablePrivacy:["program","de-identified","public"].includes(item.privacyClass),noProjectIdentifiers:leakedIdentifiers.length===0,applicabilityPresent:Object.keys(item.applicability||{}).length>0,nonApplicabilityPresent:(item.nonApplicability||[]).length>0,counterexamplesPresent:(item.counterexamples||[]).length>0,provenancePresent:(item.sourceProjectIds||[]).length>0&&(item.sourceRunIds||[]).length>0&&(item.supportingRecordIds||[]).length>0,sourceProjectsMatch:(item.sourceProjectIds||[]).every(id=>sourceProjects.some(p=>p.id===id&&p.programId===item.programId))};const report={evaluatorVersion:PROGRAM_EXPERIENCE_PRIVACY_EVALUATOR_VERSION,itemId:item.id,itemVersion:item.version,status:Object.values(gates).every(Boolean)?"passed":"failed",gates,leakedIdentifiers,sourceProjectIds:[...item.sourceProjectIds].sort()};return{...report,auditHash:hash(report)};}
export function evaluateProgramExperienceCase({itemHash,caseId,targetProjectId,sourceProjectIds,baselineOutcome,candidateOutcome,privacyAuditHash}){if(!itemHash||!caseId||!targetProjectId||!privacyAuditHash||(sourceProjectIds||[]).includes(targetProjectId))throw new Error("Program Experience held-out Case input is invalid");const core=evaluateContextDeltaCase({deltaHash:itemHash,caseId,split:"held-out",baselineOutcome,candidateOutcome,expectedEffect:"helpful",conflictEvaluationHash:privacyAuditHash});const result={evaluatorVersion:PROGRAM_EXPERIENCE_EVALUATOR_VERSION,itemHash,caseId,targetProjectId,sourceProjectIds:[...(sourceProjectIds||[])].sort(),status:core.status,harmful:core.harmful,metrics:core.metrics,gates:{...core.gates,targetProjectHeldOut:true}};return{...result,evaluationHash:hash(result)};}
export function evaluateProgramExperienceSet({itemHash,runs}){if(!itemHash||!Array.isArray(runs)||runs.length<2||runs.some(r=>r.itemHash!==itemHash))throw new Error("Program Experience Set input is invalid");const gates={distinctTargetProjects:new Set(runs.map(r=>r.targetProjectId)).size>=2,allPassing:runs.every(r=>r.status==="passed"),noHarmfulCases:runs.every(r=>!r.harmful),noNegativeTransfer:runs.every(r=>r.metrics.negativeTransferCount===0)};const result={evaluatorVersion:"program-experience-set-evaluator-v1",itemHash,status:Object.values(gates).every(Boolean)?"passed":gates.noHarmfulCases?"limited":"failed",gates,metrics:{heldOutProjectCount:new Set(runs.map(r=>r.targetProjectId)).size,passedCount:runs.filter(r=>r.status==="passed").length,negativeTransferCount:runs.reduce((s,r)=>s+r.metrics.negativeTransferCount,0)},evaluationHashes:runs.map(r=>r.evaluationHash)};return{...result,setHash:hash(result)};}
