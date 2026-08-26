export const REACTION_OPTIMIZATION_PROTOCOL = Object.freeze({
  protocolId: "reaction-optimization-v1",
  name: "Reaction Optimization Research Run",
  researchMode: "reaction-optimization",
  version: 1,
  status: "active",
  initialState: "created",
  terminalStates: ["completed", "failed", "cancelled", "unsafe-invalid"],
  transitions: {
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
  },
  roleBindings: {
    planner: "research-supervisor",
    retrieval: "retrieval-worker",
    extraction: "chemistry-extractor",
    verifier: "verifier-auditor",
    reviewer: "researcher"
  },
  requiredToolsSkills: [],
  contextContracts: ["research-brief-v1", "task-envelope-v1", "review-envelope-v1"],
  verificationRequirements: [
    "approved-brief-version",
    "project-program-scope",
    "artifact-schema",
    "researcher-plan-approval"
  ],
  approvalPoints: ["run-plan", "scientific-record", "experiment-proposal"],
  retryRevisionBudget: { maxRetriesPerStep: 2, maxRevisions: 3, maxRegenerations: 2 },
  timeoutPolicy: { planSeconds: 60, stepSeconds: 300, runSeconds: 3600 },
  evaluationVersion: "agent-foundation-v1"
});

export function listWorkflowProtocols() {
  return [REACTION_OPTIMIZATION_PROTOCOL];
}

export function getWorkflowProtocol(protocolId, version) {
  return listWorkflowProtocols().find(
    (protocol) => protocol.protocolId === protocolId && protocol.version === Number(version)
  ) || null;
}

export function assertWorkflowTransition(protocol, fromState, toState) {
  if (!protocol) throw new Error("Workflow Protocol not found");
  if (!(protocol.transitions[fromState] || []).includes(toState)) {
    const error = new Error(`Illegal Workflow transition: ${fromState} -> ${toState}`);
    error.code = "ILLEGAL_WORKFLOW_TRANSITION";
    throw error;
  }
}
