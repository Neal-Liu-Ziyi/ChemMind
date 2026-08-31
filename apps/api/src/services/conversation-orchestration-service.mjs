import crypto from "node:crypto";
import {
  buildConversationResearchBriefDraft,
  getWorkflowProtocolForResearchMode
} from "@auto-r/agent";
import {
  validateConversationBriefApprovalInput,
  validateConversationPlanDiscoveryInput,
  validateConversationRequestInput,
  validateConversationRetrievalInput,
  validateConversationWorkflowAdvanceInput
} from "@auto-r/contracts/agent";
import { validateResearchBriefInput } from "@auto-r/contracts";
import {
  appendConversationIntakeEvent,
  createProjectConversationIntake,
  getConversationIntakeEventByIdempotency,
  getProjectConversation,
  getResearchIntake
} from "../repositories/conversation-repository.mjs";
import {
  getProjectResearchBrief,
  getResearchProjects,
  saveProjectResearchBrief
} from "./research-service.mjs";
import {
  createProjectAgentRun,
  decideAgentApproval,
  planProjectAgentRun,
  retrieveAgentRunLiterature
} from "./agent-runtime-service.mjs";
import { getAgentRun } from "../repositories/agent-runtime-repository.mjs";
import { executeOnlineLiteratureSearch } from "./online-literature-service.mjs";
import { advanceAgentWorkflowUntilGate } from "./workflow-advance-service.mjs";

function runIdForIntake(intake) {
  return [...(intake.events || [])].reverse().find((event) => event.runId)?.runId || null;
}

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => [key, stableValue(child)]));
  return value;
}

const hash = (value) => `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableValue(value))).digest("hex")}`;

function safeError(error) {
  const message = String(error?.message || "The governed operation was blocked.").replace(/\s+/g, " ").slice(0, 1000);
  return { code: String(error?.code || "CONVERSATION_OPERATION_BLOCKED").slice(0, 120), message };
}

function artifactSourceSpanIds(artifact) {
  const direct = Array.isArray(artifact?.sourceSpanIds) ? artifact.sourceSpanIds : [];
  const embedded = Array.isArray(artifact?.content?.sourceSpans)
    ? artifact.content.sourceSpans.map((sourceSpan) => `${sourceSpan.documentId}:p${sourceSpan.pageNumber}`)
    : [];
  return [...new Set([...direct, ...embedded].filter(Boolean))];
}

export async function getProjectConversationState(projectId, dependencies = {}) {
  const conversation = await (dependencies.getConversation || getProjectConversation)(projectId);
  const latestStoredIntake = conversation.intakes.at(-1) || null;
  const latestIntake = latestStoredIntake
    ? { ...latestStoredIntake, latestEvent: latestStoredIntake.latestEvent || latestStoredIntake.events?.at(-1) || null }
    : null;
  const runId = latestIntake ? runIdForIntake(latestIntake) : null;
  const runDetail = runId ? await (dependencies.getRun || getAgentRun)(runId) : null;
  return { conversation, latestIntake, runDetail };
}

export async function submitProjectConversationRequest(projectId, payload, dependencies = {}) {
  const input = validateConversationRequestInput(payload);
  const projects = await (dependencies.getProjects || getResearchProjects)();
  const project = projects.projects.find((item) => item.id === projectId);
  if (!project) throw new Error("Conversation Project not found");
  if (project.status !== "active" || project.privacy === "public-sandbox") throw new Error("Conversation requires an active private Project");
  const intake = buildConversationResearchBriefDraft({ projectName: project.name, request: input.message });
  await (dependencies.createIntake || createProjectConversationIntake)({ projectId, message: input.message, privacy: input.privacy, intake, idempotencyKey: input.idempotencyKey });
  return getProjectConversationState(projectId, dependencies);
}

export async function approveConversationBrief(intakeId, payload, dependencies = {}) {
  const input = validateConversationBriefApprovalInput(payload);
  let intake = await (dependencies.getIntake || getResearchIntake)(intakeId);
  const reviewedBrief = validateResearchBriefInput({ ...input.brief, status: "approved", researcherConfirmed: true });
  if (reviewedBrief.researchMode !== intake.researchMode) throw new Error("Conversation Brief research mode cannot change without a new Intake");
  const reviewedBriefHash = hash(reviewedBrief);
  const runConfigurationHash = hash({ runInstruction: input.runInstruction, harnessLevel: input.harnessLevel, budget: input.budget });
  let briefEvent = intake.events.find((event) => event.eventType === "brief-approved");
  let brief;
  if (briefEvent) {
    if (briefEvent.details?.reviewedBriefHash !== reviewedBriefHash || briefEvent.details?.runConfigurationHash !== runConfigurationHash) throw new Error("Conversation Brief approval replay does not match the original reviewed input");
    const current = await (dependencies.getBrief || getProjectResearchBrief)(intake.projectId);
    brief = current.brief;
    if (!brief || brief.id !== briefEvent.researchBriefId || brief.version !== briefEvent.researchBriefVersion) throw new Error("Conversation Brief replay binding is stale");
  } else {
    const saved = await (dependencies.saveBrief || saveProjectResearchBrief)(intake.projectId, reviewedBrief);
    brief = saved.brief;
    briefEvent = await (dependencies.appendEvent || appendConversationIntakeEvent)({
      intakeId,
      eventType: "brief-approved",
      status: "plan-review",
      researchBriefId: brief.id,
      researchBriefVersion: brief.version,
      summary: "The reviewed Research Brief was approved. A version-bound Run can now be created.",
      details: { draftHash: intake.draftHash, researchMode: brief.researchMode, reviewedBriefHash, runConfigurationHash },
      createdBy: "researcher",
      idempotencyKey: `${input.idempotencyKey}:brief`
    });
    intake = await (dependencies.getIntake || getResearchIntake)(intakeId);
  }
  const protocol = getWorkflowProtocolForResearchMode(brief.researchMode);
  if (!protocol) throw new Error("No active Workflow Protocol is registered for the reviewed Brief mode");
  let runId = runIdForIntake(intake);
  let detail = runId ? await (dependencies.getRun || getAgentRun)(runId) : null;
  if (!detail) {
    detail = await (dependencies.createRun || createProjectAgentRun)(intake.projectId, {
      researchBriefId: brief.id,
      researchBriefVersion: brief.version,
      workflowProtocolId: protocol.protocolId,
      harnessLevel: input.harnessLevel,
      runInstruction: input.runInstruction,
      idempotencyKey: `${input.idempotencyKey}:run`,
      budget: input.budget
    });
    runId = detail.run.id;
    await (dependencies.appendEvent || appendConversationIntakeEvent)({
      intakeId,
      eventType: "run-created",
      status: "plan-review",
      researchBriefId: brief.id,
      researchBriefVersion: brief.version,
      runId,
      summary: "A governed Run was created with the exact approved Brief and Workflow bindings.",
      details: { workflowProtocolId: protocol.protocolId, workflowProtocolVersion: protocol.version, harnessLevel: input.harnessLevel },
      createdBy: "harness",
      idempotencyKey: `${input.idempotencyKey}:run-event`
    });
  }
  if (!(detail.artifacts || []).some((artifact) => artifact.artifactType === "task-plan")) {
    detail = await (dependencies.planRun || planProjectAgentRun)(runId);
  }
  await (dependencies.appendEvent || appendConversationIntakeEvent)({
    intakeId,
    eventType: "plan-created",
    status: "plan-review",
    researchBriefId: brief.id,
    researchBriefVersion: brief.version,
    runId,
    artifactIds: (detail.artifacts || []).filter((artifact) => artifact.artifactType === "task-plan").map((artifact) => artifact.id),
    summary: "The deterministic Task Plan is ready for researcher approval. No Tool, model or network execution has started.",
    details: { runStateVersion: detail.run.stateVersion },
    createdBy: "harness",
    idempotencyKey: `${input.idempotencyKey}:plan-event`
  });
  return getProjectConversationState(intake.projectId, dependencies);
}

export async function decideConversationPlanAndDiscovery(intakeId, payload, dependencies = {}) {
  const input = validateConversationPlanDiscoveryInput(payload);
  const intake = await (dependencies.getIntake || getResearchIntake)(intakeId);
  const getEvent = dependencies.getEvent || getConversationIntakeEventByIdempotency;
  const completedReplay = await getEvent(intakeId, `${input.idempotencyKey}:discovery-completed`);
  if (completedReplay) return getProjectConversationState(intake.projectId, dependencies);
  const blockedReplay = await getEvent(intakeId, `${input.idempotencyKey}:discovery-blocked`);
  if (blockedReplay) return { ...(await getProjectConversationState(intake.projectId, dependencies)), action: { status: "blocked", code: blockedReplay.blockerCode, message: blockedReplay.summary } };
  const runId = runIdForIntake(intake);
  if (!runId) throw new Error("Conversation Run has not been created");
  let detail = await (dependencies.getRun || getAgentRun)(runId);
  const planApproval = detail.approvals.find((approval) => approval.approvalType === "run-plan");
  if (!planApproval) throw new Error("Conversation Run Plan approval is unavailable");
  if (planApproval.status === "pending") {
    detail = await (dependencies.decideApproval || decideAgentApproval)(planApproval.id, { decision: input.decision, reason: input.reason, researcherConfirmed: true });
  } else if ((input.decision === "approved") !== (planApproval.status === "approved")) {
    throw new Error("Conversation Run Plan already has a different terminal decision");
  }
  await (dependencies.appendEvent || appendConversationIntakeEvent)({
    intakeId,
    eventType: input.decision === "approved" ? "plan-approved" : "plan-rejected",
    status: input.decision === "approved" ? "discovery-ready" : "blocked",
    researchBriefId: detail.run.researchBriefId,
    researchBriefVersion: detail.run.researchBriefVersion,
    runId,
    blockerCode: input.decision === "rejected" ? "RESEARCHER_REJECTED_PLAN" : null,
    summary: input.decision === "approved" ? "The researcher approved the Run Plan. Governed retrieval may now start." : "The researcher rejected the Run Plan. No retrieval was started.",
    details: { decision: input.decision },
    createdBy: "researcher",
    idempotencyKey: `${input.idempotencyKey}:plan-decision`
  });
  if (input.decision === "rejected" || !input.startDiscovery) return getProjectConversationState(intake.projectId, dependencies);
  await (dependencies.appendEvent || appendConversationIntakeEvent)({
    intakeId,
    eventType: "discovery-started",
    status: "discovery-ready",
    runId,
    summary: "The confirmed public-safe query was released to the evaluated scholarly discovery boundary.",
    details: { queryHash: hash(input.publicQuery), providers: input.providers, maxResults: input.maxResults, publicQueryConfirmed: true },
    createdBy: "researcher",
    idempotencyKey: `${input.idempotencyKey}:discovery-started`
  });
  try {
    const searchResult = await (dependencies.executeOnline || executeOnlineLiteratureSearch)(runId, {
      expectedRunStateVersion: detail.run.stateVersion,
      query: input.publicQuery,
      queryPrivacy: "public",
      providers: input.providers,
      maxResults: input.maxResults,
      resolveOpenAccess: true,
      reason: input.reason,
      idempotencyKey: `${input.idempotencyKey}:online`,
      researcherConfirmed: true
    });
    const searchId = searchResult.onlineLiteratureSearch?.search?.id || searchResult.onlineLiteratureSearches?.at(-1)?.search?.id || null;
    await (dependencies.appendEvent || appendConversationIntakeEvent)({
      intakeId,
      eventType: "discovery-completed",
      status: "source-review",
      runId,
      onlineSearchId: searchId,
      artifactIds: (searchResult.artifacts || []).filter((artifact) => artifact.content?.findingType === "online-literature-candidates").map((artifact) => artifact.id),
      summary: "Online literature metadata Candidates are ready for researcher review and legal source acquisition.",
      details: { metadataOnly: true, evidenceEligible: false, publicQueryHashOnly: true },
      createdBy: "harness",
      idempotencyKey: `${input.idempotencyKey}:discovery-completed`
    });
    return getProjectConversationState(intake.projectId, dependencies);
  } catch (error) {
    const blocked = safeError(error);
    await (dependencies.appendEvent || appendConversationIntakeEvent)({
      intakeId,
      eventType: "discovery-blocked",
      status: "blocked",
      runId,
      blockerCode: blocked.code,
      summary: `Online literature discovery paused: ${blocked.message}`,
      details: { retryableAfterConfiguration: ["ONLINE_LITERATURE_DISABLED", "ONLINE_LITERATURE_CAPABILITY_NOT_DEPLOYED"].includes(blocked.code) },
      createdBy: "harness",
      idempotencyKey: `${input.idempotencyKey}:discovery-blocked`
    });
    return { ...(await getProjectConversationState(intake.projectId, dependencies)), action: { status: "blocked", ...blocked } };
  }
}

export async function continueConversationLocalRetrieval(intakeId, payload, dependencies = {}) {
  const input = validateConversationRetrievalInput(payload);
  const intake = await (dependencies.getIntake || getResearchIntake)(intakeId);
  const getEvent = dependencies.getEvent || getConversationIntakeEventByIdempotency;
  const completedReplay = await getEvent(intakeId, `${input.idempotencyKey}:completed`);
  if (completedReplay) return getProjectConversationState(intake.projectId, dependencies);
  const blockedReplay = await getEvent(intakeId, `${input.idempotencyKey}:blocked`);
  if (blockedReplay) return { ...(await getProjectConversationState(intake.projectId, dependencies)), action: { status: "blocked", code: blockedReplay.blockerCode, message: blockedReplay.summary } };
  const runId = runIdForIntake(intake);
  if (!runId) throw new Error("Conversation Run has not been created");
  const detail = await (dependencies.getRun || getAgentRun)(runId);
  if (detail.run.verifiedState.planApproved !== true) throw new Error("Conversation local retrieval requires an approved Run Plan");
  if (detail.approvals.some((approval) => approval.status === "pending")) throw new Error("Complete the current source or scientific review before continuing retrieval");
  await (dependencies.appendEvent || appendConversationIntakeEvent)({
    intakeId,
    eventType: "local-retrieval-started",
    status: "local-retrieval-ready",
    runId,
    summary: "The researcher released the reviewed local/Program Sources to bounded Source Span retrieval.",
    details: { maxResults: input.maxResults, modelAssist: input.modelAssist },
    createdBy: "researcher",
    idempotencyKey: `${input.idempotencyKey}:started`
  });
  try {
    const result = await (dependencies.retrieve || retrieveAgentRunLiterature)(runId, { query: input.query, maxResults: input.maxResults, modelAssist: input.modelAssist });
    const existingArtifactIds = new Set((detail.artifacts || []).map((artifact) => artifact.id));
    const newFindings = (result.artifacts || []).filter((artifact) => artifact.artifactType === "finding"
      && !existingArtifactIds.has(artifact.id) && artifactSourceSpanIds(artifact).length);
    const pendingFindingApprovals = (result.approvals || []).filter((approval) => approval.status === "pending"
      && newFindings.some((artifact) => artifact.id === approval.artifactId));
    if (result.run?.status !== "waiting-for-researcher" || newFindings.length !== 1 || pendingFindingApprovals.length !== 1) {
      const error = new Error(result.run?.verifiedState?.executionError || "Local literature retrieval did not create one new source-grounded Finding review");
      error.code = result.run?.verifiedState?.executionErrorCode || "CONVERSATION_RETRIEVAL_NOT_COMPLETED";
      throw error;
    }
    const artifactIds = newFindings.map((artifact) => artifact.id);
    await (dependencies.appendEvent || appendConversationIntakeEvent)({
      intakeId,
      eventType: "local-retrieval-completed",
      status: "scientific-review",
      runId,
      artifactIds,
      summary: "Source-grounded local retrieval completed. The Finding Draft is waiting for researcher review.",
      details: { modelAssist: input.modelAssist, formalRecordWrite: false },
      createdBy: "harness",
      idempotencyKey: `${input.idempotencyKey}:completed`
    });
    return getProjectConversationState(intake.projectId, dependencies);
  } catch (error) {
    const blocked = safeError(error);
    await (dependencies.appendEvent || appendConversationIntakeEvent)({
      intakeId,
      eventType: "local-retrieval-blocked",
      status: "blocked",
      runId,
      blockerCode: blocked.code,
      summary: `Local literature retrieval paused: ${blocked.message}`,
      details: { modelAssist: input.modelAssist },
      createdBy: "harness",
      idempotencyKey: `${input.idempotencyKey}:blocked`
    });
    return { ...(await getProjectConversationState(intake.projectId, dependencies)), action: { status: "blocked", ...blocked } };
  }
}

export async function advanceConversationWorkflow(intakeId, payload, dependencies = {}) {
  const input = validateConversationWorkflowAdvanceInput(payload);
  const intake = await (dependencies.getIntake || getResearchIntake)(intakeId);
  const replay = await (dependencies.getEvent || getConversationIntakeEventByIdempotency)(intakeId, `${input.idempotencyKey}:event`);
  if (replay) return getProjectConversationState(intake.projectId, dependencies);
  const runId = runIdForIntake(intake);
  if (!runId) throw new Error("Conversation Run has not been created");
  const result = await (dependencies.advance || advanceAgentWorkflowUntilGate)(runId, input);
  const workflowEvents = result.events || (result.event ? [result.event] : []);
  const artifactIds = (result.detail?.artifacts || []).map((artifact) => artifact.id);
  await (dependencies.appendEvent || appendConversationIntakeEvent)({
    intakeId,
    eventType: "workflow-advanced",
    status: result.detail?.run?.status === "completed" ? "completed" : "scientific-review",
    runId,
    artifactIds,
    summary: result.detail?.run?.status === "completed"
      ? "The governed scientific Workflow reached its verified terminal state."
      : "One architecture-defined Workflow action completed or stopped at the next researcher gate.",
    details: { workflowEventId: workflowEvents.at(-1)?.id || null, action: workflowEvents.at(-1)?.action || null, workflowEventIds: workflowEvents.map((event) => event.id), actions: workflowEvents.map((event) => event.action), stopAction: result.stop?.action || null, stopReasonCode: result.stop?.reasonCode || null, exhausted: result.exhausted === true },
    createdBy: "harness",
    idempotencyKey: `${input.idempotencyKey}:event`
  });
  return getProjectConversationState(intake.projectId, dependencies);
}
