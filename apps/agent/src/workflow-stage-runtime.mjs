export const WORKFLOW_STAGE_STATUSES = Object.freeze([
  "pending",
  "ready",
  "in-progress",
  "waiting-verification",
  "waiting-approval",
  "completed",
  "blocked",
  "cancelled"
]);

const TRANSITIONS = Object.freeze({
  pending: ["ready", "blocked", "cancelled"],
  ready: ["in-progress", "waiting-verification", "waiting-approval", "completed", "blocked", "cancelled"],
  "in-progress": ["waiting-verification", "waiting-approval", "completed", "blocked", "cancelled"],
  "waiting-verification": ["in-progress", "waiting-approval", "completed", "blocked", "cancelled"],
  "waiting-approval": ["in-progress", "completed", "blocked", "cancelled"],
  completed: [],
  blocked: ["ready", "cancelled"],
  cancelled: []
});

export function assertWorkflowStageTransition(fromStatus, toStatus) {
  if (!WORKFLOW_STAGE_STATUSES.includes(fromStatus) || !WORKFLOW_STAGE_STATUSES.includes(toStatus)) {
    const error = new Error("Workflow Stage status is not supported");
    error.code = "WORKFLOW_STAGE_STATUS_INVALID";
    throw error;
  }
  if (!(TRANSITIONS[fromStatus] || []).includes(toStatus)) {
    const error = new Error(`Illegal Workflow Stage transition: ${fromStatus} -> ${toStatus}`);
    error.code = "ILLEGAL_WORKFLOW_STAGE_TRANSITION";
    throw error;
  }
}
