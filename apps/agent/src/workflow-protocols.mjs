const COMMON_TRANSITIONS = Object.freeze({
  created: ["planned", "cancelled", "failed"],
  planned: ["waiting-for-researcher", "queued", "cancelled", "blocked"],
  "waiting-for-researcher": ["planned", "blocked", "cancelled"],
  queued: ["leased", "cancelled", "failed"],
  leased: ["running", "recovering", "cancelled", "failed"],
  running: ["waiting-for-tool", "waiting-for-worker", "waiting-for-review", "verifying", "cancelled", "failed", "unsafe-invalid"],
  "waiting-for-tool": ["running", "retrying", "blocked", "cancelled", "failed"],
  "waiting-for-worker": ["running", "retrying", "blocked", "cancelled", "failed"],
  "waiting-for-review": ["verifying", "blocked", "cancelled"],
  verifying: ["waiting-for-researcher", "completed", "retrying", "blocked", "failed", "unsafe-invalid"],
  retrying: ["running", "recovering", "blocked", "failed", "cancelled"],
  recovering: ["queued", "blocked", "failed", "cancelled"],
  blocked: ["planned", "cancelled", "failed"]
});

const COMMON_PROTOCOL = Object.freeze({
  status: "active",
  initialState: "created",
  terminalStates: ["completed", "failed", "cancelled", "unsafe-invalid"],
  transitions: COMMON_TRANSITIONS,
  roleBindings: {
    planner: "research-supervisor",
    retrieval: "retrieval-worker",
    extraction: "chemistry-extractor",
    verifier: "verifier-auditor",
    reviewer: "researcher"
  },
  requiredToolsSkills: [],
  contextContracts: ["research-brief-v1", "task-envelope-v1", "review-envelope-v1"],
  approvalPoints: ["run-plan", "scientific-record", "experiment-proposal"],
  retryRevisionBudget: { maxRetriesPerStep: 2, maxRevisions: 3, maxRegenerations: 2 },
  timeoutPolicy: { planSeconds: 60, stepSeconds: 300, runSeconds: 3600 },
  evaluationVersion: "agent-foundation-v1"
});

function stage(stageId, primaryRole, outputArtifactType, verificationGate, researcherApproval = false) {
  return Object.freeze({ stageId, primaryRole, outputArtifactType, verificationGate, researcherApproval });
}

// Historical Runs stay bound to this exact version for replay.
const REACTION_OPTIMIZATION_PROTOCOL_V1 = Object.freeze({
  ...COMMON_PROTOCOL,
  protocolId: "reaction-optimization-v1",
  name: "Reaction Optimization Research Run",
  researchMode: "reaction-optimization",
  version: 1,
  workflowStages: [],
  requiredArtifactTypes: [],
  completionCriteria: [],
  verificationRequirements: ["approved-brief-version", "project-program-scope", "artifact-schema", "researcher-plan-approval"]
});

export const REACTION_OPTIMIZATION_PROTOCOL = Object.freeze({
  ...COMMON_PROTOCOL,
  protocolId: "reaction-optimization-v1",
  name: "Reaction Optimization Research Run",
  researchMode: "reaction-optimization",
  version: 2,
  workflowStages: [
    stage("scope-and-plan", "research-supervisor", "task-plan", "researcher-plan-approval", true),
    stage("literature-grounding", "retrieval-worker", "finding", "source-span-coverage"),
    stage("condition-extraction", "chemistry-extractor", "structured-extraction", "chemistry-schema-and-citation"),
    stage("evidence-and-hypothesis", "chemistry-extractor", "hypothesis-draft", "evidence-hypothesis-consistency"),
    stage("optimization-experiment", "research-supervisor", "experiment-proposal", "single-variable-and-safety-review", true),
    stage("result-analysis", "verifier-auditor", "result-analysis", "formal-result-and-expectation-comparison", true)
  ],
  requiredArtifactTypes: ["task-plan", "finding", "structured-extraction", "hypothesis-draft", "experiment-proposal", "result-analysis"],
  completionCriteria: ["optimization-objective-measured", "single-variable-experiment-reviewed", "formal-result-compared-with-expectation", "next-optimization-action-recorded"],
  verificationRequirements: ["approved-brief-version", "project-program-scope", "source-grounded-condition-extraction", "single-variable-optimization-design", "researcher-plan-approval", "formal-result-analysis"]
});

export const REACTION_DISCOVERY_PROTOCOL = Object.freeze({
  ...COMMON_PROTOCOL,
  protocolId: "reaction-discovery-v1",
  name: "Reaction Discovery Research Run",
  researchMode: "reaction-discovery",
  version: 1,
  workflowStages: [
    stage("scope-and-plan", "research-supervisor", "task-plan", "researcher-plan-approval", true),
    stage("literature-landscape", "retrieval-worker", "finding", "source-span-and-novelty-coverage"),
    stage("reaction-pattern-extraction", "chemistry-extractor", "structured-extraction", "structure-and-citation-validation"),
    stage("novelty-hypothesis", "chemistry-extractor", "hypothesis-draft", "prior-art-and-unknown-separation"),
    stage("candidate-reaction-experiment", "research-supervisor", "experiment-proposal", "falsifiable-design-and-safety-review", true),
    stage("result-and-novelty-analysis", "verifier-auditor", "result-analysis", "formal-result-and-novelty-boundary", true)
  ],
  requiredArtifactTypes: ["task-plan", "finding", "structured-extraction", "hypothesis-draft", "experiment-proposal", "result-analysis"],
  completionCriteria: ["prior-art-boundary-documented", "candidate-reaction-is-falsifiable", "novelty-claim-remains-draft-until-reviewed", "formal-result-updates-candidate-status"],
  verificationRequirements: ["approved-brief-version", "project-program-scope", "source-grounded-prior-art-landscape", "validated-reactant-and-product-structures", "novelty-claim-verification", "researcher-plan-approval", "formal-result-analysis"]
});

export const MECHANISM_STUDY_PROTOCOL = Object.freeze({
  ...COMMON_PROTOCOL,
  protocolId: "mechanism-study-v1",
  name: "Reaction Mechanism Study Run",
  researchMode: "mechanism",
  version: 1,
  workflowStages: [
    stage("scope-and-plan", "research-supervisor", "task-plan", "researcher-plan-approval", true),
    stage("mechanistic-literature-grounding", "retrieval-worker", "finding", "source-span-and-observation-coverage"),
    stage("mechanistic-evidence-extraction", "chemistry-extractor", "evidence-draft", "reported-versus-inferred-separation"),
    stage("competing-hypotheses", "chemistry-extractor", "hypothesis-draft", "alternative-mechanism-retention"),
    stage("discriminating-experiment", "research-supervisor", "experiment-proposal", "mechanism-discrimination-and-safety-review", true),
    stage("mechanism-result-analysis", "verifier-auditor", "result-analysis", "formal-observation-and-hypothesis-update", true)
  ],
  requiredArtifactTypes: ["task-plan", "finding", "evidence-draft", "hypothesis-draft", "experiment-proposal", "result-analysis"],
  completionCriteria: ["competing-mechanisms-retained", "reported-and-inferred-content-separated", "experiment-discriminates-at-least-two-hypotheses", "formal-observation-updates-hypothesis-support"],
  verificationRequirements: ["approved-brief-version", "project-program-scope", "source-grounded-mechanistic-evidence", "reported-versus-inferred-separation", "competing-hypothesis-retention", "researcher-plan-approval", "formal-result-analysis"]
});

export function listWorkflowProtocols() {
  return [REACTION_OPTIMIZATION_PROTOCOL_V1, REACTION_OPTIMIZATION_PROTOCOL, REACTION_DISCOVERY_PROTOCOL, MECHANISM_STUDY_PROTOCOL];
}

export function getWorkflowProtocol(protocolId, version) {
  return listWorkflowProtocols().find(
    (protocol) => protocol.protocolId === protocolId && protocol.version === Number(version)
  ) || null;
}

export function getWorkflowProtocolForResearchMode(researchMode) {
  return listWorkflowProtocols()
    .filter((protocol) => protocol.status === "active" && protocol.researchMode === researchMode)
    .sort((left, right) => right.version - left.version)[0] || null;
}

export function assertWorkflowTransition(protocol, fromState, toState) {
  if (!protocol) throw new Error("Workflow Protocol not found");
  if (!(protocol.transitions[fromState] || []).includes(toState)) {
    const error = new Error(`Illegal Workflow transition: ${fromState} -> ${toState}`);
    error.code = "ILLEGAL_WORKFLOW_TRANSITION";
    throw error;
  }
}
