import crypto from "node:crypto";
import {
  buildConversationResearchBriefDraft,
  buildProjectAutopilotPolicy,
  applyVerifiedQueryPlannerOutput,
  buildQueryPlannerContext,
  buildResearchQueryPlan,
  compactPublicSearchQuery,
  getWorkflowProtocolForResearchMode,
  QUERY_PLANNER_MODEL_VERSION,
  queryPlannerOutputSchema,
  verifyQueryPlannerOutput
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
  executeAgenticRetrieval,
  planProjectAgentRun,
  planAgenticRetrieval,
  retrieveAgentRunLiterature
} from "./agent-runtime-service.mjs";
import { generateWithConversationSupervisorModel } from "./model-adapter-service.mjs";
import { getAgentRun } from "../repositories/agent-runtime-repository.mjs";
import { getActiveLiteratureDenseDeployment } from "../repositories/literature-dense-repository.mjs";
import { createProjectAutopilotPolicy } from "../repositories/autopilot-repository.mjs";
import { executeOnlineLiteratureSearch } from "./online-literature-service.mjs";
import { executeWebResearchSearch } from "./web-research-service.mjs";
import { advanceAgentWorkflowUntilGate } from "./workflow-advance-service.mjs";
import { autopilotAcquireAndApproveSources, autopilotRunResearchUntilGate } from "./autopilot-service.mjs";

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

async function buildGovernedResearchQueryPlan({ brief, projectId, dependencies }) {
  const deterministicPlan = buildResearchQueryPlan({ brief });
  const enabled = dependencies.queryPlannerEnabled ?? process.env.AUTO_R_ENABLE_MODEL_ADAPTER === "true";
  if (!enabled) return deterministicPlan;
  try {
    const generated = await (dependencies.generateQueryPlanner || generateWithConversationSupervisorModel)({
      projectId,
      threadId: null,
      routingResearchMode: brief.researchMode,
      operation: "query-planning",
      context: buildQueryPlannerContext({ brief }),
      outputSchema: queryPlannerOutputSchema(),
      maxOutputTokens: 700,
      maxTotalTokens: 8000,
      reasoningEffort: "low",
      metadata: { queryPlanner: QUERY_PLANNER_MODEL_VERSION, projectId }
    }, dependencies.modelAdapter || {});
    const output = generated?.output || generated?.result?.output;
    const verification = verifyQueryPlannerOutput(output, { brief });
    if (verification.status !== "passed") {
      return {
        ...deterministicPlan,
        queryPlanner: {
          status: "deterministic-fallback",
          plannerVersion: QUERY_PLANNER_MODEL_VERSION,
          verifierVersion: verification.verifierVersion,
          verificationHash: verification.verificationHash,
          findings: verification.findings
        },
        planHash: hash({ ...deterministicPlan, queryPlanner: { status: "deterministic-fallback", verificationHash: verification.verificationHash, findings: verification.findings } })
      };
    }
    return applyVerifiedQueryPlannerOutput({
      deterministicPlan,
      output: verification.output,
      verification,
      modelRequestHash: generated?.requestHash || generated?.result?.requestHash || null,
      modelResponseHash: generated?.responseHash || generated?.result?.responseHash || null
    });
  } catch (error) {
    const blocked = safeError(error);
    return {
      ...deterministicPlan,
      queryPlanner: { status: "deterministic-fallback", plannerVersion: QUERY_PLANNER_MODEL_VERSION, reasonCode: blocked.code },
      planHash: hash({ ...deterministicPlan, queryPlanner: { status: "deterministic-fallback", plannerVersion: QUERY_PLANNER_MODEL_VERSION, reasonCode: blocked.code } })
    };
  }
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
  if (project.status !== "active" || project.mode === "public-sandbox") throw new Error("Conversation requires an active private Project");
  const intake = buildConversationResearchBriefDraft({ projectName: project.name, request: input.message });
  await (dependencies.createIntake || createProjectConversationIntake)({ projectId, message: input.message, privacy: input.privacy, intake, idempotencyKey: input.idempotencyKey });
  return getProjectConversationState(projectId, dependencies);
}

export async function approveConversationBrief(intakeId, payload, dependencies = {}) {
  const input = validateConversationBriefApprovalInput(payload);
  let intake = await (dependencies.getIntake || getResearchIntake)(intakeId);
  const reviewedBrief = validateResearchBriefInput({ ...input.brief, status: "approved", researcherConfirmed: true });
  const modeChanged = reviewedBrief.researchMode !== intake.researchMode;
  if (modeChanged && !reviewedBrief.changeReason.trim()) throw new Error("A research mode change requires an explicit change reason");
  const retrievalQueryPlan = await buildGovernedResearchQueryPlan({ brief: reviewedBrief, projectId: intake.projectId, dependencies });
  const reviewedBriefHash = hash(reviewedBrief);
  const runConfigurationHash = hash({ runInstruction: input.runInstruction, harnessLevel: input.harnessLevel, budget: input.budget, retrievalQueryPlanHash: retrievalQueryPlan.planHash });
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
      summary: modeChanged
        ? `The reviewed Research Brief was approved after researcher reclassification from ${intake.researchMode} to ${brief.researchMode}.`
        : "The reviewed Research Brief was approved. A version-bound Run can now be created.",
      details: { draftHash: intake.draftHash, intakeResearchMode: intake.researchMode, researchMode: brief.researchMode, modeChanged, modeChangeReason: modeChanged ? reviewedBrief.changeReason : null, reviewedBriefHash, runConfigurationHash, retrievalQueryPlan },
      createdBy: "researcher",
      idempotencyKey: `${input.idempotencyKey}:brief`
    });
    intake = await (dependencies.getIntake || getResearchIntake)(intakeId);
  }
  const policyDescriptor = buildProjectAutopilotPolicy({ projectId: intake.projectId, programId: intake.programId, researchBriefId: brief.id, researchBriefVersion: brief.version, resourceLimits: reviewedBrief.resourceLimits });
  const autopilotPolicy = await (dependencies.createAutopilotPolicy || createProjectAutopilotPolicy)({ projectId: intake.projectId, programId: intake.programId, researchBriefId: brief.id, researchBriefVersion: brief.version, policyVersion: policyDescriptor.policyVersion, policy: policyDescriptor, policyHash: policyDescriptor.policyHash, reason: "The researcher approved the Brief and its bounded Auto-until-risk-gate operating policy.", idempotencyKey: `${input.idempotencyKey}:autopilot-policy` });
  await (dependencies.appendEvent || appendConversationIntakeEvent)({ intakeId, eventType: "autopilot-policy-confirmed", status: "plan-review", researchBriefId: brief.id, researchBriefVersion: brief.version, summary: "Project Autopilot Policy confirmed. Read-only and Draft-only work may run automatically until the next risk gate.", details: { policyId: autopilotPolicy.id, policyVersion: autopilotPolicy.version, policyHash: autopilotPolicy.policyHash, mode: autopilotPolicy.mode }, createdBy: "researcher", idempotencyKey: `${input.idempotencyKey}:autopilot-event` });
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
  if (input.decision === "approved") {
    const emptySourceApproval = detail.approvals.find((approval) => approval.approvalType === "online-source-selection" && approval.status === "pending");
    const latestSearch = detail.onlineLiteratureSearches?.at(-1);
    if (emptySourceApproval && latestSearch && latestSearch.candidates.length === 0) {
      detail = await (dependencies.decideApproval || decideAgentApproval)(emptySourceApproval.id, {
        decision: "rejected",
        reason: `No scholarly source Candidate was returned. Close the empty review before retrying: ${input.reason}`,
        researcherConfirmed: true
      });
    }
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
    details: { queryHash: hash(input.publicQuery), providers: input.providers, maxResults: input.maxResults, publicQueryConfirmed: true, queryVariantCount: input.queryVariants.length || 1, queryVariantPurposes: input.queryVariants.map((variant) => variant.purpose) },
    createdBy: "researcher",
    idempotencyKey: `${input.idempotencyKey}:discovery-started`
  });
  try {
    const plannedQueryPlan = [...(intake.events || [])].reverse().find((event) => event.eventType === "brief-approved")?.details?.retrievalQueryPlan;
    const plannedVariants = Array.isArray(plannedQueryPlan?.queryCandidates) ? plannedQueryPlan.queryCandidates.map((candidate) => ({ purpose: candidate.purpose, query: candidate.query })) : [];
    const requestedVariants = input.queryVariants.length
      ? input.queryVariants
      : plannedVariants.length && input.publicQuery.trim() === String(plannedVariants[0].query || "").trim()
        ? plannedVariants
        : [{ purpose: "direct-prior-art", query: input.publicQuery }];
    const publicQueryVariants = requestedVariants.length > 1 && input.publicQuery.trim() !== String(requestedVariants[0].query || "").trim()
      ? [{ ...requestedVariants[0], query: input.publicQuery }, ...requestedVariants.slice(1)]
      : requestedVariants;
    let searchResult = await (dependencies.executeOnline || executeOnlineLiteratureSearch)(runId, {
      expectedRunStateVersion: detail.run.stateVersion,
      query: input.publicQuery,
      queryVariants: publicQueryVariants.length > 1 ? publicQueryVariants : [],
      queryPrivacy: "public",
      providers: input.providers,
      maxResults: input.maxResults,
      resolveOpenAccess: true,
      reason: input.reason,
      idempotencyKey: `${input.idempotencyKey}:online`,
      researcherConfirmed: true
    });
    const firstSearch = searchResult.onlineLiteratureSearch;
    const compactQuery = compactPublicSearchQuery(input.publicQuery);
    if (firstSearch?.candidates?.length === 0 && compactQuery && compactQuery !== input.publicQuery.trim()) {
      const currentAfterEmpty = await (dependencies.getRun || getAgentRun)(runId);
      const emptyApproval = (currentAfterEmpty.approvals || []).find((approval) => approval.approvalType === "online-source-selection" && approval.status === "pending");
      if (emptyApproval) {
        const retryDetail = await (dependencies.decideApproval || decideAgentApproval)(emptyApproval.id, {
          decision: "rejected",
          reason: `No scholarly candidates were returned for the initial query. Autopilot is retrying with a compact chemistry-keyword query: ${compactQuery}`,
          researcherConfirmed: true
        });
        await (dependencies.appendEvent || appendConversationIntakeEvent)({
          intakeId,
          eventType: "discovery-retry-started",
          status: "discovery-ready",
          runId,
          summary: "The initial scholarly query returned no candidates. Autopilot started one compact chemistry-keyword retry.",
          details: { initialQueryHash: hash(input.publicQuery), retryQueryHash: hash(compactQuery), retryQuery: compactQuery, boundedRetry: true },
          createdBy: "harness",
          idempotencyKey: `${input.idempotencyKey}:discovery-retry-started`
        });
        searchResult = await (dependencies.executeOnline || executeOnlineLiteratureSearch)(runId, {
          expectedRunStateVersion: retryDetail.run.stateVersion,
          query: compactQuery,
          queryPrivacy: "public",
          providers: input.providers,
          maxResults: input.maxResults,
          resolveOpenAccess: true,
          reason: `Bounded retry after zero candidates from the researcher-approved query: ${input.reason}`,
          idempotencyKey: `${input.idempotencyKey}:online-retry`,
          researcherConfirmed: true
        });
      }
    }
    const effectivePublicQuery = searchResult.onlineLiteratureSearch?.search?.query || input.publicQuery;
    let webResearch = { status: "not-deployed", searchId: null, candidates: [] };
    try {
      const webResult = await (dependencies.executeWeb || executeWebResearchSearch)({ runId, projectId: intake.projectId, query: effectivePublicQuery, maximumResults: input.maxResults, idempotencyKey: `${input.idempotencyKey}:web` });
      webResearch = { status: "completed", searchId: webResult.search.id, candidates: webResult.candidates.map((candidate) => ({ id: candidate.id, rank: candidate.rank, title: candidate.title, url: candidate.url, domain: candidate.domain, snippet: candidate.snippet, promptInjectionDetected: candidate.promptInjectionDetected, candidateHash: candidate.candidateHash, metadataOnly: true })) };
    } catch (error) {
      webResearch = { status: ["WEB_RESEARCH_DEPLOYMENT_REQUIRED", "WEB_RESEARCH_DISABLED"].includes(error?.code) ? "not-deployed" : "failed", searchId: null, candidates: [], errorCode: String(error?.code || "WEB_RESEARCH_UNAVAILABLE") };
    }
    const searchId = searchResult.onlineLiteratureSearch?.search?.id || searchResult.onlineLiteratureSearches?.at(-1)?.search?.id || null;
    await (dependencies.appendEvent || appendConversationIntakeEvent)({
      intakeId,
      eventType: "discovery-completed",
      status: "source-review",
      runId,
      onlineSearchId: searchId,
      artifactIds: (searchResult.artifacts || []).filter((artifact) => artifact.content?.findingType === "online-literature-candidates").map((artifact) => artifact.id),
      summary: "Online literature metadata Candidates are ready for researcher review and legal source acquisition.",
      details: { metadataOnly: true, evidenceEligible: false, publicQueryHashOnly: true, webResearch },
      createdBy: "harness",
      idempotencyKey: `${input.idempotencyKey}:discovery-completed`
    });
    const acquisition = await (dependencies.autopilotAcquire || autopilotAcquireAndApproveSources)({ runId, searchId, reason: "Continue under the researcher-confirmed Project Autopilot Policy.", idempotencyKey: `${input.idempotencyKey}:autopilot-sources` });
    if (acquisition.status === "approved") {
      const queryPlan = [...(intake.events || [])].reverse().find((event) => event.eventType === "brief-approved")?.details?.retrievalQueryPlan;
      const localQuery = String(queryPlan?.localQuery || input.publicQuery).slice(0, 200);
      try {
        const automated = await (dependencies.autopilotRun || autopilotRunResearchUntilGate)({ runId, query: localQuery, maxResults: input.maxResults, reason: "Auto-execute bounded read-only and Draft-only research until the next risk gate.", idempotencyKey: `${input.idempotencyKey}:autopilot-run` });
        const findingArtifactIds = (automated.detail?.artifacts || []).filter((artifact) => artifact.artifactType === "finding").map((artifact) => artifact.id);
        await (dependencies.appendEvent || appendConversationIntakeEvent)({ intakeId, eventType: "local-retrieval-completed", status: "scientific-review", runId, artifactIds: findingArtifactIds, summary: "Autopilot completed source-grounded RAG retrieval and Citation Verification.", details: { policyMode: "auto-until-risk-gate", effectiveChannels: automated.agentic?.fusionVerification?.observedChannels || [], agenticOutcomeId: automated.agentic?.id || automated.agentic?.outcome?.id || null }, createdBy: "harness", idempotencyKey: `${input.idempotencyKey}:autopilot-retrieval-completed` });
        await (dependencies.appendEvent || appendConversationIntakeEvent)({ intakeId, eventType: "workflow-advanced", status: automated.detail?.run?.status === "completed" ? "completed" : "scientific-review", runId, artifactIds: (automated.detail?.artifacts || []).map((artifact) => artifact.id), summary: "Autopilot completed bounded discovery, RAG, extraction and verified Draft work, then stopped at the next risk gate.", details: { policyMode: "auto-until-risk-gate", acquiredSourceCount: acquisition.acquired, stop: automated.stop, agenticOutcomeId: automated.agentic?.id || automated.agentic?.outcome?.id || null }, createdBy: "harness", idempotencyKey: `${input.idempotencyKey}:autopilot-completed` });
        return getProjectConversationState(intake.projectId, dependencies);
      } catch (error) {
        const blocked = safeError(error);
        await (dependencies.appendEvent || appendConversationIntakeEvent)({ intakeId, eventType: "local-retrieval-blocked", status: "blocked", runId, blockerCode: blocked.code, summary: `Autopilot paused: ${blocked.message}`, details: { policyMode: "auto-until-risk-gate", acquiredSourceCount: acquisition.acquired }, createdBy: "harness", idempotencyKey: `${input.idempotencyKey}:autopilot-blocked` });
        return { ...(await getProjectConversationState(intake.projectId, dependencies)), action: { status: "blocked", ...blocked } };
      }
    }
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
    summary: input.retrievalMode === "agentic"
      ? "The researcher released reviewed Sources to bounded Agentic RAG and Source Span retrieval."
      : "The researcher released the reviewed local/Program Sources to bounded Source Span retrieval.",
    details: { maxResults: input.maxResults, modelAssist: input.modelAssist, retrievalMode: input.retrievalMode, requestedChannels: input.allowedChannels, maxRounds: input.maxRounds },
    createdBy: "researcher",
    idempotencyKey: `${input.idempotencyKey}:started`
  });
  try {
    let agentic = null;
    let preferredSourceRefs = [];
    let effectiveChannels = ["lexical"];
    const excludedChannels = [];
    if (input.retrievalMode === "agentic") {
      const structureEligible = /(?:^|\s)(?:SMILES|SMARTS)\s*[:=]\s*[^\s,;]+/i.test(input.query);
      const denseDeployment = input.allowedChannels.includes("dense") ? await (dependencies.getDenseDeployment || getActiveLiteratureDenseDeployment)(detail.run.projectId) : null;
      effectiveChannels = input.allowedChannels.filter((channel) => {
        if (channel === "dense" && !denseDeployment) { excludedChannels.push({ channel, reason: "literature-dense-deployment-required" }); return false; }
        if (channel === "graph" && !(detail.graphNodes || []).length) { excludedChannels.push({ channel, reason: "no-source-grounded-project-graph" }); return false; }
        if (channel === "structure" && !structureEligible) { excludedChannels.push({ channel, reason: "explicit-smiles-or-smarts-required" }); return false; }
        return true;
      });
      if (!effectiveChannels.includes("lexical")) effectiveChannels.unshift("lexical");
      const planned = await (dependencies.planAgentic || planAgenticRetrieval)(runId, {
        agentId: `conversation-retrieval-${intakeId.slice(-12)}`,
        roleId: "retrieval-worker",
        queryText: input.query,
        researchMode: detail.run.researchMode,
        maxWorkers: Math.min(3, effectiveChannels.length),
        maxToolCalls: Math.min(12, Math.max(4, input.maxResults + effectiveChannels.length)),
        maxTokens: Math.min(6000, detail.run.budget?.maxTokens || 6000),
        maxDurationSeconds: Math.min(180, detail.run.budget?.maxDurationSeconds || 180),
        maxRounds: input.maxRounds,
        evidenceCoverageTarget: 1,
        allowedChannels: effectiveChannels,
        reason: input.reason,
        idempotencyKey: `${input.idempotencyKey}:agentic-plan`,
        researcherConfirmed: true
      });
      const planRecord = planned.plan || planned;
      agentic = await (dependencies.executeAgentic || executeAgenticRetrieval)(planRecord.id, { maxResults: input.maxResults, idempotencyKey: `${input.idempotencyKey}:agentic-execution` });
      preferredSourceRefs = [...new Set((agentic.sourceRefs || agentic.outcome?.sourceRefs || []).filter((sourceRef) => /^[^:]+:p[1-9]\d*$/.test(String(sourceRef))))].slice(0, input.maxResults);
    }
    const result = await (dependencies.retrieve || retrieveAgentRunLiterature)(runId, { query: input.query, maxResults: input.maxResults, modelAssist: input.modelAssist, preferredSourceRefs });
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
      details: {
        modelAssist: input.modelAssist,
        formalRecordWrite: false,
        retrievalMode: input.retrievalMode,
        effectiveChannels,
        excludedChannels,
        agenticOutcomeId: agentic?.id || agentic?.outcome?.id || null,
        agenticRoundCount: agentic?.roundCount || agentic?.outcome?.roundCount || 0,
        agenticStopReason: agentic?.stopReason || agentic?.outcome?.stopReason || null,
        fusionAuditId: agentic?.fusionAudit?.id || null,
        fusionVerificationId: agentic?.fusionVerification?.id || null,
        preferredSourceRefs
      },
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
      details: { modelAssist: input.modelAssist, retrievalMode: input.retrievalMode, requestedChannels: input.allowedChannels },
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

export async function resumeConversationAutopilot(intakeId, payload={}, dependencies={}) {
  if (payload.researcherConfirmed !== true) throw new Error("Researcher confirmation is required to resume Project Autopilot");
  const intake = await (dependencies.getIntake || getResearchIntake)(intakeId);
  const runId = runIdForIntake(intake);
  if (!runId) throw new Error("Conversation Run has not been created");
  const detail = await (dependencies.getRun || getAgentRun)(runId);
  if (detail.approvals.some((approval) => approval.status === "pending")) throw new Error("Resolve the current risk gate before resuming Autopilot");
  const queryPlan = [...(intake.events || [])].reverse().find((event) => event.eventType === "brief-approved")?.details?.retrievalQueryPlan;
  const recoveryStrategy = detail.run.proposedState?.recoveryStrategy;
  const query = String(recoveryStrategy?.action === "revise-query" && recoveryStrategy.revisedQuery
    ? recoveryStrategy.revisedQuery
    : queryPlan?.localQuery || detail.run.runInstruction).slice(0, 200);
  const automated = await (dependencies.autopilotRun || autopilotRunResearchUntilGate)({ runId, query, maxResults: Number(payload.maxResults || 8), reason: String(payload.reason || "Resume bounded Auto Research until the next risk gate."), idempotencyKey: String(payload.idempotencyKey || crypto.randomUUID()) });
  const findingArtifactIds = (automated.detail?.artifacts || []).filter((artifact) => artifact.artifactType === "finding" && artifactSourceSpanIds(artifact).length).map((artifact) => artifact.id);
  if (findingArtifactIds.length) await (dependencies.appendEvent || appendConversationIntakeEvent)({ intakeId, eventType: "local-retrieval-completed", status: "scientific-review", runId, artifactIds: findingArtifactIds, summary: "Autopilot completed source-grounded RAG retrieval and Citation Verification.", details: { policyMode: "auto-until-risk-gate", agenticOutcomeId: automated.agentic?.id || automated.agentic?.outcome?.id || null }, createdBy: "harness", idempotencyKey: `${payload.idempotencyKey}:resume-retrieval-event` });
  const blocked = automated.detail?.run?.status === "blocked";
  await (dependencies.appendEvent || appendConversationIntakeEvent)({ intakeId, eventType: "workflow-advanced", status: automated.detail?.run?.status === "completed" ? "completed" : blocked ? "blocked" : "scientific-review", runId, artifactIds: (automated.detail?.artifacts || []).map((artifact) => artifact.id), ...(blocked ? { blockerCode: automated.detail?.run?.verifiedState?.executionErrorCode || "AUTO_RESEARCH_BLOCKED" } : {}), summary: blocked ? `Auto Research paused: ${automated.detail?.run?.verifiedState?.executionError || automated.stop?.reason || "recovery required"}` : "Project Autopilot resumed and stopped at the next true risk gate.", details: { policyMode: "auto-until-risk-gate", stop: automated.stop, agenticOutcomeId: automated.agentic?.id || automated.agentic?.outcome?.id || null }, createdBy: "harness", idempotencyKey: `${payload.idempotencyKey}:resume-event` });
  return getProjectConversationState(intake.projectId, dependencies);
}
