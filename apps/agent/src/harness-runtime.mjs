import crypto from "node:crypto";
import { validateArtifactInput, validateTaskEnvelope } from "@auto-r/contracts/agent";
import { assertWorkflowTransition, getWorkflowProtocol } from "./workflow-protocols.mjs";

const makeId = (prefix) => `${prefix}-${crypto.randomUUID()}`;

function buildPlanStages(brief) {
  const requested = new Set(brief.requested_outputs || []);
  return [
    { id: "literature-review", label: "Literature review", enabled: requested.has("literature-review") },
    { id: "structured-extraction", label: "Structured chemistry extraction", enabled: requested.has("structured-reaction-records") },
    { id: "evidence-drafts", label: "Evidence drafts", enabled: requested.has("evidence-drafts") },
    { id: "hypothesis-drafts", label: "Hypothesis drafts", enabled: requested.has("hypothesis-drafts") },
    { id: "experiment-proposals", label: "Experiment proposals", enabled: requested.has("experiment-proposals") },
    { id: "result-analysis", label: "Result analysis", enabled: requested.has("result-analysis") }
  ].filter((stage) => stage.enabled);
}

export class HarnessRuntime {
  constructor({ sessionStore }) {
    this.sessionStore = sessionStore;
  }

  async planRun(runId) {
    const context = await this.sessionStore.readPlanningContext(runId);
    const protocol = getWorkflowProtocol(context.run.workflowProtocolId, context.run.workflowProtocolVersion);
    assertWorkflowTransition(protocol, context.run.status, "planned");
    assertWorkflowTransition(protocol, "planned", "waiting-for-researcher");

    const stepId = makeId("STEP");
    const artifactId = makeId("ART");
    const approvalRequestId = makeId("APR");
    const taskEnvelope = validateTaskEnvelope({
      runId,
      parentStepId: null,
      workerRole: "research-supervisor",
      objective: "Create a bounded, researcher-reviewable plan from the approved Research Brief.",
      inputRefs: [`${context.brief.brief_id}:v${context.brief.version}`],
      allowedTools: [],
      allowedSources: context.brief.approved_sources,
      informationCutoff: context.brief.information_cutoff,
      budget: {
        maxToolCalls: 0,
        maxTokens: Math.min(3000, context.run.budget.maxTokens),
        maxDurationSeconds: Math.min(60, context.run.budget.maxDurationSeconds)
      },
      outputSchema: "task-plan-v1",
      sideEffectLevel: "draft-only"
    });
    const artifact = validateArtifactInput({
      runId,
      stepId,
      artifactType: "task-plan",
      content: {
        workflowProtocolId: protocol.protocolId,
        workflowProtocolVersion: protocol.version,
        researchMode: context.brief.research_mode,
        title: context.brief.title,
        objective: context.brief.objective,
        runInstruction: context.run.runInstruction,
        stages: buildPlanStages(context.brief),
        scope: context.brief.scope,
        exclusions: context.brief.exclusions,
        successCriteria: context.brief.success_criteria,
        safetyBoundaries: context.brief.safety_boundaries,
        approvedSources: context.brief.approved_sources,
        informationCutoff: new Date(context.brief.information_cutoff).toISOString(),
        executionBoundary: "No model, Tool, Sandbox, or scientific-record write has started."
      },
      sourceSpanIds: [],
      proposedChanges: [],
      riskLevel: "workflow-plan",
      requiredReviewer: "researcher"
    });
    return this.sessionStore.commitPlan(runId, context.run.stateVersion, {
      stepId,
      artifactId,
      approvalRequestId,
      taskEnvelope,
      artifact,
      transitions: [
        { fromState: context.run.status, toState: "planned", reason: "deterministic-plan-created" },
        { fromState: "planned", toState: "waiting-for-researcher", reason: "run-plan-approval-required" }
      ]
    });
  }

  async decideApproval(approvalRequestId, decision) {
    const context = await this.sessionStore.readApprovalContext(approvalRequestId);
    const protocol = getWorkflowProtocol(context.run.workflowProtocolId, context.run.workflowProtocolVersion);
    if (context.approval.approvalType === "scientific-record") {
      if (context.run.status !== "waiting-for-researcher") {
        throw new Error("Finding review requires a Run waiting for researcher review");
      }
      if (decision.decision === "rejected") assertWorkflowTransition(protocol, context.run.status, "blocked");
      return this.sessionStore.commitApprovalDecision(
        approvalRequestId,
        context.run.stateVersion,
        decision,
        decision.decision === "rejected"
          ? { fromState: context.run.status, toState: "blocked", reason: "researcher-rejected-finding-draft" }
          : null
      );
    }
    const nextState = decision.decision === "approved" ? "planned" : "blocked";
    assertWorkflowTransition(protocol, context.run.status, nextState);
    return this.sessionStore.commitApprovalDecision(
      approvalRequestId,
      context.run.stateVersion,
      decision,
      { fromState: context.run.status, toState: nextState, reason: `researcher-${decision.decision}-run-plan` }
    );
  }

  async cancelRun(runId, cancellation) {
    const context = await this.sessionStore.readRunContext(runId);
    const protocol = getWorkflowProtocol(context.run.workflowProtocolId, context.run.workflowProtocolVersion);
    assertWorkflowTransition(protocol, context.run.status, "cancelled");
    return this.sessionStore.commitCancellation(runId, context.run.stateVersion, cancellation, {
      fromState: context.run.status,
      toState: "cancelled",
      reason: "researcher-cancelled"
    });
  }
}
