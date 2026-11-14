import crypto from "node:crypto";

const clamp = (value, min = 0, max = 1) => Math.min(max, Math.max(min, value));

export function makeId(prefix) {
  return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
}

export function computeCandidateScore(factors) {
  const weights = {
    informationGain: 0.3,
    feasibility: 0.2,
    novelty: 0.15,
    evidenceStrength: 0.15,
    safety: 0.15,
    costEfficiency: 0.05
  };

  return Math.round(
    Object.entries(weights).reduce(
      (sum, [key, weight]) => sum + clamp(Number(factors[key] ?? 0), 0, 100) * weight,
      0
    )
  );
}

function nextTimestamp(state) {
  const serial = (state.meta?.eventSerial ?? 0) + 1;
  const previous = Date.parse(state.meta?.lastTimestamp || "") || 0;
  const timestamp = new Date(Math.max(Date.now(), previous + 1)).toISOString();
  state.meta = { ...(state.meta ?? {}), eventSerial: serial, lastTimestamp: timestamp };
  return timestamp;
}

function appendEvent(state, event) {
  state.events.push({
    id: makeId("EVT"),
    cycle: state.project.cycle,
    timestamp: nextTimestamp(state),
    ...event
  });
}

function failureCount(state) {
  return state.evidence.filter((item) => item.type === "failure").length;
}

function successCount(state) {
  return state.evidence.filter((item) => item.type === "success").length;
}

function candidateTemplates(state) {
  if(state.hypotheses.some(h=>h.status!=='retired'&&h.confidence==null))throw new Error('Legacy confidence-ranked templates cannot rank unassessed hypotheses. Use a question-specific experiment proposal.');
  const hypotheses = state.hypotheses
    .filter((hypothesis) => hypothesis.status !== "retired")
    .sort((a, b) => b.confidence - a.confidence);
  const strongest = hypotheses[0];
  const uncertain = [...hypotheses].sort(
    (a, b) => Math.abs(a.confidence - 0.5) - Math.abs(b.confidence - 0.5)
  )[0];
  const failures = failureCount(state);
  const successes = successCount(state);
  const cycle = state.project.cycle;

  return [
    {
      name: `Hypothesis Discrimination Experiment ${cycle}A`,
      category: "hypothesis-discrimination",
      hypothesisId: uncertain.id,
      rationale: `Create a minimal control around "${uncertain.title}" so competing hypotheses predict outcomes in opposite directions.`,
      expectedOutcome: "A monotonic change in the target signal with the key variable supports the hypothesis; otherwise, its confidence decreases.",
      differentiates: [uncertain.id, strongest.id],
      factors: {
        informationGain: 88,
        feasibility: 82,
        novelty: 61 + Math.min(failures * 3, 15),
        evidenceStrength: 72,
        safety: 92,
        costEfficiency: 84
      }
    },
    {
      name: failures > successes
        ? `Failure Pathway Counterfactual ${cycle}B`
        : `Evidence Replication Experiment ${cycle}B`,
      category: failures > successes ? "failure-inversion" : "replication",
      hypothesisId: strongest.id,
      rationale:
        failures > successes
          ? "Failure evidence exceeds success evidence. Preserve the primary substrate relationship and change one suspected control variable to test whether the failure comes from the reaction pathway or the condition combination."
          : "Current evidence favors one leading hypothesis. Repeat the key observation under independent conditions to avoid overinterpreting a single success.",
      expectedOutcome: "Obtain a result that confirms either the failure boundary or the reproducibility of the key observation.",
      differentiates: [strongest.id],
      factors: {
        informationGain: failures > successes ? 84 : 69,
        feasibility: 88,
        novelty: failures > successes ? 72 : 48,
        evidenceStrength: 77,
        safety: 90,
        costEfficiency: 86
      }
    },
    {
      name: `Transfer Boundary Experiment ${cycle}C`,
      category: "boundary-transfer",
      hypothesisId: strongest.id,
      rationale: `Change one substrate class while preserving the key structural relationship in "${strongest.title}" to test whether the conclusion extends beyond the current local conditions.`,
      expectedOutcome: "Establish the applicability boundary of the leading hypothesis and identify the earliest structural change that causes failure.",
      differentiates: [strongest.id],
      factors: {
        informationGain: 76,
        feasibility: 71,
        novelty: 86,
        evidenceStrength: 66,
        safety: 88,
        costEfficiency: 70
      }
    }
  ];
}

export function generateCandidates(state) {
  const next = structuredClone(state);
  const templates = candidateTemplates(next);
  const created = templates.map((template) => {
    const createdAt = nextTimestamp(next);
    const candidate = {
      id: makeId("CAN"),
      cycle: next.project.cycle,
      status: "proposed",
      createdAt,
      informationCutoff: createdAt,
      modelingDatasetSnapshotId: null,
      modelRunId: null,
      sources: next.evidence
        .filter((item) => ["literature", "success", "failure"].includes(item.type))
        .slice(-3)
        .map((item) => item.id),
      ...template
    };
    candidate.score = computeCandidateScore(candidate.factors);
    return candidate;
  });

  next.candidates.push(...created);
  appendEvent(next, {
    type: "candidate-generation",
    title: `Cycle ${next.project.cycle} candidates generated`,
    detail: `The system generated ${created.length} experiment candidates from ${next.evidence.length} evidence records and ${next.hypotheses.length} competing hypotheses.`
  });
  return next;
}

export function approveCandidate(state, candidateId) {
  const next = structuredClone(state);
  const candidate = next.candidates.find((item) => item.id === candidateId);
  if (!candidate) throw new Error("Candidate not found");
  if (candidate.status !== "proposed") throw new Error("Candidate is not awaiting review");

  const alreadySelected = next.experiments.some(
    (item) => item.cycle === candidate.cycle && item.status === "awaiting-result"
  );
  if (alreadySelected) throw new Error("This cycle already has an approved experiment");

  candidate.status = "approved";
  candidate.reviewedAt = nextTimestamp(next);
  next.candidates
    .filter((item) => item.id !== candidateId && item.cycle === candidate.cycle && item.status === "proposed")
    .forEach((item) => {
      item.status = "deferred";
      item.reviewedAt = candidate.reviewedAt;
      item.reviewReason = `${candidate.name} was prioritized for this cycle`;
    });
  const experiment = {
    id: makeId("EXP"),
    candidateId,
    hypothesisId: candidate.hypothesisId,
    cycle: next.project.cycle,
    status: "awaiting-result",
    approvedAt: candidate.reviewedAt,
    informationCutoff: candidate.informationCutoff || candidate.createdAt,
    modelingDatasetSnapshotId: candidate.modelingDatasetSnapshotId || null,
    modelRunId: candidate.modelRunId || null,
    protocol: {
      confidentiality: "masked-sandbox",
      changedVariable: candidate.category,
      fixedVariables: ["substrate scaffold", "analytical method", "safety threshold"],
      note: "This demonstration protocol describes research variables only and does not include executable experimental parameters."
    }
  };
  next.experiments.push(experiment);
  appendEvent(next, {
    type: "human-approval",
    title: "Researcher approved a candidate experiment",
    detail: `${candidate.name} entered the awaiting-results queue. Researcher approval was recorded.`
  });
  return next;
}

export function registerApprovedProposalExperiment(state, {
  candidateId,
  experimentId,
  hypothesisId,
  proposalCandidateId,
  proposalCandidateVersionId,
  proposal,
  designRunId = null,
  replicateIndex = null
}) {
  const next = structuredClone(state);
  if (next.candidates.some((candidate) => candidate.id === candidateId)
      || next.experiments.some((experiment) => experiment.id === experimentId)) {
    throw new Error("Proposal Experiment identity already exists");
  }
  const hypothesis = next.hypotheses.find((item) => item.id === hypothesisId && item.status !== "retired");
  if (!hypothesis) throw new Error("Approved Proposal requires an active formal Hypothesis");
  if (proposal?.executionAuthority !== "researcher-only" || proposal?.formalRecordWritten !== false) {
    throw new Error("Proposal cannot create an Experiment plan with autonomous execution authority");
  }
  const structured=proposal.proposalVersion==='experiment-proposal-v2';
  let designRun=null;
  if(structured){
    if(proposal.scope!=='project'||proposal.projectId!==state.project.id||!Array.isArray(proposal.hypothesisBindings)||!proposal.hypothesisBindings.some(h=>h.id===hypothesisId))throw new Error('Project Proposal scope does not match this experiment');
    for(const h of proposal.hypothesisBindings)if(!state.hypotheses.some(current=>current.id===h.id&&current.status!=='retired'&&current.currentVersion===h.version))throw new Error('Project Proposal hypothesis version changed');
    designRun=proposal.experiment.design.runs.find(r=>r.id===designRunId);
    if(!designRun||!Number.isInteger(replicateIndex)||replicateIndex<1||replicateIndex>designRun.replicates)throw new Error('Experiment requires an exact approved run and replicate');
  }
  const createdAt = nextTimestamp(next);
  const candidate = {
    id: candidateId,
    cycle: next.project.cycle,
    status: "approved",
    createdAt,
    reviewedAt: createdAt,
    informationCutoff: createdAt,
    modelingDatasetSnapshotId: null,
    modelRunId: null,
    sources: structured?[...proposal.sourceRecordIds]:[...new Set([...(hypothesis.supportingEvidence || []), ...(hypothesis.opposingEvidence || [])])],
    name: structured?`${proposal.objective} · ${designRun.id} / ${replicateIndex}`:proposal.objective,
    category: structured?'v3-workspace-proposal':"v2-agent-proposal",
    hypothesisId,
    rationale: proposal.rationale,
    expectedOutcome: structured?proposal.experiment.decisionCriteria.map(c=>c.observation).join('; '):proposal.experiment.expectedOutcome,
    differentiates: structured?proposal.hypothesisBindings.map(h=>h.id):[hypothesisId],
    factors: structured?{}:{ informationGain: 0, feasibility: 0, novelty: 0, evidenceStrength: 0, safety: 0, costEfficiency: 0 },
    score: structured?null:0,
    provenance: { proposalCandidateId, proposalCandidateVersionId, proposalHash: proposal.proposalHash }
  };
  const experiment = {
    id: experimentId,
    candidateId,
    hypothesisId,
    cycle: next.project.cycle,
    status: "awaiting-result",
    approvedAt: createdAt,
    informationCutoff: createdAt,
    modelingDatasetSnapshotId: null,
    modelRunId: null,
    protocol: structured?{
      confidentiality:'private-project',designStrategy:proposal.experiment.strategy,designRun:structuredClone(designRun),replicateIndex,hypothesisBindings:structuredClone(proposal.hypothesisBindings),fixedConditions:proposal.experiment.design.fixedConditions,randomization:proposal.experiment.design.randomization,blocking:proposal.experiment.design.blocking,controls:proposal.experiment.controls,metrics:proposal.experiment.metrics,decisionCriteria:proposal.experiment.decisionCriteria,safetyBoundaries:proposal.experiment.safetyBoundaries,stopConditions:proposal.experiment.stopConditions,executionAuthority:'researcher-only',proposalCandidateId,proposalCandidateVersionId,proposalHash:proposal.proposalHash
    }:{
      confidentiality: "private-project",
      changedVariable: proposal.experiment.change.variable,
      baselineValue: proposal.experiment.change.baselineValue,
      testValue: proposal.experiment.change.testValue,
      fixedVariables: proposal.experiment.fixedVariables,
      controls: proposal.experiment.controls,
      measurement: proposal.experiment.measurement,
      expectedOutcome: proposal.experiment.expectedOutcome,
      falsifyingOutcome: proposal.experiment.falsifyingOutcome,
      safetyBoundaries: proposal.safetyBoundaries,
      stopConditions: proposal.stopConditions,
      executionAuthority: "researcher-only",
      proposalCandidateId,
      proposalCandidateVersionId,
      proposalHash: proposal.proposalHash
    }
  };
  next.candidates.push(candidate);
  next.experiments.push(experiment);
  appendEvent(next, {
    type: "human-approval",
    title: structured?'Approved project experiment group entered the result queue':"Approved V2 Proposal entered the result queue",
    detail: `${proposal.objective} is awaiting a researcher-recorded result. ChemMind execution authority remains disabled.`
  });
  return next;
}

export function rejectCandidate(state, candidateId, reason = "Deferred by the researcher") {
  const next = structuredClone(state);
  const candidate = next.candidates.find((item) => item.id === candidateId);
  if (!candidate) throw new Error("Candidate not found");
  if (candidate.status !== "proposed") throw new Error("Candidate is not awaiting review");
  candidate.status = "rejected";
  candidate.reviewReason = reason;
  candidate.reviewedAt = nextTimestamp(next);
  appendEvent(next, {
    type: "human-rejection",
    title: "Researcher deferred a candidate experiment",
    detail: `${candidate.name} did not enter the execution queue. Reason: ${reason}`
  });
  return next;
}

function updateHypothesis(hypothesis, outcome) {
  if(outcome==='inconclusive')return;
  if(hypothesis.confidence==null){
    if(outcome==='contradicted')hypothesis.status='weakened';
    return;
  }
  const deltas = {
    supported: 0.12,
    contradicted: -0.14,
    inconclusive: -0.02
  };
  hypothesis.confidence = Number(clamp(hypothesis.confidence + deltas[outcome]).toFixed(2));
  hypothesis.status =
    hypothesis.confidence >= 0.72
      ? "leading"
      : hypothesis.confidence <= 0.3
        ? "weakened"
        : "active";
}

export function recordExperimentResult(state, experimentId, payload, identity = {}) {
  const next = structuredClone(state);
  const experiment = next.experiments.find((item) => item.id === experimentId);
  if (!experiment) throw new Error("Experiment not found");
  if (experiment.status !== "awaiting-result") {
    if (experiment.result?.submissionKey === payload.submissionKey) return next;
    const error = new Error("This experiment already has a different confirmed result");
    error.code = "EXPERIMENT_RESULT_CONFLICT";
    throw error;
  }

  const candidate = next.candidates.find((item) => item.id === experiment.candidateId);
  if (!candidate) throw new Error("Experiment candidate not found");
  const hypothesis = next.hypotheses.find((item) => item.id === candidate.hypothesisId);
  if (!hypothesis) throw new Error("Target hypothesis not found");
  const completedAt = identity.completedAt || nextTimestamp(next);
  const resultId = identity.resultId || makeId("RES");
  const evidenceId = identity.evidenceId || makeId("EVD");
  const reactionId = identity.reactionId || makeId("RXN");

  experiment.status = "completed";
  experiment.completedAt = completedAt;
  experiment.result = {
    id: resultId,
    submissionKey: payload.submissionKey,
    hypothesisOutcome: payload.hypothesisOutcome,
    reactionOutcome: payload.reaction.outcome,
    evidenceId,
    reactionId,
    observedAt: payload.reaction.observedAt,
    availableToSystemAt: payload.reaction.availableToSystemAt,
    evidenceConfidence: payload.evidenceConfidence,
    summary: payload.summary,
    informationCutoff: experiment.informationCutoff || candidate.informationCutoff || candidate.createdAt,
    modelingDatasetSnapshotId: experiment.modelingDatasetSnapshotId || null,
    modelRunId: experiment.modelRunId || null,
    researcherConfirmed: payload.researcherConfirmed
  };
  candidate.status = "completed";
  updateHypothesis(hypothesis, payload.hypothesisOutcome);

  const evidenceType = {
    success: "success",
    failure: "failure",
    inconclusive: "observation",
    unknown: "unknown"
  }[payload.reaction.outcome];
  const evidence = {
    id: evidenceId,
    cycle: next.project.cycle,
    type: evidenceType,
    title: `Experiment result: ${candidate.name}`,
    summary: payload.summary,
    source: candidate.name,
    sourceType: "experiment",
    sourceTitle: candidate.name,
    sourceLocator: experiment.id,
    evidenceBasis: "observed",
    provenance: {
      experimentResultId: resultId,
      experimentId: experiment.id,
      candidateId: candidate.id,
      hypothesisId: hypothesis.id,
      reactionId,
      informationCutoff: experiment.result.informationCutoff,
      modelingDatasetSnapshotId: experiment.result.modelingDatasetSnapshotId,
      modelRunId: experiment.result.modelRunId,
      researcherConfirmed: true
    },
    confidence: payload.evidenceConfidence,
    immutable: true,
    observedAt: payload.reaction.observedAt,
    recordedAt: completedAt,
    availableToSystemAt: payload.reaction.availableToSystemAt,
    linkedHypotheses: [hypothesis.id]
  };
  next.evidence.push(evidence);
  if (payload.hypothesisOutcome === "supported") hypothesis.supportingEvidence.push(evidence.id);
  if (payload.hypothesisOutcome === "contradicted") hypothesis.opposingEvidence.push(evidence.id);
  hypothesis.lastUpdated = completedAt;

  appendEvent(next, {
    type: "experiment-feedback-recorded",
    title: "Experiment result entered the research feedback loop",
    detail: `${candidate.name} created one Evidence record and one structured Reaction. Its effect on ${hypothesis.title} was recorded as ${payload.hypothesisOutcome}.`,
    entityType: "experiment-result",
    entityId: resultId,
    actorType: "researcher",
    payload: {
      experimentId: experiment.id,
      candidateId: candidate.id,
      evidenceId,
      reactionId,
      hypothesisId: hypothesis.id,
      hypothesisOutcome: payload.hypothesisOutcome,
      reactionOutcome: payload.reaction.outcome,
      informationCutoff: experiment.result.informationCutoff,
      modelingDatasetSnapshotId: experiment.result.modelingDatasetSnapshotId,
      modelRunId: experiment.result.modelRunId,
      researcherConfirmed: true
    }
  });

  next.project.cycle += 1;
  return next;
}

export function stateMetrics(state) {
  const completed = state.experiments.filter((item) => item.status === "completed");
  const supported = completed.filter(
    (item) => (item.result?.hypothesisOutcome || item.result?.outcome) === "supported"
  ).length;
  return {
    evidenceCount: state.evidence.length,
    failureCount: failureCount(state),
    hypothesisCount: state.hypotheses.length,
    reactionCount: state.reactions?.length || 0,
    openCandidateCount: state.candidates.filter((item) => item.status === "proposed").length,
    awaitingResultCount: state.experiments.filter((item) => item.status === "awaiting-result").length,
    completedExperimentCount: completed.length,
    supportedRate: completed.length ? Math.round((supported / completed.length) * 100) : 0
  };
}

export function publicState(state) {
  return { ...structuredClone(state), metrics: stateMetrics(state) };
}
