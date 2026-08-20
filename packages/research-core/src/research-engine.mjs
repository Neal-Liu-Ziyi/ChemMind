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
    const candidate = {
      id: makeId("CAN"),
      cycle: next.project.cycle,
      status: "proposed",
      createdAt: nextTimestamp(next),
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
    cycle: next.project.cycle,
    status: "awaiting-result",
    approvedAt: candidate.reviewedAt,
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

export function recordExperimentResult(state, experimentId, payload) {
  const next = structuredClone(state);
  const experiment = next.experiments.find((item) => item.id === experimentId);
  if (!experiment) throw new Error("Experiment not found");
  if (experiment.status !== "awaiting-result") throw new Error("Experiment already completed");

  const allowed = ["supported", "contradicted", "inconclusive"];
  if (!allowed.includes(payload.outcome)) throw new Error("Invalid outcome");

  const candidate = next.candidates.find((item) => item.id === experiment.candidateId);
  const hypothesis = next.hypotheses.find((item) => item.id === candidate.hypothesisId);
  const observedYield = payload.observedYield === "" || payload.observedYield == null
    ? null
    : clamp(Number(payload.observedYield), 0, 100);

  experiment.status = "completed";
  experiment.completedAt = nextTimestamp(next);
  experiment.result = {
    outcome: payload.outcome,
    observedYield,
    notes: String(payload.notes ?? "").trim() || "No additional notes provided"
  };
  candidate.status = "completed";
  updateHypothesis(hypothesis, payload.outcome);

  const evidenceType = payload.outcome === "supported"
    ? "success"
    : payload.outcome === "contradicted"
      ? "failure"
      : "observation";
  const evidence = {
    id: makeId("EVD"),
    cycle: next.project.cycle,
    type: evidenceType,
    title: `Result for ${candidate.name}`,
    summary: `${experiment.result.notes}${observedYield == null ? "" : `; simulated observed yield ${observedYield}%`}`,
    source: `Experiment record ${experiment.id}`,
    sourceType: "experiment",
    sourceTitle: `Experiment record ${experiment.id}`,
    sourceLocator: experiment.id,
    evidenceBasis: "observed",
    provenance: { experimentId: experiment.id, candidateId: candidate.id },
    confidence: payload.outcome === "inconclusive" ? 0.55 : 0.88,
    immutable: true,
    observedAt: experiment.completedAt,
    recordedAt: experiment.completedAt,
    availableToSystemAt: experiment.completedAt,
    linkedHypotheses: [hypothesis.id]
  };
  next.evidence.push(evidence);
  if (payload.outcome === "supported") hypothesis.supportingEvidence.push(evidence.id);
  if (payload.outcome === "contradicted") hypothesis.opposingEvidence.push(evidence.id);
  hypothesis.lastUpdated = experiment.completedAt;

  appendEvent(next, {
    type: "result-ingestion",
    title: "Experiment result added to the evidence ledger",
    detail: `${candidate.name} was recorded as ${payload.outcome}. Confidence in ${hypothesis.title} was updated to ${Math.round(hypothesis.confidence * 100)}%.`
  });

  next.project.cycle += 1;
  return next;
}

export function stateMetrics(state) {
  const completed = state.experiments.filter((item) => item.status === "completed");
  const supported = completed.filter((item) => item.result?.outcome === "supported").length;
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
