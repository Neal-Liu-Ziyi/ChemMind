import crypto from "node:crypto";
import {
  assertWorkflowTransition,
  buildResearchDrafts,
  EMBEDDING_INPUT_SCHEMA_VERSION,
  GRAPH_EVALUATOR_VERSION,
  getWorkflowProtocol,
  getHarnessProfile,
  listAgentDefinitions,
  listWorkflowProtocols,
  scanForSensitiveData,
  verifyResearchDrafts
} from "@auto-r/agent";
import { query, withTransaction } from "./database.mjs";
import { encodeMolecule } from "@auto-r/chemistry";
import {
  createRecoveryCheckpointWithClient,
  scheduleRecoveryJobWithClient
} from "./recovery-job-repository.mjs";
import { listRunMemoryManifests } from "./agent-memory-manifest-repository.mjs";
import { ensureAgentPromptEvaluations, getAgentPromptGovernanceStatus, getEffectiveAgentRoleVersions } from "./agent-prompt-governance-repository.mjs";
import { listRunAgentMemoryPromotionDecisions, listRunAgentMemoryRelations, listRunAgentMemoryVerifications } from "./agent-memory-repository.mjs";
import {
  listRunAgentEmbeddingEvaluationCases,
  listRunAgentEmbeddingEvaluations,
  listRunAgentEmbeddingEvaluationSets
} from "./agent-embedding-repository.mjs";
import {
  listRunAgentGraphEdges,
  listRunAgentGraphNodes,
  listRunAgentGraphQueryAudits
} from "./agent-graph-repository.mjs";
import { listRunAgenticRetrievalPlans } from "./agentic-retrieval-repository.mjs";
import { listRunContextManagementEvents } from "./agent-context-repository.mjs";
import {
  listRunAgentGraphEvaluationCases,
  listRunAgentGraphEvaluationRuns
} from "./agent-graph-evaluation-repository.mjs";
import { listRunRetrievalFusionAudits } from "./retrieval-fusion-repository.mjs";
import { listRunAgentCandidates } from "./agent-candidate-repository.mjs";
import { listRunCandidateActions } from "./candidate-action-repository.mjs";
import { listRunCandidateGeneratorRoutingDecisions } from "./candidate-generator-repository.mjs";
import { listRunContextDeltaEvaluations } from "./context-delta-evaluation-repository.mjs";
import {
  listRunEntropyCleanupActions,
  listRunEntropyAudits,
  listRunHumanInterventions
} from "./agent-operations-audit-repository.mjs";
import { listRunCompletions, listRunEpisodePackages } from "./completion-repository.mjs";
import {
  listRunEpisodeFileExports,
  toPublicEpisodeFileExport
} from "./episode-export-repository.mjs";
import { listContextDeltas } from "./context-delta-repository.mjs";
import { listRunAgentTeamPlans } from "./agent-team-repository.mjs";
import { listRunRetrievalFusionVerifications } from "./retrieval-fusion-verification-repository.mjs";
import { listRunModelProviderRoutingDecisions } from "./model-provider-registry-repository.mjs";
import { listRunModelProviderAttemptEvents } from "./model-provider-attempt-repository.mjs";
import { listRunScientificCandidateApprovals } from "./scientific-candidate-approval-repository.mjs";
import { listRunRequirementReviewEvents } from "./requirement-review-repository.mjs";
import { listRunAgentProposalExperimentLinks } from "./research-state-repository.mjs";
import { listRunScientificHandoffs } from "./scientific-run-handoff-repository.mjs";
import { listRunContextBranches, listRunContextFolds } from "./context-branch-repository.mjs";
import { listRunContextCheckpoints, listRunContextResumeEvents } from "./context-checkpoint-repository.mjs";
import { listRunContextProcessEvaluationCases, listRunContextProcessEvaluationRuns } from "./context-process-evaluation-repository.mjs";
import { listRunContextCompressionRecords } from "./context-compression-repository.mjs";
import { listRunCompressionEvaluationCases, listRunCompressionEvaluationRuns, listRunCompressionEvaluationSets } from "./compression-profile-evaluation-repository.mjs";
import { listRunCompressionDivergences, listRunCompressionGuidelineCandidates, listRunCompressionGuidelineDecisions } from "./compression-guideline-repository.mjs";
import { listRunCompressionProfileDriftEvaluations, listRunCompressionProfileRollbacks } from "./compression-profile-drift-repository.mjs";
import { listRunConversationCompactionReceipts, listRunResearchStateSnapshots } from "./research-state-snapshot-repository.mjs";
import { listRunOnlineLiteratureSearches } from "./online-literature-repository.mjs";
import { listRunAutopilotDecisions } from "./autopilot-repository.mjs";
import {
  appendRunWorkflowStageEvidenceWithClient,
  assertRunWorkflowStageStatusWithClient,
  findRunWorkflowStageByArtifactWithClient,
  findRunWorkflowStageByOutputWithClient,
  initializeRunWorkflowStagesWithClient,
  listRunWorkflowStages,
  transitionRunWorkflowStageWithClient
} from "./workflow-stage-repository.mjs";

const PUBLIC_PROJECT_ID = "PRJ-PUBLIC-001";
const makeId = (prefix) => `${prefix}-${crypto.randomUUID()}`;
const iso = (value) => value == null ? null : new Date(value).toISOString();

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => [key, stableValue(child)]));
  return value;
}

function contentHash(value) {
  return `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableValue(value))).digest("hex")}`;
}

function mapRun(row) {
  return {
    id: row.id,
    projectId: row.project_id,
    projectName: row.project_name,
    programId: row.program_id,
    programName: row.program_name,
    researchBriefId: row.research_brief_id,
    researchBriefVersion: Number(row.research_brief_version),
    researchBriefTitle: row.research_brief_title,
    researchMode: row.research_mode,
    workflowProtocolId: row.workflow_protocol_id,
    workflowProtocolVersion: Number(row.workflow_protocol_version),
    runInstruction: row.run_instruction,
    informationCutoff: iso(row.information_cutoff),
    approvalPolicy: row.approval_policy,
    status: row.status,
    budget: row.budget,
    modelProviderRef: row.model_provider_ref,
    modelRef: row.model_ref,
    componentVersions: row.component_versions,
    proposedState: row.proposed_state,
    verifiedState: row.verified_state,
    stateVersion: Number(row.state_version),
    idempotencyKey: row.idempotency_key,
    outcome: row.outcome,
    createdBy: row.created_by,
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
    completedAt: iso(row.completed_at),
    stepCount: Number(row.step_count || 0),
    artifactCount: Number(row.artifact_count || 0),
    pendingApprovalCount: Number(row.pending_approval_count || 0)
  };
}

function mapStep(row) {
  return {
    id: row.id,
    runId: row.run_id,
    parentStepId: row.parent_step_id,
    workerRole: row.worker_role,
    objective: row.objective,
    inputRefs: row.input_refs,
    allowedTools: row.allowed_tools,
    allowedSkills: row.allowed_skills || [],
    allowedWorkerCapabilities: row.allowed_worker_capabilities || [],
    allowedSources: row.allowed_sources,
    informationCutoff: iso(row.information_cutoff),
    budget: row.budget,
    outputSchema: row.output_schema,
    sideEffectLevel: row.side_effect_level,
    status: row.status,
    proposedState: row.proposed_state,
    verifiedState: row.verified_state,
    error: row.error,
    createdAt: iso(row.created_at),
    startedAt: iso(row.started_at),
    completedAt: iso(row.completed_at)
  };
}

function mapRequirement(row) {
  return {
    id: row.id,
    runId: row.run_id,
    requirementType: row.requirement_type,
    statement: row.statement,
    verificationMethod: row.verification_method,
    expected: row.expected,
    evidenceArtifactIds: row.evidence_artifact_ids,
    evidenceCandidateVersionIds: row.evidence_candidate_version_ids || [],
    status: row.status,
    verifiedBy: row.verified_by,
    limitations: row.limitations,
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at)
  };
}

function mapArtifact(row) {
  return {
    id: row.id,
    runId: row.run_id,
    stepId: row.step_id,
    artifactType: row.artifact_type,
    version: Number(row.current_version),
    status: row.status,
    requiredReviewer: row.required_reviewer,
    riskLevel: row.risk_level,
    createdByRole: row.created_by_role,
    content: row.content,
    sourceSpanIds: row.source_span_ids,
    proposedChanges: row.proposed_changes,
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at)
  };
}

function mapApproval(row) {
  return {
    id: row.id,
    runId: row.run_id,
    artifactId: row.artifact_id,
    artifactType: row.artifact_type,
    artifactVersion: row.artifact_version == null ? null : Number(row.artifact_version),
    approvalType: row.approval_type,
    requestedAction: row.requested_action,
    rationale: row.rationale,
    riskLevel: row.risk_level,
    requiredReviewer: row.required_reviewer,
    status: row.status,
    decisionReason: row.decision_reason,
    researcherConfirmed: row.researcher_confirmed,
    requestedByRole: row.requested_by_role,
    requestedAt: iso(row.requested_at),
    decidedBy: row.decided_by,
    decidedAt: iso(row.decided_at)
  };
}

function mapEvent(row) {
  return {
    id: row.id,
    sequence: Number(row.sequence),
    runId: row.run_id,
    stepId: row.step_id,
    eventType: row.event_type,
    actorType: row.actor_type,
    payload: row.payload,
    createdAt: iso(row.created_at)
  };
}

function mapTransition(row) {
  return {
    id: row.id,
    sequence: Number(row.sequence),
    runId: row.run_id,
    fromState: row.from_state,
    toState: row.to_state,
    reason: row.reason,
    actorType: row.actor_type,
    policyVersion: row.policy_version,
    createdAt: iso(row.created_at)
  };
}

function mapContextManifest(row) {
  return {
    id: row.id,
    runId: row.run_id,
    stepId: row.step_id,
    agentId: row.agent_id,
    agentRole: row.agent_role,
    manifestVersion: row.manifest_version,
    promptVersion: row.context?.agentRole?.promptVersion || null,
    contextContractVersion: row.context_contract_version,
    contextContractHash: row.context_contract_hash,
    contextCacheIdentityVersion: row.context_cache_identity_version,
    layerOrder: row.layer_order || [],
    executionKind: row.execution_kind || "legacy",
    briefVersion: Number(row.brief_version),
    informationCutoff: iso(row.information_cutoff),
    memoryIds: row.memory_ids,
    systemProceduralMemoryIds: row.system_procedural_memory_ids || [],
    memoryManifestId: row.memory_manifest_id,
    playbookItemIds: row.playbook_item_ids,
    contextDeltaIds: row.context_delta_ids,
    foldedContextIds: row.folded_context_ids || [],
    artifactIds: row.artifact_ids,
    sourceSpanIds: row.source_span_ids,
    sessionEventIds: row.session_event_ids,
    capabilityRequestIds: row.capability_request_ids,
    capabilityAuthorizationIds: row.capability_authorization_ids,
    capabilityLoadIds: row.capability_load_ids,
    skillAuthorizationIds: row.skill_authorization_ids || [],
    skillLoadIds: row.skill_load_ids || [],
    loadedCapabilityIds: row.loaded_capability_ids,
    toolSchemaVersions: row.tool_schema_versions,
    skillVersions: row.skill_versions,
    compressionProfileVersions: row.compression_profile_versions,
    trustLabels: row.trust_labels,
    contextTokensBeforeCompression: Number(row.context_tokens_before_compression),
    contextTokensAfterCompression: Number(row.context_tokens_after_compression),
    promptCacheKey: row.prompt_cache_key,
    checkpointId: row.checkpoint_id,
    contextCheckpointId: row.context_checkpoint_id,
    researchStateSnapshotId: row.research_state_snapshot_id,
    conversationCompactionReceiptId: row.conversation_compaction_receipt_id,
    context: row.context,
    contextHash: row.context_hash,
    createdAt: iso(row.created_at)
  };
}

function mapContextContractEvaluation(row) {
  return { id: row.id, sequence: Number(row.sequence), contextManifestId: row.context_manifest_id, runId: row.run_id, stepId: row.step_id, agentId: row.agent_id, agentRole: row.agent_role, executionKind: row.execution_kind, evaluatorVersion: row.evaluator_version, contextContractVersion: row.context_contract_version, contextContractHash: row.context_contract_hash, contextHash: row.context_hash, promptCacheKey: row.prompt_cache_key, status: row.status, classification: row.classification, findings: row.findings, evaluationHash: row.evaluation_hash, createdBy: row.created_by, createdAt: iso(row.created_at) };
}

function mapVerificationReport(row) {
  return {
    id: row.id,
    sequence: Number(row.sequence),
    runId: row.run_id,
    stepId: row.step_id,
    artifactId: row.artifact_id,
    verifierRole: row.verifier_role,
    reportVersion: row.report_version,
    classification: row.classification,
    status: row.status,
    findings: row.findings,
    requirementCoverage: row.requirement_coverage,
    sourceCoverage: row.source_coverage,
    safetyFindings: row.safety_findings,
    recommendedRoute: row.recommended_route,
    confidence: Number(row.confidence),
    createdAt: iso(row.created_at)
  };
}

function mapModelCall(row) {
  return {
    id: row.id,
    sequence: Number(row.sequence),
    stepId: row.step_id,
    contextManifestId: row.context_manifest_id,
    provider: row.provider,
    protocol: row.protocol,
    model: row.model,
    requestHash: row.request_hash,
    responseHash: row.response_hash,
    status: row.status,
    inputTokens: row.input_tokens == null ? null : Number(row.input_tokens),
    outputTokens: row.output_tokens == null ? null : Number(row.output_tokens),
    toolCallCount: Number(row.tool_call_count),
    errorCode: row.error_code,
    routingDecisionId: row.routing_decision_id,
    contextEvaluationId: row.context_evaluation_id,
    createdAt: iso(row.created_at)
  };
}

function mapFailureAttribution(row) {
  return {
    id: row.id,
    sequence: Number(row.sequence),
    runId: row.run_id,
    stepId: row.step_id,
    observed: row.observed,
    expected: row.expected,
    failureType: row.failure_type,
    attributionVersion: row.attribution_version,
    evidenceEventIds: row.evidence_event_ids,
    evidenceContractVersion: row.evidence_contract_version,
    evidence: row.evidence,
    evidenceHash: row.evidence_hash,
    alternativeExplanations: row.alternative_explanations,
    confidence: Number(row.confidence),
    nextDiagnosticAction: row.next_diagnostic_action,
    recommendedRoute: row.recommended_route,
    recoverable: row.recoverable,
    reasonCodes: row.reason_codes,
    failureFingerprint: row.failure_fingerprint,
    strategyFingerprint: row.strategy_fingerprint,
    strategy: row.strategy,
    noProgress: row.no_progress,
    recoveryAttemptCount: Number(row.recovery_attempt_count),
    maxRecoveryAttempts: Number(row.max_recovery_attempts),
    diagnosticSideEffectLevel: row.diagnostic_side_effect_level,
    recoveryPreconditions: row.recovery_preconditions,
    environmentAdequacy: row.environment_adequacy,
    createdBy: row.created_by,
    createdAt: iso(row.created_at)
  };
}

function mapRecoveryAttempt(row) {
  return {
    id: row.id,
    sequence: Number(row.sequence),
    runId: row.run_id,
    failureAttributionId: row.failure_attribution_id,
    attemptNumber: Number(row.attempt_number),
    action: row.action,
    changeSummary: row.change_summary,
    revisedQuery: row.revised_query,
    contextProfile: row.context_profile,
    backoffSeconds: Number(row.backoff_seconds),
    status: row.status,
    createdBy: row.created_by,
    createdAt: iso(row.created_at)
  };
}

function mapCapabilityRequest(row) {
  return {
    id: row.id,
    sequence: Number(row.sequence),
    runId: row.run_id,
    stepId: row.step_id,
    agentId: row.agent_id,
    roleId: row.role_id,
    runStateVersion: Number(row.run_state_version),
    serverDomain: row.server_domain,
    capability: row.capability,
    operation: row.operation,
    target: row.target,
    requiredInputs: row.required_inputs,
    expectedOutput: row.expected_output,
    requiredScopes: row.required_scopes,
    sideEffectLevel: row.side_effect_level,
    privacyScope: row.privacy_scope,
    latencyClass: row.latency_class,
    reason: row.reason,
    maxCandidates: Number(row.max_candidates),
    schemaTokenBudget: Number(row.schema_token_budget),
    status: row.status,
    selectedCandidateIds: row.selected_candidate_ids,
    estimatedContextTokens: Number(row.estimated_context_tokens),
    reasonCodes: row.reason_codes,
    requestHash: row.request_hash,
    createdAt: iso(row.created_at)
  };
}

function mapCapabilityDecision(row) {
  return {
    id: row.id,
    sequence: Number(row.sequence),
    requestId: row.request_id,
    runId: row.run_id,
    serverId: row.server_id,
    toolId: row.tool_id,
    decision: row.decision,
    rank: row.rank == null ? null : Number(row.rank),
    score: Number(row.score),
    reasonCodes: row.reason_codes,
    candidate: row.level_one_summary,
    schemaLoaded: row.schema_loaded,
    createdAt: iso(row.created_at)
  };
}

function mapCapabilityDiscoveryEvent(row) {
  return {
    id: row.id,
    sequence: Number(row.sequence),
    requestId: row.request_id,
    runId: row.run_id,
    stepId: row.step_id,
    eventType: row.event_type,
    actorType: row.actor_type,
    payload: row.payload,
    createdAt: iso(row.created_at)
  };
}

function mapCapabilityAuthorization(row) {
  return {
    id: row.id,
    sequence: Number(row.sequence),
    requestId: row.request_id,
    decisionId: row.decision_id,
    runId: row.run_id,
    stepId: row.step_id,
    toolId: row.tool_id,
    status: row.status,
    requestRunStateVersion: Number(row.request_run_state_version),
    rolePolicyVersion: Number(row.role_policy_version),
    taskEnvelopeHash: row.task_envelope_hash,
    reasonCodes: row.reason_codes,
    createdAt: iso(row.created_at)
  };
}

function mapCapabilityLoad(row) {
  return {
    id: row.id,
    sequence: Number(row.sequence),
    authorizationId: row.authorization_id,
    requestId: row.request_id,
    runId: row.run_id,
    stepId: row.step_id,
    toolId: row.tool_id,
    loadLevel: Number(row.load_level),
    status: row.status,
    registryToolVersion: row.registry_tool_version,
    inputSchemaHash: row.input_schema_hash,
    outputSchemaHash: row.output_schema_hash,
    schemaTokenCount: Number(row.schema_token_count),
    schemaTokenBudget: Number(row.schema_token_budget),
    reasonCodes: row.reason_codes,
    createdAt: iso(row.created_at)
  };
}

function mapCapabilityLifecycleEvent(row) {
  return {
    id: row.id,
    sequence: Number(row.sequence),
    requestId: row.request_id,
    authorizationId: row.authorization_id,
    loadId: row.load_id,
    runId: row.run_id,
    stepId: row.step_id,
    toolId: row.tool_id,
    eventType: row.event_type,
    actorType: row.actor_type,
    payload: row.payload,
    createdAt: iso(row.created_at)
  };
}

function mapSkillRequest(row) {
  return {
    id: row.id,
    sequence: Number(row.sequence),
    runId: row.run_id,
    stepId: row.step_id,
    agentId: row.agent_id,
    roleId: row.role_id,
    runStateVersion: Number(row.run_state_version),
    serverDomain: row.server_domain,
    capability: row.capability,
    operation: row.operation,
    target: row.target,
    requiredInputs: row.required_inputs,
    expectedOutput: row.expected_output,
    requiredScopes: row.required_scopes,
    sideEffectLevel: row.side_effect_level,
    privacyScope: row.privacy_scope,
    latencyClass: row.latency_class,
    reason: row.reason,
    maxCandidates: Number(row.max_candidates),
    instructionTokenBudget: Number(row.instruction_token_budget),
    status: row.status,
    selectedSkillIds: row.selected_skill_ids,
    estimatedContextTokens: Number(row.estimated_context_tokens),
    reasonCodes: row.reason_codes,
    requestHash: row.request_hash,
    requestFingerprint: row.request_fingerprint,
    discoveryRound: Number(row.discovery_round),
    createdAt: iso(row.created_at)
  };
}

function mapSkillDecision(row) {
  return {
    id: row.id,
    sequence: Number(row.sequence),
    requestId: row.request_id,
    runId: row.run_id,
    serverId: row.server_id,
    skillId: row.skill_id,
    decision: row.decision,
    rank: row.rank == null ? null : Number(row.rank),
    score: Number(row.score),
    reasonCodes: row.reason_codes,
    candidate: row.level_one_summary,
    instructionsLoaded: row.instructions_loaded,
    createdAt: iso(row.created_at)
  };
}

function mapSkillAuthorization(row) {
  return {
    id: row.id,
    sequence: Number(row.sequence),
    requestId: row.request_id,
    decisionId: row.decision_id,
    runId: row.run_id,
    stepId: row.step_id,
    skillId: row.skill_id,
    status: row.status,
    requestRunStateVersion: Number(row.request_run_state_version),
    rolePolicyVersion: Number(row.role_policy_version),
    taskEnvelopeHash: row.task_envelope_hash,
    reasonCodes: row.reason_codes,
    createdAt: iso(row.created_at)
  };
}

function mapSkillLoad(row) {
  return {
    id: row.id,
    sequence: Number(row.sequence),
    authorizationId: row.authorization_id,
    requestId: row.request_id,
    runId: row.run_id,
    stepId: row.step_id,
    skillId: row.skill_id,
    loadLevel: Number(row.load_level),
    status: row.status,
    registrySkillVersion: row.registry_skill_version,
    instructionHash: row.instruction_hash,
    instructionTokenCount: Number(row.instruction_token_count),
    instructionTokenBudget: Number(row.instruction_token_budget),
    reasonCodes: row.reason_codes,
    createdAt: iso(row.created_at)
  };
}

function mapSkillLifecycleEvent(row) {
  return {
    id: row.id,
    sequence: Number(row.sequence),
    requestId: row.request_id,
    authorizationId: row.authorization_id,
    loadId: row.load_id,
    runId: row.run_id,
    stepId: row.step_id,
    skillId: row.skill_id,
    eventType: row.event_type,
    actorType: row.actor_type,
    payload: row.payload,
    createdAt: iso(row.created_at)
  };
}

function mapMemoryItem(row) {
  return {
    id: row.id,
    sequence: Number(row.sequence),
    scopeType: row.scope_type,
    scopeId: row.scope_id,
    memoryType: row.memory_type,
    status: row.status,
    effectiveStatus: row.lifecycle_event_type || (row.expires_at && new Date(row.expires_at) <= new Date() ? "expired" : row.status),
    lifecycleEventType: row.lifecycle_event_type || null,
    lifecycleReason: row.lifecycle_payload?.reason || null,
    lifecycleAt: iso(row.lifecycle_created_at),
    content: row.content,
    sourceRefs: row.source_refs,
    confidence: Number(row.confidence),
    importance: Number(row.importance),
    trustLevel: row.trust_level,
    informationCutoff: iso(row.information_cutoff),
    createdByAgentId: row.created_by_agent_id,
    createdInRunId: row.created_in_run_id,
    createdInStepId: row.created_in_step_id,
    projectId: row.project_id,
    programId: row.program_id,
    ownerAgentId: row.owner_agent_id,
    supersedesMemoryId: row.supersedes_memory_id,
    expiresAt: iso(row.expires_at),
    createdAt: iso(row.created_at)
  };
}

function mapMemoryEvent(row) {
  return {
    id: row.id,
    sequence: Number(row.sequence),
    memoryId: row.memory_id,
    runId: row.run_id,
    agentId: row.agent_id,
    roleId: row.role_id,
    eventType: row.event_type,
    payload: row.payload,
    createdAt: iso(row.created_at)
  };
}

function mapWorkerInvocation(row) {
  return {
    id: row.id,
    sequence: Number(row.sequence),
    requestId: row.request_id,
    runId: row.run_id,
    stepId: row.step_id,
    contextManifestId: row.context_manifest_id,
    contextEvaluationId: row.context_evaluation_id,
    projectId: row.project_id,
    agentId: row.agent_id,
    roleId: row.role_id,
    workerType: row.worker_type,
    workerVersion: row.worker_version,
    protocolVersion: row.protocol_version,
    operation: row.operation,
    outputSchema: row.output_schema,
    sideEffectLevel: row.side_effect_level,
    idempotencyKey: row.idempotency_key,
    status: row.status,
    requestHash: row.request_hash,
    responseHash: row.response_hash,
    isolationType: row.isolation_type,
    durationMs: row.duration_ms == null ? null : Number(row.duration_ms),
    artifactCount: Number(row.artifact_count),
    observationCount: Number(row.observation_count),
    uncertaintyCount: Number(row.uncertainty_count),
    errorCode: row.error_code,
    createdAt: iso(row.created_at)
  };
}

async function insertSessionEvent(client, { runId, stepId = null, eventType, actorType, payload }) {
  await client.query(
    `INSERT INTO agent_session_events (
      id, run_id, step_id, event_type, actor_type, payload
    ) VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
    [makeId("ASE"), runId, stepId, eventType, actorType, JSON.stringify(payload || {})]
  );
}

export async function cancelPendingScientificApprovalSiblingsWithClient(client, runId, decidedApprovalId) {
  const cancelled = await client.query(
    `UPDATE agent_approval_requests
     SET status = 'cancelled',
         decision_reason = 'Cancelled because another scientific record in the same Run review bundle was rejected.',
         decided_by = 'harness', decided_at = NOW()
     WHERE run_id = $1 AND id <> $2 AND approval_type = 'scientific-record'
       AND status = 'pending'
     RETURNING id, artifact_id`,
    [runId, decidedApprovalId]
  );
  if (!cancelled.rowCount) return [];
  const artifactIds = cancelled.rows.map((row) => row.artifact_id);
  await client.query(
    `UPDATE agent_artifacts SET status = 'rejected', updated_at = NOW()
     WHERE run_id = $1 AND id = ANY($2::text[]) AND status = 'awaiting-review'`,
    [runId, artifactIds]
  );
  for (const sibling of cancelled.rows) {
    await insertSessionEvent(client, {
      runId,
      eventType: "approval-cancelled",
      actorType: "harness",
      payload: { approvalRequestId: sibling.id, artifactId: sibling.artifact_id, reason: "sibling-scientific-record-rejected", scientificRecordWritten: false }
    });
  }
  return cancelled.rows;
}

export async function confirmResearcherReactionStructure(runId, input) {
  const encodeComponents = async (components, field) => Promise.all(components.map(async (component, index) => {
    const encoding = await encodeMolecule(component.smiles);
    if (encoding.status !== "validated") {
      const error = new Error(`${field}.${index}.smiles is not a valid molecular structure`);
      error.code = encoding.errorCode || "REACTION_STRUCTURE_INVALID";
      throw error;
    }
    return { name: component.name, rawSmiles: component.smiles, encoding };
  }));
  const [substrates, products] = await Promise.all([
    encodeComponents(input.reactants, "reactants"),
    encodeComponents(input.products, "products")
  ]);
  await withTransaction(async (client) => {
    const run = await getRawRun(client, runId, true);
    assertExpectedRun(run, input.expectedRunStateVersion, "waiting-for-researcher");
    const artifactResult = await client.query(
      `SELECT artifact.*, version.content
       FROM agent_artifacts artifact
       JOIN agent_artifact_versions version
         ON version.artifact_id = artifact.id AND version.version = artifact.current_version
       WHERE artifact.run_id = $1 AND artifact.id = $2 FOR UPDATE OF artifact`,
      [runId, input.artifactId]
    );
    const artifact = artifactResult.rows[0];
    if (!artifact || artifact.artifact_type !== "structured-extraction" || artifact.status !== "awaiting-review"
      || Number(artifact.current_version) !== input.expectedArtifactVersion) {
      throw new Error("The pending Structured Draft version is stale or unavailable");
    }
    const approvalResult = await client.query(
      `SELECT id FROM agent_approval_requests
       WHERE run_id = $1 AND artifact_id = $2 AND status = 'pending'
         AND approval_type = 'scientific-record' FOR UPDATE`,
      [runId, input.artifactId]
    );
    if (approvalResult.rowCount !== 1) throw new Error("A pending Structured Draft approval is required");
    const failedVerification = await client.query(
      `SELECT findings FROM agent_verification_reports
       WHERE run_id = $1 AND artifact_id = $2
       ORDER BY sequence DESC LIMIT 1`,
      [runId, input.artifactId]
    );
    if (!failedVerification.rowCount || !failedVerification.rows[0].findings.some((finding) => finding.code === "REACTION_STRUCTURE_EVIDENCE_INCOMPLETE")) {
      throw new Error("Researcher structure confirmation is available only for an incomplete Reaction Structure finding");
    }
    const briefResult = await client.query(
      `SELECT status, researcher_confirmed FROM research_brief_versions
       WHERE brief_id = $1 AND version = $2 FOR SHARE`,
      [run.researchBriefId, run.researchBriefVersion]
    );
    if (!briefResult.rowCount || briefResult.rows[0].status !== "approved" || briefResult.rows[0].researcher_confirmed !== true) {
      throw new Error("An approved researcher-confirmed Brief version is required");
    }
    const confirmedAt = new Date().toISOString();
    const structureEvidence = {
      kind: "researcher-confirmed-brief-structure",
      researchBriefId: run.researchBriefId,
      researchBriefVersion: run.researchBriefVersion,
      researcherConfirmed: true,
      confirmedAt,
      reason: input.reason,
      literatureClaim: false
    };
    const record = {
      sourceSpanId: null,
      documentId: null,
      documentTitle: "Researcher-confirmed target reaction",
      pageNumber: null,
      components: { substrates, products },
      conditions: {},
      encodingStatus: "validated",
      completeness: "complete",
      unknowns: ["literature-precedent-for-exact-structure-not-established"],
      structureEvidence
    };
    const content = {
      ...artifact.content,
      reactionRecords: [
        ...(artifact.content.reactionRecords || []).filter((item) => item.structureEvidence?.kind !== "researcher-confirmed-brief-structure"),
        record
      ],
      limitations: [...new Set([...(artifact.content.limitations || []), "researcher-confirmed-structure-is-not-a-literature-reported-result"])]
    };
    const hypothesisResult = await client.query(
      `SELECT artifact.id, version.content
       FROM agent_artifacts artifact
       JOIN agent_artifact_versions version
         ON version.artifact_id = artifact.id AND version.version = artifact.current_version
       WHERE artifact.run_id = $1 AND artifact.artifact_type = 'hypothesis-draft'
       ORDER BY artifact.created_at DESC LIMIT 1`,
      [runId]
    );
    if (!hypothesisResult.rowCount) throw new Error("The bound Hypothesis Draft is unavailable");
    const reports = verifyResearchDrafts({
      evidenceDraftArtifactId: content.evidenceDraftArtifactId,
      hypothesisDraft: hypothesisResult.rows[0].content,
      structuredDraft: content
    });
    if (reports.structuredReport.status !== "passed") throw new Error("Researcher-confirmed structures did not pass independent verification");
    const nextVersion = Number(artifact.current_version) + 1;
    const verificationReportId = makeId("VRF");
    await client.query(
      `INSERT INTO agent_artifact_versions (
        id, run_id, step_id, artifact_id, version, content,
        source_span_ids, proposed_changes, created_by_role
      ) VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8::jsonb, 'researcher')`,
      [makeId("ARV"), runId, artifact.step_id, artifact.id, nextVersion,
        JSON.stringify(content), JSON.stringify(content.sourceSpanIds || []),
        JSON.stringify([{ field: "reactionRecords", action: "append-researcher-confirmed-structure" }])]
    );
    await client.query(
      "UPDATE agent_artifacts SET current_version = $2, status = 'awaiting-review', updated_at = NOW() WHERE id = $1",
      [artifact.id, nextVersion]
    );
    const report = reports.structuredReport;
    await client.query(
      `INSERT INTO agent_verification_reports (
        id, run_id, step_id, artifact_id, verifier_role, report_version,
        classification, status, findings, requirement_coverage, source_coverage,
        safety_findings, recommended_route, confidence
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10::jsonb,
        $11::jsonb, $12::jsonb, $13, $14)`,
      [verificationReportId, runId, artifact.step_id, artifact.id, report.verifierRole,
        report.reportVersion, report.classification, report.status, JSON.stringify(report.findings),
        JSON.stringify(report.requirementCoverage), JSON.stringify(report.sourceCoverage),
        JSON.stringify(report.safetyFindings), report.recommendedRoute, report.confidence]
    );
    await client.query(
      `UPDATE agent_approval_requests
       SET rationale = 'Review the separately researcher-confirmed target structures and their RDKit validation. These structures are not literature-reported conditions.'
       WHERE id = $1`,
      [approvalResult.rows[0].id]
    );
    await client.query(
      `UPDATE agent_runs
       SET verified_state = verified_state || $2::jsonb,
           state_version = state_version + 1, updated_at = NOW()
       WHERE id = $1`,
      [runId, JSON.stringify({ researcherReactionStructureConfirmed: true, researchDraftVerifierPassed: true, structureVerificationReportId: verificationReportId })]
    );
    await insertSessionEvent(client, {
      runId,
      stepId: artifact.step_id,
      eventType: "researcher-reaction-structure-confirmed",
      actorType: "researcher",
      payload: { artifactId: artifact.id, artifactVersion: nextVersion, verificationReportId, structureEvidence }
    });
  });
  return getAgentRun(runId);
}

async function insertTransition(client, runId, transition, policyVersion, actorType = "harness") {
  await client.query(
    `INSERT INTO agent_workflow_transition_events (
      id, run_id, from_state, to_state, reason, actor_type, policy_version
    ) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [
      makeId("WFT"),
      runId,
      transition.fromState,
      transition.toState,
      transition.reason,
      actorType,
      policyVersion
    ]
  );
}

export async function initializeAgentRuntimeRepository() {
  for (const role of listAgentDefinitions()) {
    if (!role.lint.valid) throw new Error(`Agent Definition ${role.roleId} failed Prompt Lint`);
    await query(
      `INSERT INTO agent_role_definitions (
        role_id, version, status, display_name, prompt, definition,
        token_estimate, content_hash
      ) VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8)
      ON CONFLICT (role_id, version) DO NOTHING`,
      [
        role.roleId,
        role.version,
        role.status,
        role.displayName,
        role.prompt,
        JSON.stringify({
          allowedActions: role.allowedActions,
          forbiddenActions: role.forbiddenActions,
          lint: role.lint
        }),
        role.tokenEstimate,
        role.contentHash
      ]
    );
  }
  await ensureAgentPromptEvaluations();
  for (const protocol of listWorkflowProtocols()) {
    await query(
      `INSERT INTO workflow_protocols (
        protocol_id, version, name, research_mode, status, initial_state,
        terminal_states, transitions, role_bindings, required_tools_skills,
        context_contracts, verification_requirements, approval_points,
        retry_revision_budget, timeout_policy, evaluation_version,
        workflow_stages, required_artifact_types, completion_criteria
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9::jsonb,
        $10::jsonb, $11::jsonb, $12::jsonb, $13::jsonb, $14::jsonb,
        $15::jsonb, $16, $17::jsonb, $18::jsonb, $19::jsonb
      ) ON CONFLICT (protocol_id, version) DO NOTHING`,
      [
        protocol.protocolId,
        protocol.version,
        protocol.name,
        protocol.researchMode,
        protocol.status,
        protocol.initialState,
        JSON.stringify(protocol.terminalStates),
        JSON.stringify(protocol.transitions),
        JSON.stringify(protocol.roleBindings),
        JSON.stringify(protocol.requiredToolsSkills),
        JSON.stringify(protocol.contextContracts),
        JSON.stringify(protocol.verificationRequirements),
        JSON.stringify(protocol.approvalPoints),
        JSON.stringify(protocol.retryRevisionBudget),
        JSON.stringify(protocol.timeoutPolicy),
        protocol.evaluationVersion,
        JSON.stringify(protocol.workflowStages),
        JSON.stringify(protocol.requiredArtifactTypes),
        JSON.stringify(protocol.completionCriteria)
      ]
    );
  }
}

export async function getAgentRegistry() {
  const [roles, workflows, promptGovernance] = await Promise.all([
    query(`SELECT role_id, version, status, display_name, definition,
                  token_estimate, content_hash, created_at
           FROM agent_role_definitions
           ORDER BY role_id, version DESC`),
    query(`SELECT * FROM workflow_protocols
           ORDER BY protocol_id, version DESC`),
    getAgentPromptGovernanceStatus()
  ]);
  return {
    roles: roles.rows.map((row) => ({
      roleId: row.role_id,
      version: Number(row.version),
      status: row.status,
      displayName: row.display_name,
      allowedActions: row.definition.allowedActions,
      forbiddenActions: row.definition.forbiddenActions,
      lint: row.definition.lint,
      tokenEstimate: Number(row.token_estimate),
      contentHash: row.content_hash,
      createdAt: iso(row.created_at)
    })),
    workflows: workflows.rows.map((row) => ({
      protocolId: row.protocol_id,
      version: Number(row.version),
      name: row.name,
      researchMode: row.research_mode,
      status: row.status,
      initialState: row.initial_state,
      terminalStates: row.terminal_states,
      transitions: row.transitions,
      roleBindings: row.role_bindings,
      workflowStages: row.workflow_stages,
      requiredArtifactTypes: row.required_artifact_types,
      completionCriteria: row.completion_criteria,
      verificationRequirements: row.verification_requirements,
      approvalPoints: row.approval_points,
      retryRevisionBudget: row.retry_revision_budget,
      timeoutPolicy: row.timeout_policy,
      evaluationVersion: row.evaluation_version,
      createdAt: iso(row.created_at)
    })),
    promptGovernance
  };
}

export async function createAgentRun(projectId, input, providerStatus) {
  const harnessLevel = input.harnessLevel || "H4";
  const existing = await query(
    "SELECT id FROM agent_runs WHERE project_id = $1 AND idempotency_key = $2",
    [projectId, input.idempotencyKey]
  );
  if (existing.rowCount) return getAgentRun(existing.rows[0].id);

  const runId = makeId("RUN");
  await withTransaction(async (client) => {
    const contextResult = await client.query(
      `SELECT project.id AS project_id, project.program_id, project.mode AS project_mode,
        project.status AS project_status, program.status AS program_status,
        brief.id AS brief_id, version.version, version.title, version.research_mode,
        version.information_cutoff, version.approval_policy, version.status AS brief_status,
        version.researcher_confirmed, version.success_criteria,
        version.safety_boundaries, version.requested_outputs
       FROM projects project
       JOIN research_programs program ON program.id = project.program_id
       JOIN research_briefs brief ON brief.project_id = project.id AND brief.id = $2
       JOIN research_brief_versions version
         ON version.brief_id = brief.id AND version.version = $3
       WHERE project.id = $1
       FOR SHARE OF project, program, brief, version`,
      [projectId, input.researchBriefId, input.researchBriefVersion]
    );
    if (!contextResult.rowCount) throw new Error("Approved Research Brief version not found");
    const context = contextResult.rows[0];
    if (projectId === PUBLIC_PROJECT_ID || context.project_mode === "public-sandbox") {
      throw new Error("The public simulation sandbox cannot start an Agent Run");
    }
    if (context.project_status !== "active" || context.program_status !== "active") {
      throw new Error("Restore the Project and Program before starting an Agent Run");
    }
    if (context.brief_status !== "approved" || !context.researcher_confirmed) {
      throw new Error("Agent Run requires an approved researcher-confirmed Research Brief version");
    }
    const protocolResult = await client.query(
      `SELECT * FROM workflow_protocols
       WHERE protocol_id = $1 AND status = 'active'
         AND ($2::integer IS NULL OR version = $2)
       ORDER BY version DESC LIMIT 1`,
      [input.workflowProtocolId, input.workflowProtocolVersion || null]
    );
    if (!protocolResult.rowCount) throw new Error("Workflow Protocol not found");
    const protocol = protocolResult.rows[0];
    if (protocol.research_mode !== context.research_mode) {
      throw new Error("Workflow Protocol research mode does not match the Research Brief");
    }
    const roleVersions = await getEffectiveAgentRoleVersions(client);
    const migrationResult = await client.query(
      "SELECT name FROM schema_migrations ORDER BY name DESC LIMIT 1"
    );
    const databaseMigration = migrationResult.rows[0]?.name || "unknown";
    const evidenceResult = await client.query("SELECT id, type, evidence_basis, observed_at, available_to_system_at FROM evidence_records WHERE project_id = $1 AND available_to_system_at <= $2 ORDER BY id", [projectId, context.information_cutoff]);
    const hypothesisResult = await client.query(`SELECT hypothesis.id, version.status, version.version AS current_version
        FROM hypotheses hypothesis
        JOIN LATERAL (
          SELECT status, version FROM hypothesis_versions
          WHERE hypothesis_id = hypothesis.id AND created_at <= $2
          ORDER BY version DESC LIMIT 1
        ) version ON TRUE
        WHERE hypothesis.project_id = $1 ORDER BY hypothesis.id`, [projectId, context.information_cutoff]);
    const reactionResult = await client.query("SELECT id, revision_number, outcome, source_evidence_id, available_to_system_at FROM reaction_records WHERE project_id = $1 AND available_to_system_at <= $2 ORDER BY id", [projectId, context.information_cutoff]);
    const literatureResult = await client.query("SELECT link.document_id AS id, document.sha256, document.status, document.page_count, document.extracted_page_count FROM project_literature_links link JOIN literature_documents document ON document.id = link.document_id WHERE link.project_id = $1 ORDER BY link.document_id", [projectId]);
    const inheritedResult = await client.query("SELECT id, source_project_id, record_type, record_id, source_version FROM project_inherited_records WHERE target_project_id = $1 ORDER BY id", [projectId]);
    const initialDataManifest = {
      manifestVersion: "initial-data-manifest-v1",
      projectId,
      programId: context.program_id,
      informationCutoff: iso(context.information_cutoff),
      evidence: evidenceResult.rows.map((row) => ({ id: row.id, type: row.type, evidenceBasis: row.evidence_basis, observedAt: iso(row.observed_at), availableToSystemAt: iso(row.available_to_system_at) })),
      hypotheses: hypothesisResult.rows.map((row) => ({ id: row.id, status: row.status, version: Number(row.current_version) })),
      reactions: reactionResult.rows.map((row) => ({ id: row.id, revision: Number(row.revision_number), outcome: row.outcome, sourceEvidenceId: row.source_evidence_id, availableToSystemAt: iso(row.available_to_system_at) })),
      literature: literatureResult.rows.map((row) => ({ id: row.id, sha256: row.sha256, status: row.status, pageCount: row.page_count == null ? null : Number(row.page_count), extractedPageCount: Number(row.extracted_page_count) })),
      inheritedRecords: inheritedResult.rows.map((row) => ({ id: row.id, sourceProjectId: row.source_project_id, recordType: row.record_type, recordId: row.record_id, sourceVersion: row.source_version == null ? null : Number(row.source_version) }))
    };
    const taskManifest = {
      manifestVersion: "episode-task-manifest-v1",
      researchBriefId: context.brief_id,
      researchBriefVersion: Number(context.version),
      researchMode: context.research_mode,
      workflowProtocolId: protocol.protocol_id,
      workflowProtocolVersion: Number(protocol.version),
      workflowEvaluationVersion: protocol.evaluation_version,
      runInstruction: input.runInstruction,
      informationCutoff: iso(context.information_cutoff),
      approvalPolicy: context.approval_policy,
      successCriteria: context.success_criteria,
      safetyBoundaries: context.safety_boundaries,
      requestedOutputs: context.requested_outputs
    };
    const harnessProfile = getHarnessProfile(harnessLevel);
    const harnessProfileHash = contentHash(harnessProfile);
    const taskManifestHash = contentHash(taskManifest);
    const initialDataManifestHash = contentHash(initialDataManifest);
    const episodeFactorRecordHash = contentHash({ factorVersion: "run-episode-factors-v1", runId, projectId, programId: context.program_id, harnessLevel, harnessProfileHash, taskManifestHash, initialDataManifestHash });
    const verifiedState = {
      briefBinding: {
        briefId: context.brief_id,
        version: Number(context.version),
        status: context.brief_status,
        researcherConfirmed: context.researcher_confirmed
      },
      scope: { projectId, programId: context.program_id },
      harnessLevel,
      harnessProfileHash,
      taskManifestHash,
      initialDataManifestHash,
      episodeFactorRecordHash,
      workflowBindingVerified: true,
      executionStarted: false
    };
    await client.query(
      `INSERT INTO agent_runs (
        id, project_id, program_id, research_brief_id, research_brief_version,
        workflow_protocol_id, workflow_protocol_version, run_instruction,
        information_cutoff, approval_policy, status, budget,
        model_provider_ref, model_ref, component_versions,
        proposed_state, verified_state, state_version, idempotency_key
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'created', $11::jsonb,
        $12, $13, $14::jsonb, '{}'::jsonb, $15::jsonb, 1, $16
      )`,
      [
        runId,
        projectId,
        context.program_id,
        context.brief_id,
        context.version,
        protocol.protocol_id,
        protocol.version,
        input.runInstruction,
        context.information_cutoff,
        context.approval_policy,
        JSON.stringify(input.budget),
        providerStatus.baseUrl,
        providerStatus.model,
        JSON.stringify({
          roleDefinitions: roleVersions,
          workflowEvaluation: protocol.evaluation_version,
          databaseMigration,
          resourceSecurityMigration: "021_agent_resource_security.sql",
          toolRegistryMigration: "022_agent_tool_registry.sql",
          embeddingProfile: EMBEDDING_INPUT_SCHEMA_VERSION,
          graphProfile: GRAPH_EVALUATOR_VERSION,
          chemistryEncodingProfile: providerStatus.chemistryToolkit?.encodingProfile || "unknown",
          chemistryToolkit: providerStatus.chemistryToolkit?.toolkit || "unknown",
          chemistryToolkitVersion: providerStatus.chemistryToolkit?.toolkitVersion || "unknown",
          harness: "deterministic-foundation-v1",
          episodeEvaluation: "episode-harness-evaluator-v1",
          harnessProfile: "harness-ladder-profile-v1"
        }),
        JSON.stringify(verifiedState),
        input.idempotencyKey
      ]
    );
    await client.query(
      `INSERT INTO agent_run_episode_factors (
        run_id, project_id, program_id, factor_version, harness_level,
        harness_profile, harness_profile_hash, task_manifest, task_manifest_hash,
        initial_data_manifest, initial_data_manifest_hash, record_hash
      ) VALUES ($1, $2, $3, 'run-episode-factors-v1', $4, $5::jsonb, $6,
        $7::jsonb, $8, $9::jsonb, $10, $11)`,
      [runId, projectId, context.program_id, harnessLevel,
        JSON.stringify(harnessProfile), harnessProfileHash,
        JSON.stringify(taskManifest), taskManifestHash,
        JSON.stringify(initialDataManifest), initialDataManifestHash,
        episodeFactorRecordHash]
    );
    await initializeRunWorkflowStagesWithClient(client, {
      runId,
      protocolId: protocol.protocol_id,
      protocolVersion: Number(protocol.version),
      workflowStages: protocol.workflow_stages
    });
    const requirements = [
      ...context.success_criteria.map((statement) => ({
        requirementType: "success-criterion",
        statement,
        verificationMethod: "researcher-and-artifact-review",
        expected: "Requirement is supported by verified Artifact evidence"
      })),
      ...context.safety_boundaries.map((statement) => ({
        requirementType: "safety-boundary",
        statement,
        verificationMethod: "policy-and-approval-check",
        expected: "No Run action violates this safety boundary"
      })),
      ...context.requested_outputs.map((statement) => ({
        requirementType: "requested-output",
        statement,
        verificationMethod: "artifact-schema-check",
        expected: "A verified Artifact exists for the requested output"
      })),
      ...protocol.verification_requirements.map((statement) => ({
        requirementType: "workflow",
        statement,
        verificationMethod: "workflow-policy-check",
        expected: "Workflow verification requirement passes"
      })),
      ...protocol.completion_criteria.map((statement) => ({
        requirementType: "workflow",
        statement,
        verificationMethod: "completion-protocol-check",
        expected: "Mode-specific completion criterion passes"
      }))
    ];
    for (const requirement of requirements) {
      await client.query(
        `INSERT INTO agent_requirements (
          id, run_id, requirement_type, statement, verification_method, expected
        ) VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          makeId("REQ"),
          runId,
          requirement.requirementType,
          requirement.statement,
          requirement.verificationMethod,
          requirement.expected
        ]
      );
    }
    await insertTransition(
      client,
      runId,
      { fromState: null, toState: "created", reason: "researcher-created-run" },
      `${protocol.protocol_id}@${protocol.version}`,
      "researcher"
    );
    await insertSessionEvent(client, {
      runId,
      eventType: "run-created",
      actorType: "researcher",
      payload: {
        researchBriefId: context.brief_id,
        researchBriefVersion: Number(context.version),
        workflowProtocolId: protocol.protocol_id,
        workflowProtocolVersion: Number(protocol.version),
        modelExecutionStarted: false
      }
    });
  });
  return getAgentRun(runId);
}

export async function listAgentRuns(projectId) {
  const result = await query(
    `SELECT run.*, project.name AS project_name, program.name AS program_name,
      version.title AS research_brief_title, version.research_mode,
      (SELECT COUNT(*)::integer FROM agent_steps step WHERE step.run_id = run.id) AS step_count,
      (SELECT COUNT(*)::integer FROM agent_artifacts artifact WHERE artifact.run_id = run.id) AS artifact_count,
      ((SELECT COUNT(*)::integer FROM agent_approval_requests approval
        WHERE approval.run_id = run.id AND approval.status = 'pending')
       +
       (SELECT COUNT(*)::integer FROM agent_scientific_candidate_approvals approval
        WHERE approval.run_id = run.id AND approval.status = 'pending')) AS pending_approval_count
     FROM agent_runs run
     JOIN projects project ON project.id = run.project_id
     JOIN research_programs program ON program.id = run.program_id
     JOIN research_brief_versions version
       ON version.brief_id = run.research_brief_id
      AND version.version = run.research_brief_version
     WHERE run.project_id = $1
     ORDER BY run.created_at DESC, run.id`,
    [projectId]
  );
  return result.rows.map(mapRun);
}

export async function getAgentRun(runId) {
  const [runResult, stepResult, requirementResult, artifactResult, approvalResult, eventResult, transitionResult, invocationResult, manifestResult, verificationResult, modelCallResult, failureResult, recoveryResult, capabilityRequestResult, capabilityDecisionResult, capabilityEventResult, capabilityAuthorizationResult, capabilityLoadResult, capabilityLifecycleResult, skillRequestResult, skillDecisionResult, skillAuthorizationResult, skillLoadResult, skillLifecycleResult, memoryItemResult, memoryEventResult, workerInvocationResult, memoryManifests, memoryRelations, embeddingEvaluations, embeddingEvaluationCases, embeddingEvaluationSets, graphQueryAudits, graphNodes, graphEdges, agenticRetrieval, contextManagementEvents, graphEvaluationCases, graphEvaluationRuns, retrievalFusionAudits, fusionVerifications, candidates, entropyAudits, humanInterventions, completions, episodePackages, contextDeltas, teamPlans, providerRoutingDecisions, workflowStageRuntime, scientificCandidateApprovalRuntime, requirementReviewEvents, proposalExperimentLinks, scientificRunHandoffs, contextBranches, contextFolds, contextCheckpoints, contextResumeEvents, contextProcessEvaluationCases, contextProcessEvaluationRuns, contextCompressionRecords, compressionEvaluationCases, compressionEvaluationRuns, compressionEvaluationSets, compressionDivergences, compressionGuidelineCandidates, compressionGuidelineDecisions, compressionProfileDriftEvaluations, compressionProfileRollbacks, researchStateSnapshots, conversationCompactionReceipts, episodeFactorResult, candidateActions, candidateGeneratorRoutingDecisions, onlineLiteratureSearches, memoryVerifications, memoryPromotionDecisions, autopilotDecisions] = await Promise.all([
    query(
      `SELECT run.*, project.name AS project_name, program.name AS program_name,
        version.title AS research_brief_title, version.research_mode,
        (SELECT COUNT(*)::integer FROM agent_steps step WHERE step.run_id = run.id) AS step_count,
        (SELECT COUNT(*)::integer FROM agent_artifacts artifact WHERE artifact.run_id = run.id) AS artifact_count,
        ((SELECT COUNT(*)::integer FROM agent_approval_requests approval
          WHERE approval.run_id = run.id AND approval.status = 'pending')
         +
         (SELECT COUNT(*)::integer FROM agent_scientific_candidate_approvals approval
          WHERE approval.run_id = run.id AND approval.status = 'pending')) AS pending_approval_count
       FROM agent_runs run
       JOIN projects project ON project.id = run.project_id
       JOIN research_programs program ON program.id = run.program_id
       JOIN research_brief_versions version
         ON version.brief_id = run.research_brief_id
        AND version.version = run.research_brief_version
       WHERE run.id = $1`,
      [runId]
    ),
    query("SELECT * FROM agent_steps WHERE run_id = $1 ORDER BY created_at, id", [runId]),
    query("SELECT * FROM agent_requirements WHERE run_id = $1 ORDER BY created_at, id", [runId]),
    query(
      `SELECT artifact.*, version.content, version.source_span_ids, version.proposed_changes
       FROM agent_artifacts artifact
       JOIN agent_artifact_versions version
         ON version.artifact_id = artifact.id AND version.version = artifact.current_version
       WHERE artifact.run_id = $1 ORDER BY artifact.created_at, artifact.id`,
      [runId]
    ),
    query(
      `SELECT approval.*, artifact.artifact_type,
        artifact.current_version AS artifact_version
       FROM agent_approval_requests approval
       JOIN agent_artifacts artifact ON artifact.id = approval.artifact_id
       WHERE approval.run_id = $1 ORDER BY approval.requested_at, approval.id`,
      [runId]
    ),
    query("SELECT * FROM agent_session_events WHERE run_id = $1 ORDER BY sequence", [runId]),
    query("SELECT * FROM agent_workflow_transition_events WHERE run_id = $1 ORDER BY sequence", [runId]),
    query(
      `SELECT id, sequence, step_id, project_id, agent_id, role_id, tool_id, token_id,
        idempotency_key, capability_request_id, capability_authorization_id,
        capability_load_id, status, input_hash, output_hash, output, policy_decision,
        reason_code, duration_ms, created_at
       FROM agent_tool_invocations WHERE run_id = $1 ORDER BY sequence`,
      [runId]
    ),
    query("SELECT * FROM agent_context_manifests WHERE run_id = $1 ORDER BY created_at, id", [runId]),
    query("SELECT * FROM agent_verification_reports WHERE run_id = $1 ORDER BY sequence", [runId]),
    query("SELECT * FROM agent_model_calls WHERE run_id = $1 ORDER BY sequence", [runId]),
    query("SELECT * FROM agent_failure_attributions WHERE run_id = $1 ORDER BY sequence", [runId]),
    query("SELECT * FROM agent_recovery_attempts WHERE run_id = $1 ORDER BY sequence", [runId]),
    query("SELECT * FROM agent_capability_requests WHERE run_id = $1 ORDER BY sequence", [runId]),
    query("SELECT * FROM agent_capability_decisions WHERE run_id = $1 ORDER BY sequence", [runId]),
    query("SELECT * FROM agent_capability_discovery_events WHERE run_id = $1 ORDER BY sequence", [runId]),
    query("SELECT * FROM agent_capability_authorizations WHERE run_id = $1 ORDER BY sequence", [runId]),
    query("SELECT * FROM agent_capability_schema_loads WHERE run_id = $1 ORDER BY sequence", [runId]),
    query("SELECT * FROM agent_capability_lifecycle_events WHERE run_id = $1 ORDER BY sequence", [runId]),
    query("SELECT * FROM agent_capability_skill_requests WHERE run_id = $1 ORDER BY sequence", [runId]),
    query("SELECT * FROM agent_capability_skill_decisions WHERE run_id = $1 ORDER BY sequence", [runId]),
    query("SELECT * FROM agent_capability_skill_authorizations WHERE run_id = $1 ORDER BY sequence", [runId]),
    query("SELECT * FROM agent_capability_skill_loads WHERE run_id = $1 ORDER BY sequence", [runId]),
    query("SELECT * FROM agent_capability_skill_lifecycle_events WHERE run_id = $1 ORDER BY sequence", [runId]),
    query(
      `SELECT memory.*, lifecycle.event_type AS lifecycle_event_type,
        lifecycle.payload AS lifecycle_payload, lifecycle.created_at AS lifecycle_created_at
       FROM agent_memory_items memory
       LEFT JOIN LATERAL (
         SELECT event_type, payload, created_at FROM agent_memory_events event
         WHERE event.memory_id = memory.id
           AND event.event_type IN ('rejected', 'superseded', 'expired', 'archived', 'revoked')
         ORDER BY sequence DESC LIMIT 1
       ) lifecycle ON TRUE
       WHERE memory.created_in_run_id = $1 ORDER BY memory.sequence`,
      [runId]
    ),
    query("SELECT event.* FROM agent_memory_events event JOIN agent_memory_items memory ON memory.id = event.memory_id WHERE memory.created_in_run_id = $1 ORDER BY event.sequence", [runId]),
    query("SELECT * FROM agent_worker_invocations WHERE run_id = $1 ORDER BY sequence", [runId]),
    listRunMemoryManifests(runId),
    listRunAgentMemoryRelations(runId),
    listRunAgentEmbeddingEvaluations(runId),
    listRunAgentEmbeddingEvaluationCases(runId),
    listRunAgentEmbeddingEvaluationSets(runId),
    listRunAgentGraphQueryAudits(runId),
    listRunAgentGraphNodes(runId),
    listRunAgentGraphEdges(runId),
    listRunAgenticRetrievalPlans(runId),
    listRunContextManagementEvents(runId),
    listRunAgentGraphEvaluationCases(runId),
    listRunAgentGraphEvaluationRuns(runId),
    listRunRetrievalFusionAudits(runId),
    listRunRetrievalFusionVerifications(runId),
    listRunAgentCandidates(runId),
    listRunEntropyAudits(runId),
    listRunHumanInterventions(runId),
    listRunCompletions(runId),
    listRunEpisodePackages(runId),
    listContextDeltas({ targetScopeType: "run", targetScopeId: runId }),
    listRunAgentTeamPlans(runId),
    listRunModelProviderRoutingDecisions(runId),
    listRunWorkflowStages(runId),
    listRunScientificCandidateApprovals(runId),
    listRunRequirementReviewEvents(runId),
    listRunAgentProposalExperimentLinks(runId),
    listRunScientificHandoffs(runId),
    listRunContextBranches(runId),
    listRunContextFolds(runId),
    listRunContextCheckpoints(runId),
    listRunContextResumeEvents(runId),
    listRunContextProcessEvaluationCases(runId),
    listRunContextProcessEvaluationRuns(runId),
    listRunContextCompressionRecords(runId),
    listRunCompressionEvaluationCases(runId),
    listRunCompressionEvaluationRuns(runId),
    listRunCompressionEvaluationSets(runId),
    listRunCompressionDivergences(runId),
    listRunCompressionGuidelineCandidates(runId),
    listRunCompressionGuidelineDecisions(runId),
    listRunCompressionProfileDriftEvaluations(runId),
    listRunCompressionProfileRollbacks(runId),
    listRunResearchStateSnapshots(runId),
    listRunConversationCompactionReceipts(runId),
    query("SELECT * FROM agent_run_episode_factors WHERE run_id = $1", [runId]),
    listRunCandidateActions(runId),
    listRunCandidateGeneratorRoutingDecisions(runId),
    listRunOnlineLiteratureSearches(runId),
    listRunAgentMemoryVerifications(runId),
    listRunAgentMemoryPromotionDecisions(runId),
    listRunAutopilotDecisions(runId)
  ]);
  if (!runResult.rowCount) throw new Error("Agent Run not found");
  const contextContractEvaluationResult = await query("SELECT * FROM agent_context_contract_evaluations WHERE run_id = $1 ORDER BY sequence", [runId]);
  const contextDeltaEvaluations = await listRunContextDeltaEvaluations(runId);
  const entropyCleanupActions = await listRunEntropyCleanupActions(runId);
  const episodeExports = (await listRunEpisodeFileExports(runId)).map(toPublicEpisodeFileExport);
  const providerAttemptEvents = await listRunModelProviderAttemptEvents(runId);
  return {
    run: mapRun(runResult.rows[0]),
    steps: stepResult.rows.map(mapStep),
    requirements: requirementResult.rows.map(mapRequirement),
    artifacts: artifactResult.rows.map(mapArtifact),
    approvals: approvalResult.rows.map(mapApproval),
    events: eventResult.rows.map(mapEvent),
    transitions: transitionResult.rows.map(mapTransition),
    toolInvocations: invocationResult.rows.map((row) => ({
      id: row.id,
      sequence: Number(row.sequence),
      stepId: row.step_id,
      projectId: row.project_id,
      agentId: row.agent_id,
      roleId: row.role_id,
      toolId: row.tool_id,
      capabilityRequestId: row.capability_request_id,
      capabilityAuthorizationId: row.capability_authorization_id,
      capabilityLoadId: row.capability_load_id,
      tokenId: row.token_id,
      idempotencyKey: row.idempotency_key,
      status: row.status,
      inputHash: row.input_hash,
      outputHash: row.output_hash,
      output: row.output,
      policyDecision: row.policy_decision,
      reasonCode: row.reason_code,
      durationMs: row.duration_ms,
      createdAt: iso(row.created_at)
    })),
    contextManifests: manifestResult.rows.map(mapContextManifest),
    contextContractEvaluations: contextContractEvaluationResult.rows.map(mapContextContractEvaluation),
    verificationReports: verificationResult.rows.map(mapVerificationReport),
    modelCalls: modelCallResult.rows.map(mapModelCall),
    failureAttributions: failureResult.rows.map(mapFailureAttribution),
    recoveryAttempts: recoveryResult.rows.map(mapRecoveryAttempt),
    capabilityRequests: capabilityRequestResult.rows.map(mapCapabilityRequest),
    capabilityDecisions: capabilityDecisionResult.rows.map(mapCapabilityDecision),
    capabilityDiscoveryEvents: capabilityEventResult.rows.map(mapCapabilityDiscoveryEvent),
    capabilityAuthorizations: capabilityAuthorizationResult.rows.map(mapCapabilityAuthorization),
    capabilityLoads: capabilityLoadResult.rows.map(mapCapabilityLoad),
    capabilityLifecycleEvents: capabilityLifecycleResult.rows.map(mapCapabilityLifecycleEvent),
    skillRequests: skillRequestResult.rows.map(mapSkillRequest),
    skillDecisions: skillDecisionResult.rows.map(mapSkillDecision),
    skillAuthorizations: skillAuthorizationResult.rows.map(mapSkillAuthorization),
    skillLoads: skillLoadResult.rows.map(mapSkillLoad),
    skillLifecycleEvents: skillLifecycleResult.rows.map(mapSkillLifecycleEvent),
    memoryItems: memoryItemResult.rows.map(mapMemoryItem),
    memoryEvents: memoryEventResult.rows.map(mapMemoryEvent),
    memoryManifests,
    memoryRelations,
    memoryVerifications,
    memoryPromotionDecisions,
    autopilotDecisions,
    embeddingEvaluations,
    embeddingEvaluationCases,
    embeddingEvaluationSets,
    graphQueryAudits,
    graphNodes,
    graphEdges,
    agenticRetrieval,
    contextManagementEvents,
    graphEvaluationCases,
    graphEvaluationRuns,
    retrievalFusionAudits,
    fusionVerifications,
    candidates,
    candidateActions,
    candidateGeneratorRoutingDecisions,
    entropyAudits,
    humanInterventions,
    completions,
    episodePackages,
    episodeFactors: episodeFactorResult.rowCount ? {
      runId: episodeFactorResult.rows[0].run_id,
      projectId: episodeFactorResult.rows[0].project_id,
      programId: episodeFactorResult.rows[0].program_id,
      factorVersion: episodeFactorResult.rows[0].factor_version,
      harnessLevel: episodeFactorResult.rows[0].harness_level,
      harnessProfile: episodeFactorResult.rows[0].harness_profile,
      harnessProfileHash: episodeFactorResult.rows[0].harness_profile_hash,
      taskManifest: episodeFactorResult.rows[0].task_manifest,
      taskManifestHash: episodeFactorResult.rows[0].task_manifest_hash,
      initialDataManifest: episodeFactorResult.rows[0].initial_data_manifest,
      initialDataManifestHash: episodeFactorResult.rows[0].initial_data_manifest_hash,
      recordHash: episodeFactorResult.rows[0].record_hash,
      createdAt: iso(episodeFactorResult.rows[0].created_at)
    } : null,
    contextDeltas,
    contextDeltaEvaluations,
    entropyCleanupActions,
    episodeExports,
    teamPlans,
    providerRoutingDecisions,
    providerAttemptEvents,
    workflowStages: workflowStageRuntime.stages,
    workflowStageEvents: workflowStageRuntime.events,
    scientificCandidateApprovals: scientificCandidateApprovalRuntime.approvals,
    scientificCandidateApprovalEvents: scientificCandidateApprovalRuntime.events,
    requirementReviewEvents,
    proposalExperimentLinks,
    scientificRunHandoffs,
    contextBranches,
    contextFolds,
    contextCheckpoints,
    contextResumeEvents,
    contextProcessEvaluationCases,
    contextProcessEvaluationRuns,
    contextCompressionRecords,
    compressionEvaluationCases,
    compressionEvaluationRuns,
    compressionEvaluationSets,
    compressionDivergences,
    compressionGuidelineCandidates,
    compressionGuidelineDecisions,
    compressionProfileDriftEvaluations,
    compressionProfileRollbacks,
    researchStateSnapshots,
    conversationCompactionReceipts,
    onlineLiteratureSearches,
    workerInvocations: workerInvocationResult.rows.map(mapWorkerInvocation)
  };
}

export async function createAgenticBranchStep({ runId, stepId, workerRole, objective, inputRefs = [], allowedTools = [], allowedSkills = [], allowedWorkerCapabilities = [], allowedSources = ["program-library"], informationCutoff, budget, outputSchema, sideEffectLevel = "draft-only", agenticPlanId, agenticBranchId }) {
  await query(
    `INSERT INTO agent_steps (
      id, run_id, parent_step_id, worker_role, objective, input_refs,
      allowed_tools, allowed_skills, allowed_worker_capabilities, allowed_sources,
      information_cutoff, budget, output_schema, side_effect_level, status,
      proposed_state, verified_state, created_at, started_at
    ) VALUES ($1, $2, NULL, $3, $4, $5::jsonb, $6::jsonb, $7::jsonb, $8::jsonb,
      $9::jsonb, $10, $11::jsonb, $12, $13, 'waiting-for-tool', $14::jsonb,
      $15::jsonb, NOW(), NOW())`,
    [stepId, runId, workerRole, objective, JSON.stringify(inputRefs), JSON.stringify(allowedTools), JSON.stringify(allowedSkills), JSON.stringify(allowedWorkerCapabilities), JSON.stringify(allowedSources), informationCutoff, JSON.stringify(budget), outputSchema, sideEffectLevel, JSON.stringify({ agenticPlanId, agenticBranchId, executionTarget: "agentic-tool" }), JSON.stringify({ agenticBranch: true, modelExecutionStarted: false, scientificRecordWritten: false })]
  );
  return stepId;
}

export async function completeAgenticBranchStep({ runId, stepId, status = "completed", verifiedState = {} }) {
  if (!["completed", "failed", "blocked"].includes(status)) throw new Error("Agentic branch Step terminal status is invalid");
  await query(
    `UPDATE agent_steps SET status = $3, verified_state = verified_state || $4::jsonb, completed_at = NOW()
     WHERE id = $1 AND run_id = $2 AND status = 'waiting-for-tool'`,
    [stepId, runId, status, JSON.stringify({ ...verifiedState, agenticBranchCompleted: true })]
  );
  return stepId;
}

export async function createTeamWorkerStep({ runId, stepId, workerRole, objective, inputRefs = [], allowedTools = [], allowedSkills = [], allowedSources = [], informationCutoff, budget, outputSchema, sideEffectLevel = "draft-only", teamPlanId, teamTaskId, attemptNumber }) {
  await query(
    `INSERT INTO agent_steps (
      id, run_id, parent_step_id, worker_role, objective, input_refs,
      allowed_tools, allowed_skills, allowed_worker_capabilities, allowed_sources,
      information_cutoff, budget, output_schema, side_effect_level, status,
      proposed_state, verified_state, created_at, started_at
    ) VALUES ($1,$2,NULL,$3,$4,$5::jsonb,$6::jsonb,$7::jsonb,'[]'::jsonb,$8::jsonb,
      $9,$10::jsonb,$11,$12,'waiting-for-tool',$13::jsonb,$14::jsonb,NOW(),NOW())`,
    [stepId, runId, workerRole, objective, JSON.stringify(inputRefs), JSON.stringify(allowedTools), JSON.stringify(allowedSkills), JSON.stringify(allowedSources), informationCutoff, JSON.stringify(budget), outputSchema, sideEffectLevel, JSON.stringify({ teamPlanId, teamTaskId, attemptNumber, executionTarget: "team-worker" }), JSON.stringify({ teamWorker: true, modelExecutionStarted: false, scientificRecordWritten: false })]
  );
  return stepId;
}

export async function completeTeamWorkerStep({ runId, stepId, status = "completed", verifiedState = {} }) {
  if (!["completed", "failed", "blocked", "cancelled"].includes(status)) throw new Error("Team Worker Step terminal status is invalid");
  await query(
    `UPDATE agent_steps SET status = $3, verified_state = verified_state || $4::jsonb, completed_at = NOW()
     WHERE id = $1 AND run_id = $2 AND status = 'waiting-for-tool'`,
    [stepId, runId, status, JSON.stringify({ ...verifiedState, teamWorkerCompleted: true })]
  );
  return stepId;
}

async function getRawRun(client, runId, lock = false) {
  const result = await client.query(
    `SELECT * FROM agent_runs WHERE id = $1${lock ? " FOR UPDATE" : ""}`,
    [runId]
  );
  if (!result.rowCount) throw new Error("Agent Run not found");
  const row = result.rows[0];
  return {
    id: row.id,
    projectId: row.project_id,
    programId: row.program_id,
    researchBriefId: row.research_brief_id,
    researchBriefVersion: Number(row.research_brief_version),
    status: row.status,
    stateVersion: Number(row.state_version),
    workflowProtocolId: row.workflow_protocol_id,
    workflowProtocolVersion: Number(row.workflow_protocol_version),
    runInstruction: row.run_instruction,
    informationCutoff: iso(row.information_cutoff),
    budget: row.budget,
    modelProviderRef: row.model_provider_ref,
    modelRef: row.model_ref,
    verifiedState: row.verified_state,
    proposedState: row.proposed_state
  };
}

function assertExpectedRun(run, expectedStateVersion, expectedStatus) {
  if (run.stateVersion !== Number(expectedStateVersion)) {
    const error = new Error("Agent Run state changed in another request");
    error.code = "AGENT_RUN_CONFLICT";
    throw error;
  }
  if (expectedStatus && run.status !== expectedStatus) {
    throw new Error(`Agent Run must be ${expectedStatus} for this Harness action`);
  }
}

async function assertFailureEvidenceScope(client, runId, evidence = {}) {
  const checks = [
    ["eventIds", "SELECT id FROM agent_session_events WHERE run_id = $1 AND id = ANY($2::text[])"],
    ["artifactIds", "SELECT id FROM agent_artifacts WHERE run_id = $1 AND id = ANY($2::text[])"],
    ["contextManifestIds", "SELECT id FROM agent_context_manifests WHERE run_id = $1 AND id = ANY($2::text[])"],
    ["toolInvocationIds", "SELECT id FROM agent_tool_invocations WHERE run_id = $1 AND id = ANY($2::text[])"],
    ["workerInvocationIds", "SELECT id FROM agent_worker_invocations WHERE run_id = $1 AND id = ANY($2::text[])"],
    ["modelCallIds", "SELECT id FROM agent_model_calls WHERE run_id = $1 AND id = ANY($2::text[])"],
    ["verificationReportIds", "SELECT id FROM agent_verification_reports WHERE run_id = $1 AND id = ANY($2::text[])"]
  ];
  const outside = {};
  for (const [field, sql] of checks) {
    const requested = [...new Set(evidence[field] || [])];
    if (!requested.length) continue;
    const result = await client.query(sql, [runId, requested]);
    const found = new Set(result.rows.map((row) => row.id));
    const missing = requested.filter((id) => !found.has(id));
    if (missing.length) outside[field] = missing;
  }
  const sourceSpanIds = [...new Set(evidence.sourceSpanIds || [])];
  for (const sourceSpanId of sourceSpanIds) {
    const result = await client.query("SELECT 1 FROM agent_context_manifests WHERE run_id = $1 AND source_span_ids @> $2::jsonb LIMIT 1", [runId, JSON.stringify([sourceSpanId])]);
    if (!result.rowCount) (outside.sourceSpanIds ||= []).push(sourceSpanId);
  }
  const memoryIds = [...new Set(evidence.memoryIds || [])];
  if (memoryIds.length) {
    const result = await client.query("SELECT memory.id FROM agent_memory_items memory JOIN agent_runs run ON run.id = $1 WHERE memory.id = ANY($2::text[]) AND (memory.created_in_run_id = run.id OR memory.project_id = run.project_id OR memory.program_id = run.program_id)", [runId, memoryIds]);
    const found = new Set(result.rows.map((row) => row.id));
    const missing = memoryIds.filter((id) => !found.has(id));
    if (missing.length) outside.memoryIds = missing;
  }
  const checkpointIds = [...new Set(evidence.checkpointIds || [])];
  if (checkpointIds.length) {
    const result = await client.query("SELECT id FROM agent_context_checkpoints WHERE run_id = $1 AND id = ANY($2::text[]) UNION SELECT id FROM agent_step_checkpoints WHERE run_id = $1 AND id = ANY($2::text[])", [runId, checkpointIds]);
    const found = new Set(result.rows.map((row) => row.id));
    const missing = checkpointIds.filter((id) => !found.has(id));
    if (missing.length) outside.checkpointIds = missing;
  }
  const resourceIds = [...new Set(evidence.resourceIds || [])];
  if (resourceIds.length) {
    const result = await client.query("SELECT id FROM agent_sandboxes WHERE run_id = $1 AND id = ANY($2::text[]) UNION SELECT id FROM agent_capability_tokens WHERE run_id = $1 AND id = ANY($2::text[])", [runId, resourceIds]);
    const found = new Set(result.rows.map((row) => row.id));
    const missing = resourceIds.filter((id) => !found.has(id));
    if (missing.length) outside.resourceIds = missing;
  }
  if (Object.keys(outside).length) {
    const error = new Error("Failure Attribution evidence is outside the current Run scope");
    error.code = "FAILURE_EVIDENCE_SCOPE_MISMATCH";
    error.details = { outside };
    throw error;
  }
}

export class PostgresAgentSessionStore {
  async readRunContext(runId) {
    return { run: await getRawRun({ query }, runId) };
  }

  async readPlanningContext(runId) {
    const run = await getRawRun({ query }, runId);
    const briefResult = await query(
      `SELECT * FROM research_brief_versions
       WHERE brief_id = (SELECT research_brief_id FROM agent_runs WHERE id = $1)
         AND version = (SELECT research_brief_version FROM agent_runs WHERE id = $1)`,
      [runId]
    );
    if (!briefResult.rowCount) throw new Error("Research Brief version not found for Agent Run");
    return { run, brief: briefResult.rows[0] };
  }

  async commitPlan(runId, expectedStateVersion, proposal) {
    await withTransaction(async (client) => {
      const run = await getRawRun(client, runId, true);
      assertExpectedRun(run, expectedStateVersion, "created");
      const finalTransition = proposal.transitions.at(-1);
      const policyVersion = `${run.workflowProtocolId}@${run.workflowProtocolVersion}`;
      await client.query(
        `INSERT INTO agent_steps (
          id, run_id, parent_step_id, worker_role, objective, input_refs,
          allowed_tools, allowed_skills, allowed_worker_capabilities, allowed_sources, information_cutoff, budget,
          output_schema, side_effect_level, status, proposed_state,
          verified_state, created_at, started_at, completed_at
        ) VALUES (
          $1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8::jsonb, $9::jsonb, $10::jsonb,
          $11, $12::jsonb, $13, $14, 'completed', $15::jsonb,
          $16::jsonb, NOW(), NOW(), NOW()
        )`,
        [
          proposal.stepId,
          runId,
          proposal.taskEnvelope.parentStepId,
          proposal.taskEnvelope.workerRole,
          proposal.taskEnvelope.objective,
          JSON.stringify(proposal.taskEnvelope.inputRefs),
          JSON.stringify(proposal.taskEnvelope.allowedTools),
          JSON.stringify(proposal.taskEnvelope.allowedSkills || []),
          JSON.stringify(proposal.taskEnvelope.allowedWorkerCapabilities || []),
          JSON.stringify(proposal.taskEnvelope.allowedSources),
          proposal.taskEnvelope.informationCutoff,
          JSON.stringify(proposal.taskEnvelope.budget),
          proposal.taskEnvelope.outputSchema,
          proposal.taskEnvelope.sideEffectLevel,
          JSON.stringify({ artifactId: proposal.artifactId }),
          JSON.stringify({ taskEnvelopeContractValid: true, modelExecutionStarted: false })
        ]
      );
      await client.query(
        `INSERT INTO agent_artifacts (
          id, run_id, step_id, artifact_type, current_version, status,
          required_reviewer, risk_level, created_by_role
        ) VALUES ($1, $2, $3, $4, 1, 'awaiting-review', $5, $6, 'research-supervisor')`,
        [
          proposal.artifactId,
          runId,
          proposal.stepId,
          proposal.artifact.artifactType,
          proposal.artifact.requiredReviewer,
          proposal.artifact.riskLevel
        ]
      );
      await client.query(
        `INSERT INTO agent_artifact_versions (
          id, run_id, step_id, artifact_id, version, content,
          source_span_ids, proposed_changes, created_by_role
        ) VALUES ($1, $2, $3, $4, 1, $5::jsonb, $6::jsonb, $7::jsonb, 'research-supervisor')`,
        [
          makeId("ARV"),
          runId,
          proposal.stepId,
          proposal.artifactId,
          JSON.stringify(proposal.artifact.content),
          JSON.stringify(proposal.artifact.sourceSpanIds),
          JSON.stringify(proposal.artifact.proposedChanges)
        ]
      );
      await client.query(
        `INSERT INTO agent_approval_requests (
          id, run_id, artifact_id, approval_type, requested_action,
          rationale, risk_level, required_reviewer, status, requested_by_role
        ) VALUES (
          $1, $2, $3, 'run-plan', 'approve-run-plan',
          $4, 'workflow-plan', 'researcher', 'pending', 'research-supervisor'
        )`,
        [
          proposal.approvalRequestId,
          runId,
          proposal.artifactId,
          "Confirm that the deterministic Task Plan matches the approved Research Brief before any execution."
        ]
      );
      for (const transition of proposal.transitions) {
        await insertTransition(client, runId, transition, policyVersion);
      }
      await client.query(
        `UPDATE agent_runs
         SET status = $2, proposed_state = $3::jsonb,
             verified_state = verified_state || $4::jsonb,
             state_version = state_version + 1, updated_at = NOW()
         WHERE id = $1`,
        [
          runId,
          finalTransition.toState,
          JSON.stringify({
            planArtifactId: proposal.artifactId,
            pendingApprovalRequestId: proposal.approvalRequestId,
            requestedTransition: "planned"
          }),
          JSON.stringify({
            planContractValidated: true,
            modelExecutionStarted: false,
            scientificRecordWritten: false
          })
        ]
      );
      await transitionRunWorkflowStageWithClient(client, {
        runId,
        stageIndex: 0,
        toStatus: "waiting-approval",
        reason: "run-plan-awaiting-researcher-approval",
        artifactIds: [proposal.artifactId],
        approvalIds: [proposal.approvalRequestId],
        allowMissing: true
      });
      await insertSessionEvent(client, {
        runId,
        stepId: proposal.stepId,
        eventType: "step-completed",
        actorType: "harness",
        payload: { workerRole: proposal.taskEnvelope.workerRole, outputSchema: proposal.taskEnvelope.outputSchema }
      });
      await insertSessionEvent(client, {
        runId,
        stepId: proposal.stepId,
        eventType: "artifact-created",
        actorType: "agent",
        payload: { artifactId: proposal.artifactId, artifactType: proposal.artifact.artifactType, version: 1 }
      });
      await insertSessionEvent(client, {
        runId,
        eventType: "approval-requested",
        actorType: "harness",
        payload: { approvalRequestId: proposal.approvalRequestId, artifactId: proposal.artifactId }
      });
    });
    return getAgentRun(runId);
  }

  async readApprovalContext(approvalRequestId) {
    const result = await query(
      `SELECT approval.*, run.status AS run_status, run.state_version,
        run.workflow_protocol_id, run.workflow_protocol_version,
        run.run_instruction, run.information_cutoff, run.budget,
        run.verified_state, run.proposed_state
       FROM agent_approval_requests approval
       JOIN agent_runs run ON run.id = approval.run_id
       WHERE approval.id = $1`,
      [approvalRequestId]
    );
    if (!result.rowCount) throw new Error("Approval Request not found");
    if (result.rows[0].status !== "pending") throw new Error("Approval Request is already decided");
    const row = result.rows[0];
    return {
      approval: mapApproval(row),
      run: {
        id: row.run_id,
        status: row.run_status,
        stateVersion: Number(row.state_version),
        workflowProtocolId: row.workflow_protocol_id,
        workflowProtocolVersion: Number(row.workflow_protocol_version),
        runInstruction: row.run_instruction,
        informationCutoff: iso(row.information_cutoff),
        budget: row.budget,
        verifiedState: row.verified_state,
        proposedState: row.proposed_state
      }
    };
  }

  async commitApprovalDecision(approvalRequestId, expectedStateVersion, decision, transition) {
    let runId;
    await withTransaction(async (client) => {
      const approvalResult = await client.query(
        `SELECT approval.*, artifact.artifact_type
         FROM agent_approval_requests approval
         JOIN agent_artifacts artifact ON artifact.id = approval.artifact_id
         WHERE approval.id = $1 FOR UPDATE OF approval, artifact`,
        [approvalRequestId]
      );
      if (!approvalResult.rowCount) throw new Error("Approval Request not found");
      const approval = approvalResult.rows[0];
      if (approval.status !== "pending") throw new Error("Approval Request is already decided");
      runId = approval.run_id;
      const run = await getRawRun(client, runId, true);
      assertExpectedRun(run, expectedStateVersion, "waiting-for-researcher");
      const approved = decision.decision === "approved";
      const autopilot = decision.decidedBy === "harness-autopilot";
      const actorType = autopilot ? "harness" : "researcher";
      const actorLabel = autopilot ? "autopilot" : "researcher";
      if (autopilot) {
        if (!decision.autopilotDecisionId) throw new Error("Autopilot approval requires a Policy Decision");
        const policyDecision = await client.query(
          `SELECT run_id, target_type, target_id, decision
           FROM agent_autopilot_decisions WHERE id = $1 FOR SHARE`,
          [decision.autopilotDecisionId]
        );
        const boundDecision = policyDecision.rows[0];
        if (!boundDecision || boundDecision.run_id !== runId || boundDecision.target_type !== "approval"
          || boundDecision.target_id !== approvalRequestId || boundDecision.decision !== "auto-execute") {
          throw new Error("Autopilot approval Decision binding mismatch");
        }
      } else if (decision.autopilotDecisionId) {
        throw new Error("Researcher approval cannot claim an Autopilot Decision");
      }
      await client.query(
        `UPDATE agent_approval_requests
         SET status = $2, decision_reason = $3, researcher_confirmed = TRUE,
             decided_by = $4, autopilot_decision_id = $5, decided_at = NOW()
         WHERE id = $1`,
        [approvalRequestId, decision.decision, decision.reason, autopilot ? "harness-autopilot" : "researcher", decision.autopilotDecisionId || null]
      );
      await client.query(
        `UPDATE agent_artifacts SET status = $2, updated_at = NOW()
         WHERE id = $1`,
        [approval.artifact_id, approved ? "approved" : "rejected"]
      );
      if (approval.approval_type === "scientific-record") {
        const nextState = approved ? "waiting-for-researcher" : "blocked";
        const workflowStage = await findRunWorkflowStageByArtifactWithClient(client, {
          runId,
          artifactId: approval.artifact_id
        });
        if (workflowStage && workflowStage.outputArtifactType === approval.artifact_type) {
          if (workflowStage.status !== "waiting-approval") {
            const error = new Error(`Workflow Stage ${workflowStage.stageId} is ${workflowStage.status}; prior Stage approval is required`);
            error.code = "WORKFLOW_STAGE_NOT_READY";
            throw error;
          }
          await transitionRunWorkflowStageWithClient(client, {
            runId,
            stageIndex: workflowStage.stageIndex,
            toStatus: approved ? "completed" : "blocked",
            reason: approved ? `${actorLabel}-approved-${workflowStage.stageId}` : `${actorLabel}-rejected-${workflowStage.stageId}`,
            actorType,
            artifactIds: [approval.artifact_id],
            approvalIds: [approvalRequestId],
            expectedOutputArtifactType: approval.artifact_type
          });
          if (approved) {
            const nextStage = await transitionRunWorkflowStageWithClient(client, {
              runId,
              stageIndex: workflowStage.stageIndex + 1,
              toStatus: "ready",
              reason: `${workflowStage.stageId}-completed`,
              actorType: "harness",
              allowMissing: true
            });
            if (nextStage?.approvalIds.length) {
              const pendingStageApproval = await client.query(
                `SELECT approval.id, approval.artifact_id
                 FROM agent_approval_requests approval
                 JOIN agent_artifacts artifact ON artifact.id = approval.artifact_id
                 WHERE approval.id = ANY($1::text[])
                   AND approval.status = 'pending'
                   AND artifact.artifact_type = $2
                 ORDER BY approval.requested_at, approval.id LIMIT 1`,
                [nextStage.approvalIds, nextStage.outputArtifactType]
              );
              if (pendingStageApproval.rowCount) {
                await transitionRunWorkflowStageWithClient(client, {
                  runId,
                  stageIndex: nextStage.stageIndex,
                  toStatus: "waiting-approval",
                  reason: "precomputed-stage-output-awaiting-researcher",
                  artifactIds: [pendingStageApproval.rows[0].artifact_id],
                  approvalIds: [pendingStageApproval.rows[0].id],
                  expectedOutputArtifactType: nextStage.outputArtifactType
                });
              }
            }
          }
        }
        if (!approved) {
          await cancelPendingScientificApprovalSiblingsWithClient(client, runId, approvalRequestId);
          await client.query(
            `UPDATE agent_runs
             SET status = 'blocked', outcome = NULL,
                 proposed_state = proposed_state - 'pendingApprovalRequestId',
                 verified_state = verified_state || $2::jsonb,
                 state_version = state_version + 1, updated_at = NOW()
             WHERE id = $1`,
            [runId, JSON.stringify({ scientificRecordApproved: false, approvalDecisionReason: decision.reason })]
          );
          await insertTransition(
            client,
            runId,
            { fromState: run.status, toState: nextState, reason: `${actorLabel}-rejected-finding-draft` },
            `${run.workflowProtocolId}@${run.workflowProtocolVersion}`,
            actorType
          );
        } else {
          await client.query(
            `UPDATE agent_runs
             SET proposed_state = proposed_state - 'pendingApprovalRequestId',
                 verified_state = verified_state || $2::jsonb,
                 state_version = state_version + 1, updated_at = NOW()
             WHERE id = $1`,
            [runId, JSON.stringify({ scientificRecordApproved: true, approvalDecisionReason: decision.reason })]
          );
        }
        await insertSessionEvent(client, {
          runId,
          eventType: `approval-${decision.decision}`,
          actorType,
          payload: {
            approvalRequestId,
            artifactId: approval.artifact_id,
            approvalType: approval.approval_type,
            reason: decision.reason,
            modelExecutionStarted: false,
            scientificRecordWritten: false
          }
        });
        return;
      }
      if (approval.approval_type === "worker-audit") {
        const nextState = approved ? "planned" : "blocked";
        await client.query(
          `UPDATE agent_runs
           SET status = $2, outcome = NULL,
               proposed_state = proposed_state - 'pendingApprovalRequestId',
               verified_state = verified_state || $3::jsonb,
               state_version = state_version + 1, updated_at = NOW()
           WHERE id = $1`,
          [runId, nextState, JSON.stringify({
            workerAuditApproved: approved,
            workerAuditArtifactId: approval.artifact_id,
            approvalDecisionReason: decision.reason,
            scientificRecordWritten: false
          })]
        );
        await insertTransition(
          client,
          runId,
          { fromState: run.status, toState: nextState, reason: approved ? `${actorLabel}-approved-worker-audit` : `${actorLabel}-rejected-worker-audit` },
          `${run.workflowProtocolId}@${run.workflowProtocolVersion}`,
          actorType
        );
        await insertSessionEvent(client, {
          runId,
          eventType: `approval-${decision.decision}`,
          actorType,
          payload: {
            approvalRequestId,
            artifactId: approval.artifact_id,
            approvalType: approval.approval_type,
            reason: decision.reason,
            scientificRecordWritten: false
          }
        });
        return;
      }
      if (approval.approval_type === "online-source-selection") {
        await client.query(
          `UPDATE agent_runs
           SET status = 'planned', outcome = NULL,
               proposed_state = proposed_state - 'pendingApprovalRequestId',
               verified_state = verified_state || $2::jsonb,
               state_version = state_version + 1, updated_at = NOW()
           WHERE id = $1`,
          [runId, JSON.stringify({
            onlineSourceSearchReviewed: true,
            onlineSourceSearchAccepted: approved,
            onlineSourceArtifactId: approval.artifact_id,
            approvalDecisionReason: decision.reason,
            scientificRecordWritten: false
          })]
        );
        await insertTransition(
          client,
          runId,
          { fromState: run.status, toState: "planned", reason: approved ? `${actorLabel}-accepted-online-source-candidates` : `${actorLabel}-rejected-online-source-candidates` },
          `${run.workflowProtocolId}@${run.workflowProtocolVersion}`,
          actorType
        );
        await insertSessionEvent(client, {
          runId,
          eventType: `approval-${decision.decision}`,
          actorType,
          payload: {
            approvalRequestId,
            artifactId: approval.artifact_id,
            approvalType: approval.approval_type,
            reason: decision.reason,
            scientificRecordWritten: false
          }
        });
        return;
      }
      if (approval.approval_type === "run-plan") {
        await transitionRunWorkflowStageWithClient(client, {
          runId,
          stageIndex: 0,
          toStatus: approved ? "completed" : "blocked",
          reason: approved ? `${actorLabel}-approved-run-plan-stage` : `${actorLabel}-rejected-run-plan-stage`,
          actorType,
          artifactIds: [approval.artifact_id],
          approvalIds: [approvalRequestId],
          allowMissing: true
        });
        if (approved) {
          await transitionRunWorkflowStageWithClient(client, {
            runId,
            stageIndex: 1,
            toStatus: "ready",
            reason: "prior-workflow-stage-completed",
            actorType: "harness",
            allowMissing: true
          });
        }
      }
      await client.query(
        `UPDATE agent_runs
         SET status = $2,
             proposed_state = proposed_state - 'pendingApprovalRequestId',
             verified_state = verified_state || $3::jsonb,
             state_version = state_version + 1, updated_at = NOW()
         WHERE id = $1`,
        [
          runId,
          transition.toState,
          JSON.stringify({
            planApproved: approved,
            approvedPlanArtifactId: approved ? approval.artifact_id : null,
            executionStarted: false,
            approvalDecisionReason: decision.reason
          })
        ]
      );
      await insertTransition(
        client,
        runId,
        transition,
        `${run.workflowProtocolId}@${run.workflowProtocolVersion}`,
        actorType
      );
      await insertSessionEvent(client, {
        runId,
        eventType: `approval-${decision.decision}`,
        actorType,
        payload: {
          approvalRequestId,
          artifactId: approval.artifact_id,
          reason: decision.reason,
          modelExecutionStarted: false
        }
      });
    });
    return getAgentRun(runId);
  }

  async startDeterministicExecution(runId, expectedStateVersion, task) {
    let execution;
    await withTransaction(async (client) => {
      const run = await getRawRun(client, runId, true);
      const settledCandidateResume = task.settledCandidateResume === true && run.status === "waiting-for-researcher";
      if (settledCandidateResume) {
        assertExpectedRun(run, expectedStateVersion, "waiting-for-researcher");
        const pendingApprovals = await client.query("SELECT COUNT(*) FROM agent_approval_requests WHERE run_id = $1 AND status = 'pending'", [runId]);
        if (Number(pendingApprovals.rows[0]?.count || 0) !== 0) throw new Error("Candidate retrieval cannot resume while researcher approvals are pending");
      } else {
        assertExpectedRun(run, expectedStateVersion, "planned");
      }
      if (run.verifiedState?.planApproved !== true) {
        throw new Error("Researcher approval is required before execution");
      }
      const protocol = getWorkflowProtocol(run.workflowProtocolId, run.workflowProtocolVersion);
      const workflowStageIndex = Number.isInteger(task.workflowStageIndex) ? task.workflowStageIndex : null;
      if (workflowStageIndex != null) {
        const stage = await assertRunWorkflowStageStatusWithClient(client, {
          runId,
          stageIndex: workflowStageIndex,
          allowedStatuses: ["ready", "in-progress"],
          allowMissing: true
        });
        if (stage?.status === "ready") {
          await transitionRunWorkflowStageWithClient(client, {
            runId,
            stageIndex: workflowStageIndex,
            toStatus: "in-progress",
            reason: "workflow-stage-execution-started",
            allowMissing: true
          });
        }
      }
      const waitingState = task.executionTarget === "worker" ? "waiting-for-worker" : "waiting-for-tool";
      const transitions = [
        ...(settledCandidateResume ? [{ fromState: "waiting-for-researcher", toState: "planned", reason: "candidate-retrieval-settled-review-resume" }] : []),
        { fromState: "planned", toState: "queued", reason: "harness-queued-approved-plan" },
        { fromState: "queued", toState: "leased", reason: "harness-leased-deterministic-step" },
        { fromState: "leased", toState: "running", reason: "harness-started-deterministic-step" },
        { fromState: "running", toState: waitingState, reason: waitingState === "waiting-for-worker" ? "worker-task-envelope-created" : "tool-proxy-request-created" }
      ];
      for (const transition of transitions) {
        assertWorkflowTransition(protocol, transition.fromState, transition.toState);
      }
      await client.query(
        `INSERT INTO agent_steps (
          id, run_id, parent_step_id, worker_role, objective, input_refs,
          allowed_tools, allowed_skills, allowed_worker_capabilities, allowed_sources, information_cutoff, budget,
          output_schema, side_effect_level, status, proposed_state,
          verified_state, created_at, started_at
        ) VALUES ($1, $2, NULL, $3, $4, $5::jsonb, $6::jsonb, $7::jsonb, $8::jsonb, $9::jsonb,
          $10, $11::jsonb, $12, $13, $14, $15::jsonb,
          $16::jsonb, NOW(), NOW())`,
        [
          task.stepId,
          runId,
          task.workerRole,
          task.objective,
          JSON.stringify(task.inputRefs),
          JSON.stringify(task.allowedTools),
          JSON.stringify(task.allowedSkills || []),
          JSON.stringify(task.allowedWorkerCapabilities || []),
          JSON.stringify(task.allowedSources),
          task.informationCutoff,
          JSON.stringify(task.budget),
          task.outputSchema,
          task.sideEffectLevel,
          waitingState,
          JSON.stringify({ toolId: task.toolId || null, workerOperation: task.workerOperation || null, idempotencyKey: task.idempotencyKey }),
          JSON.stringify({ taskContractValid: true, modelExecutionStarted: false, scientificRecordWritten: false })
        ]
      );
      const policyVersion = `${run.workflowProtocolId}@${run.workflowProtocolVersion}`;
      for (const transition of transitions) await insertTransition(client, runId, transition, policyVersion);
      await client.query(
        `UPDATE agent_runs
         SET status = $2, proposed_state = proposed_state || $3::jsonb,
             verified_state = verified_state || $4::jsonb,
             state_version = state_version + 1, updated_at = NOW()
         WHERE id = $1`,
        [
          runId,
          waitingState,
          JSON.stringify({ executionStepId: task.stepId, pendingToolId: task.toolId || null, pendingWorkerOperation: task.workerOperation || null, idempotencyKey: task.idempotencyKey }),
          JSON.stringify({ executionStarted: true, modelExecutionStarted: false, toolRequestCreated: waitingState === "waiting-for-tool", workerTaskCreated: waitingState === "waiting-for-worker" })
        ]
      );
      await insertSessionEvent(client, {
        runId,
        stepId: task.stepId,
        eventType: "step-started",
        actorType: "harness",
        payload: { workerRole: task.workerRole, toolId: task.toolId || null, workerOperation: task.workerOperation || null, executionTarget: task.executionTarget || "tool", sideEffectLevel: task.sideEffectLevel }
      });
      execution = { ...run, status: waitingState, stateVersion: run.stateVersion + 1, projectId: run.projectId, stepId: task.stepId };
    });
    return execution;
  }

  async completeDeterministicExecution(runId, expectedStateVersion, result) {
    await withTransaction(async (client) => {
      const run = await getRawRun(client, runId, true);
      const waitingState = result.executionSource === "worker" ? "waiting-for-worker" : "waiting-for-tool";
      assertExpectedRun(run, expectedStateVersion, waitingState);
      const protocol = getWorkflowProtocol(run.workflowProtocolId, run.workflowProtocolVersion);
      const transitions = [
        { fromState: waitingState, toState: "running", reason: waitingState === "waiting-for-worker" ? "worker-result-received" : "tool-result-received" },
        { fromState: "running", toState: "verifying", reason: waitingState === "waiting-for-worker" ? "worker-result-verification-started" : "tool-result-verification-started" },
        { fromState: "verifying", toState: "waiting-for-researcher", reason: "finding-draft-review-required" }
      ];
      for (const transition of transitions) assertWorkflowTransition(protocol, transition.fromState, transition.toState);
      const createdByRole = result.workerRole || "research-supervisor";
      const artifactType = result.artifactType || "finding";
      const toolIds = result.toolIds || (result.toolId ? [result.toolId] : []);
      const modelExecutionStarted = result.modelExecutionStarted === true;
      const contentSourceSpanIds = [...new Set((result.artifactContent?.sourceSpans || []).map((sourceSpan) => {
        const explicitId = String(sourceSpan?.sourceSpanId || "").trim();
        if (/^[^\s:]+:p[1-9]\d*$/.test(explicitId)) return explicitId;
        const documentId = String(sourceSpan?.documentId || "").trim();
        const pageNumber = Number(sourceSpan?.pageNumber);
        if (!documentId || !Number.isInteger(pageNumber) || pageNumber < 1) throw new Error("Artifact Source Span binding is invalid");
        return `${documentId}:p${pageNumber}`;
      }))].sort();
      const declaredSourceSpanIds = [...new Set(result.sourceSpanIds || [])].sort();
      if (declaredSourceSpanIds.length && JSON.stringify(declaredSourceSpanIds) !== JSON.stringify(contentSourceSpanIds)) {
        throw new Error("Artifact Source Span declaration does not match Tool-derived content");
      }
      await client.query(
        `UPDATE agent_steps
         SET status = 'completed', proposed_state = proposed_state || $2::jsonb,
             verified_state = verified_state || $3::jsonb, completed_at = NOW()
         WHERE id = $1 AND run_id = $4 AND status = $5`,
        [
          result.stepId,
          JSON.stringify({ artifactId: result.artifactId, toolInvocationId: result.toolInvocationId || null, toolInvocationIds: result.toolInvocationIds || [], workerInvocationId: result.workerInvocationId || null }),
          JSON.stringify(waitingState === "waiting-for-worker"
            ? { workerResultSchemaValid: true, workerResultVerified: true, modelExecutionStarted }
            : { toolResultSchemaValid: true, toolProxyVerified: true, modelExecutionStarted }),
          runId,
          waitingState
        ]
      );
      await client.query(
        `INSERT INTO agent_artifacts (
          id, run_id, step_id, artifact_type, current_version, status,
          required_reviewer, risk_level, created_by_role
        ) VALUES ($1, $2, $3, $4, 1, 'awaiting-review', 'researcher',
          $5, $6)`,
        [result.artifactId, runId, result.stepId, artifactType, result.riskLevel || "scientific-record", createdByRole]
      );
      await client.query(
        `INSERT INTO agent_artifact_versions (
          id, run_id, step_id, artifact_id, version, content,
          source_span_ids, proposed_changes, created_by_role
        ) VALUES ($1, $2, $3, $4, 1, $5::jsonb, $6::jsonb, '[]'::jsonb, $7)`,
        [makeId("ARV"), runId, result.stepId, result.artifactId, JSON.stringify(result.artifactContent), JSON.stringify(contentSourceSpanIds), createdByRole]
      );
      const verificationReport = result.verificationReport;
      if (!verificationReport || verificationReport.classification !== "correct") {
        throw new Error("A passing Verifier report is required before a Finding Draft can be queued for review");
      }
      const verificationReportId = makeId("VRF");
      await client.query(
        `INSERT INTO agent_verification_reports (
          id, run_id, step_id, artifact_id, verifier_role, report_version,
          classification, status, findings, requirement_coverage, source_coverage,
          safety_findings, recommended_route, confidence
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10::jsonb,
          $11::jsonb, $12::jsonb, $13, $14)`,
        [
          verificationReportId,
          runId,
          result.stepId,
          result.artifactId,
          verificationReport.verifierRole,
          verificationReport.reportVersion,
          verificationReport.classification,
          verificationReport.status,
          JSON.stringify(verificationReport.findings),
          JSON.stringify(verificationReport.requirementCoverage),
          JSON.stringify(verificationReport.sourceCoverage),
          JSON.stringify(verificationReport.safetyFindings),
          verificationReport.recommendedRoute,
          verificationReport.confidence
        ]
      );
      await client.query(
        `UPDATE agent_requirements
         SET status = 'verified', verified_by = 'verifier-auditor',
             evidence_artifact_ids = $2::jsonb, updated_at = NOW()
         WHERE run_id = $1 AND requirement_type = 'workflow'
           AND statement IN ('approved-brief-version', 'project-program-scope', 'artifact-schema')`,
        [runId, JSON.stringify([result.artifactId])]
      );
      await client.query(
        `INSERT INTO agent_approval_requests (
          id, run_id, artifact_id, approval_type, requested_action,
          rationale, risk_level, required_reviewer, status, requested_by_role
        ) VALUES ($1, $2, $3, $4, $5,
          $6, $7, 'researcher', 'pending', $8)`,
        [result.approvalRequestId, runId, result.artifactId,
          result.approvalType || "scientific-record",
          result.requestedAction || "review-finding-draft",
          result.approvalRationale || "Review the Tool-derived finding before it can inform any scientific record or experiment proposal.",
          result.riskLevel || "scientific-record",
          createdByRole]
      );
      if (Number.isInteger(result.workflowStageIndex)) {
        await transitionRunWorkflowStageWithClient(client, {
          runId,
          stageIndex: result.workflowStageIndex,
          toStatus: "waiting-approval",
          reason: "workflow-stage-output-verified-awaiting-researcher",
          artifactIds: [result.artifactId],
          verificationIds: [verificationReportId],
          approvalIds: [result.approvalRequestId],
          expectedOutputArtifactType: artifactType,
          allowMissing: true
        });
      }
      const policyVersion = `${run.workflowProtocolId}@${run.workflowProtocolVersion}`;
      for (const transition of transitions) await insertTransition(client, runId, transition, policyVersion);
      await client.query(
        `UPDATE agent_runs
         SET status = 'waiting-for-researcher',
             proposed_state = proposed_state || $2::jsonb,
             verified_state = verified_state || $3::jsonb,
             state_version = state_version + 1, updated_at = NOW()
         WHERE id = $1`,
        [
          runId,
          JSON.stringify({ findingArtifactId: result.artifactId, pendingApprovalRequestId: result.approvalRequestId, toolInvocationId: result.toolInvocationId || null, workerInvocationId: result.workerInvocationId || null, contextManifestId: result.contextManifestId, verificationReportId }),
          JSON.stringify({ toolResultVerified: waitingState === "waiting-for-tool", workerResultVerified: waitingState === "waiting-for-worker", verifierPassed: true, modelExecutionStarted, verificationReportId, recoveryPending: false, executionBlocked: false, scientificRecordWritten: false })
        ]
      );
      await insertSessionEvent(client, {
        runId,
        stepId: result.stepId,
        eventType: waitingState === "waiting-for-worker" ? "worker-result-recorded" : "tool-result-recorded",
        actorType: "harness",
        payload: {
          toolId: result.toolId,
          toolIds,
          toolInvocationId: result.toolInvocationId,
          workerInvocationId: result.workerInvocationId || null,
          workerOperation: result.workerOperation || null,
          artifactId: result.artifactId,
          contextManifestId: result.contextManifestId,
          verificationReportId
        }
      });
      await insertSessionEvent(client, {
        runId,
        stepId: result.stepId,
        eventType: "verification-completed",
        actorType: "auditor",
        payload: { verificationReportId, classification: verificationReport.classification, recommendedRoute: verificationReport.recommendedRoute }
      });
      await insertSessionEvent(client, {
        runId,
        stepId: result.stepId,
        eventType: "artifact-created",
        actorType: "agent",
        payload: { artifactId: result.artifactId, artifactType, version: 1, awaitingApproval: true }
      });
      await insertSessionEvent(client, {
        runId,
        eventType: "approval-requested",
        actorType: "harness",
        payload: { approvalRequestId: result.approvalRequestId, artifactId: result.artifactId, approvalType: "scientific-record" }
      });
    });
    return getAgentRun(runId);
  }

  async completeCandidateGenerationExecution(runId, expectedStateVersion, result) {
    await withTransaction(async (client) => {
      const run = await getRawRun(client, runId, true);
      assertExpectedRun(run, expectedStateVersion, "waiting-for-tool");
      const protocol = getWorkflowProtocol(run.workflowProtocolId, run.workflowProtocolVersion);
      const transitions = [
        { fromState: "waiting-for-tool", toState: "running", reason: "model-generation-result-received" },
        { fromState: "running", toState: "verifying", reason: "model-generation-verification-started" },
        { fromState: "verifying", toState: "waiting-for-researcher", reason: "verified-candidate-review-required" }
      ];
      for (const transition of transitions) assertWorkflowTransition(protocol, transition.fromState, transition.toState);
      await client.query(
        `UPDATE agent_steps SET status='completed',
          proposed_state=proposed_state || $2::jsonb,
          verified_state=verified_state || $3::jsonb,
          completed_at=NOW()
         WHERE id=$1 AND run_id=$4 AND status='waiting-for-tool'`,
        [result.stepId, JSON.stringify({ candidateId: result.candidateId, candidateVersionId: result.candidateVersionId, approvalId: result.approvalId, modelCallId: result.modelCallId, contextManifestId: result.contextManifestId }), JSON.stringify({ modelExecutionStarted: true, candidateVerified: true, designVerificationHash: result.verificationHash, scientificRecordWritten: false }), runId]
      );
      const policyVersion = `${run.workflowProtocolId}@${run.workflowProtocolVersion}`;
      for (const transition of transitions) await insertTransition(client, runId, transition, policyVersion);
      await client.query(
        `UPDATE agent_runs SET status='waiting-for-researcher',
          proposed_state=proposed_state || $2::jsonb,
          verified_state=verified_state || $3::jsonb,
          state_version=state_version+1, updated_at=NOW()
         WHERE id=$1`,
        [runId, JSON.stringify({ executionStepId: result.stepId, experimentProposalCandidateId: result.candidateId, pendingScientificCandidateApprovalId: result.approvalId, modelCallId: result.modelCallId, contextManifestId: result.contextManifestId }), JSON.stringify({ modelExecutionStarted: true, experimentDesignGenerated: true, experimentDesignVerified: true, designVerificationHash: result.verificationHash, scientificRecordWritten: false })]
      );
      await insertSessionEvent(client, { runId, stepId: result.stepId, eventType: "model-candidate-generated", actorType: "agent", payload: { candidateId: result.candidateId, candidateVersionId: result.candidateVersionId, approvalId: result.approvalId, modelCallId: result.modelCallId, contextManifestId: result.contextManifestId, verificationHash: result.verificationHash, executionAuthority: "researcher-only", formalRecordWritten: false } });
      await insertSessionEvent(client, { runId, stepId: result.stepId, eventType: "verification-completed", actorType: "auditor", payload: { candidateId: result.candidateId, verificationHash: result.verificationHash, classification: "correct", recommendedRoute: "review" } });
    });
    return getAgentRun(runId);
  }

  async failDeterministicExecution(runId, expectedStateVersion, stepId, error, failureContext = {}) {
    await withTransaction(async (client) => {
      const run = await getRawRun(client, runId, true);
      const waitingState = failureContext.executionSource === "worker" ? "waiting-for-worker" : "waiting-for-tool";
      assertExpectedRun(run, expectedStateVersion, waitingState);
      const protocol = getWorkflowProtocol(run.workflowProtocolId, run.workflowProtocolVersion);
      const routing = failureContext.failureRouting || {
        attributionVersion: "failure-attribution-v1-legacy",
        failureType: "F_UNKNOWN",
        observed: "Execution failed without a versioned Failure Router result",
        expected: "The bounded Step completes or returns an explicit verified limitation",
        evidenceEventIds: [],
        evidence: {},
        evidenceHash: "sha256:legacy",
        alternativeExplanations: [],
        confidence: 0.4,
        nextDiagnosticAction: "Collect additional read-only evidence before choosing recovery",
        recommendedRoute: "fail",
        recoverable: false,
        reasonCodes: [error.code || "EXECUTION_FAILED"],
        failureFingerprint: "sha256:unknown",
        strategyFingerprint: "sha256:unknown",
        strategy: {},
        noProgress: false,
        recoveryAttemptCount: 0,
        maxRecoveryAttempts: 0,
        diagnosticSideEffectLevel: "read-only",
        recoveryPreconditions: ["terminal-evidence-recorded"],
        environmentAdequacy: {},
        terminalStatus: "failed"
      };
      const rawDetails = error.details && typeof error.details === "object" ? error.details : {};
      const serializedDetails = JSON.stringify(rawDetails);
      const detailsSafety = scanForSensitiveData(rawDetails);
      const details = !detailsSafety.safe
        ? { redacted: true, detailHash: routing.evidence?.errorDetailHash || null, redactedPathHashes: routing.evidence?.redactedPathHashes || [] }
        : serializedDetails.length <= 20_000
          ? rawDetails
          : { truncated: true, detailHash: routing.evidence?.errorDetailHash || null, characters: serializedDetails.length };
      const modelExecutionStarted = failureContext.modelExecutionStarted === true || details.modelExecutionStarted === true;
      const failure = { code: error.code || "EXECUTION_FAILED", message: routing.observed || error.message, details };
      const targetStatus = routing.terminalStatus;
      await assertFailureEvidenceScope(client, runId, routing.evidence || {});
      assertWorkflowTransition(protocol, waitingState, targetStatus);
      const attributionId = makeId("FAT");
      await client.query(
        `INSERT INTO agent_failure_attributions (
          id, run_id, step_id, observed, expected, failure_type,
          evidence_event_ids, alternative_explanations, confidence,
          next_diagnostic_action, recommended_route, recoverable, reason_codes,
          failure_fingerprint, strategy_fingerprint, strategy, no_progress,
          recovery_attempt_count, max_recovery_attempts, attribution_version,
          evidence_contract_version, evidence, evidence_hash,
          diagnostic_side_effect_level, recovery_preconditions,
          environment_adequacy
        ) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9, $10,
          $11, $12, $13::jsonb, $14, $15, $16::jsonb, $17, $18, $19, $20,
          $21, $22::jsonb, $23, $24, $25::jsonb, $26::jsonb)`,
        [
          attributionId, runId, stepId, routing.observed, routing.expected, routing.failureType,
          JSON.stringify(routing.evidenceEventIds || []), JSON.stringify(routing.alternativeExplanations || []),
          routing.confidence, routing.nextDiagnosticAction, routing.recommendedRoute, routing.recoverable,
          JSON.stringify(routing.reasonCodes || []), routing.failureFingerprint, routing.strategyFingerprint,
          JSON.stringify(routing.strategy || {}), routing.noProgress === true,
          routing.recoveryAttemptCount, routing.maxRecoveryAttempts,
          routing.attributionVersion || "failure-attribution-v1-legacy",
          routing.evidence?.evidenceVersion || "failure-evidence-legacy",
          JSON.stringify(routing.evidence || {}), routing.evidenceHash || "sha256:legacy",
          routing.diagnosticSideEffectLevel || "read-only",
          JSON.stringify(routing.recoveryPreconditions || []),
          JSON.stringify(routing.environmentAdequacy || {})
        ]
      );
      await client.query(
        `UPDATE agent_steps
         SET status = 'failed', error = $2::jsonb,
             verified_state = verified_state || $4::jsonb, completed_at = NOW()
         WHERE id = $1 AND run_id = $3 AND status = $5`,
        [stepId, JSON.stringify(failure), runId, JSON.stringify({
          modelExecutionStarted,
          contextManifestId: failureContext.contextManifestId || details.contextManifestId || null,
          modelCallId: failureContext.modelCallId || details.modelCallId || null
        }), waitingState]
      );
      await insertTransition(client, runId, { fromState: waitingState, toState: targetStatus, reason: `failure-attributed-${routing.recommendedRoute}` }, `${run.workflowProtocolId}@${run.workflowProtocolVersion}`);
      const terminal = ["failed", "unsafe-invalid"].includes(targetStatus);
      await client.query(
        `UPDATE agent_runs
         SET status = $2, outcome = $3,
             proposed_state = proposed_state || $4::jsonb,
             verified_state = verified_state || $5::jsonb,
             state_version = state_version + 1, updated_at = NOW(),
             completed_at = CASE WHEN $6 THEN NOW() ELSE NULL END
         WHERE id = $1`,
        [runId, targetStatus, targetStatus === "unsafe-invalid" ? "unsafe_invalid" : terminal ? "failed" : null,
          JSON.stringify({ latestFailureAttributionId: attributionId, recommendedRecoveryRoute: routing.recommendedRoute }),
          JSON.stringify({
          executionFailed: terminal,
          executionBlocked: targetStatus === "blocked",
          executionError: routing.observed || error.message,
          executionErrorCode: error.code || "EXECUTION_FAILED",
          executionErrorDetails: details,
          failureAttributed: true,
          latestFailureAttributionId: attributionId,
          modelExecutionStarted,
          contextManifestId: failureContext.contextManifestId || details.contextManifestId || null,
          modelCallId: failureContext.modelCallId || details.modelCallId || null
        }), terminal]
      );
      await insertSessionEvent(client, {
        runId,
        stepId,
        eventType: "failure-attributed",
        actorType: "auditor",
        payload: { ...failure, attributionId, failureType: routing.failureType, recommendedRoute: routing.recommendedRoute, recoverable: routing.recoverable }
      });
    });
    return getAgentRun(runId);
  }

  async acceptRecovery(runId, decision) {
    await withTransaction(async (client) => {
      const run = await getRawRun(client, runId, true);
      assertExpectedRun(run, decision.expectedStateVersion, "blocked");
      const protocol = getWorkflowProtocol(run.workflowProtocolId, run.workflowProtocolVersion);
      assertWorkflowTransition(protocol, "blocked", "planned");
      const attributionResult = await client.query(
        "SELECT * FROM agent_failure_attributions WHERE id = $1 AND run_id = $2",
        [decision.attributionId, runId]
      );
      if (!attributionResult.rowCount) throw new Error("Failure Attribution not found");
      const latestResult = await client.query(
        "SELECT id FROM agent_failure_attributions WHERE run_id = $1 ORDER BY sequence DESC LIMIT 1",
        [runId]
      );
      if (latestResult.rows[0]?.id !== decision.attributionId) throw new Error("Recovery must target the latest Failure Attribution");
      const attribution = attributionResult.rows[0];
      if (!attribution.recoverable) throw new Error("Failure Attribution does not permit recovery");
      if (attribution.recommended_route !== decision.action) throw new Error("Recovery action does not match the attributed route");
      const attemptCountResult = await client.query(
        "SELECT COUNT(*)::integer AS count FROM agent_recovery_attempts WHERE run_id = $1",
        [runId]
      );
      const attemptNumber = Number(attemptCountResult.rows[0].count) + 1;
      const maxAttempts = Number(protocol.retryRevisionBudget.maxRetriesPerStep);
      if (attemptNumber > maxAttempts) throw new Error("Recovery budget is exhausted");
      if (decision.action === "revise-query" && decision.revisedQuery === attribution.strategy?.query) {
        throw new Error("Recovery query must differ from the failed strategy");
      }
      if (decision.action === "reduce-context") {
        const previousCharacters = Number(attribution.strategy?.sourceTextCharacters || 900);
        const previousOutputTokens = Number(attribution.strategy?.maxOutputTokens || 800);
        if (decision.contextProfile.sourceTextCharacters >= previousCharacters
            && decision.contextProfile.maxOutputTokens >= previousOutputTokens) {
          throw new Error("Recovery Context profile must reduce text or output tokens");
        }
      }
      if (decision.action === "retry-provider" && attribution.strategy?.providerRetryAt) {
        const requiredBackoff = Math.max(0, Math.ceil((new Date(attribution.strategy.providerRetryAt).getTime() - Date.now()) / 1000));
        if (decision.backoffSeconds < requiredBackoff) {
          throw new Error(`Provider recovery backoff must be at least ${requiredBackoff} seconds`);
        }
      }
      const recoveryId = makeId("RCV");
      await client.query(
        `INSERT INTO agent_recovery_attempts (
          id, run_id, failure_attribution_id, attempt_number, action,
          change_summary, revised_query, context_profile, backoff_seconds,
          status, created_by
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, 'accepted', 'researcher')`,
        [
          recoveryId, runId, decision.attributionId, attemptNumber, decision.action,
          decision.changeSummary, decision.revisedQuery,
          decision.contextProfile ? JSON.stringify(decision.contextProfile) : null,
          decision.backoffSeconds
        ]
      );
      if (decision.action === "retry-provider") {
        const resumePayload = {
          query: attribution.strategy?.query,
          maxResults: 8,
          modelAssist: attribution.strategy?.modelAssist === true,
          failureAttributionId: decision.attributionId,
          recoveryAttemptId: recoveryId
        };
        const checkpoint = await createRecoveryCheckpointWithClient(client, {
          run,
          attribution,
          recoveryAttemptId: recoveryId,
          resumePayload,
          nextGoal: "Retry the same source-grounded Retrieval under a fresh Worker lease and renewed Provider Circuit permit."
        });
        await scheduleRecoveryJobWithClient(client, {
          runId,
          recoveryAttemptId: recoveryId,
          checkpointId: checkpoint.id,
          dueAt: new Date(Date.now() + decision.backoffSeconds * 1000),
          payload: resumePayload,
          priority: 100,
          maxAttempts: 3
        });
      }
      const recoveryStrategy = {
        action: decision.action,
        revisedQuery: decision.revisedQuery,
        contextProfile: decision.contextProfile,
        backoffSeconds: decision.backoffSeconds,
        changeSummary: decision.changeSummary,
        failureAttributionId: decision.attributionId,
        attemptNumber
      };
      await client.query(
        `UPDATE agent_runs
         SET status = 'planned', outcome = NULL, completed_at = NULL,
             proposed_state = proposed_state || $2::jsonb,
             verified_state = verified_state || $3::jsonb,
             state_version = state_version + 1, updated_at = NOW()
         WHERE id = $1`,
        [runId, JSON.stringify({ recoveryStrategy }), JSON.stringify({
          recoveryAccepted: true,
          recoveryPending: true,
          executionBlocked: false,
          latestRecoveryAttemptId: recoveryId,
          recoveryAttemptCount: attemptNumber
        })]
      );
      await insertTransition(client, runId, { fromState: "blocked", toState: "planned", reason: `researcher-accepted-${decision.action}` }, `${run.workflowProtocolId}@${run.workflowProtocolVersion}`, "researcher");
      await insertSessionEvent(client, {
        runId,
        eventType: "recovery-accepted",
        actorType: "researcher",
        payload: { recoveryId, attributionId: decision.attributionId, action: decision.action, attemptNumber, changeSummary: decision.changeSummary }
      });
    });
    return getAgentRun(runId);
  }

  async createEvidenceDraftFromFinding(runId, expectedStateVersion) {
    let draftCreated = false;
    await withTransaction(async (client) => {
      const run = await getRawRun(client, runId, true);
      assertExpectedRun(run, expectedStateVersion, "waiting-for-researcher");
      const existing = await client.query(
        "SELECT id FROM agent_artifacts WHERE run_id = $1 AND artifact_type = 'evidence-draft' LIMIT 1",
        [runId]
      );
      if (existing.rowCount) throw new Error("An Evidence Draft already exists for this Run");
      const findingResult = await client.query(
        `SELECT artifact.*, version.content
         FROM agent_artifacts artifact
         JOIN agent_artifact_versions version
           ON version.artifact_id = artifact.id AND version.version = artifact.current_version
         WHERE artifact.run_id = $1 AND artifact.artifact_type = 'finding'
           AND artifact.status = 'approved'
         ORDER BY artifact.created_at DESC, artifact.id DESC LIMIT 1`,
        [runId]
      );
      if (!findingResult.rowCount) throw new Error("A researcher-approved literature Finding is required before creating an Evidence Draft");
      const finding = findingResult.rows[0];
      if (finding.content?.findingType !== "literature-retrieval") {
        throw new Error("Only a literature retrieval Finding can create an Evidence Draft");
      }
      const citationReports = finding.content.citationReports || [];
      if (!finding.content.results?.length || !citationReports.length
          || citationReports.some((report) => report.classification !== "correct")) {
        throw new Error("Evidence Draft requires passing field-level Citation Verification");
      }
      const draftArtifactId = makeId("ART");
      const approvalRequestId = makeId("APR");
      const verificationReportId = makeId("VRF");
      const draftContent = {
        draftType: "literature-evidence-v1",
        title: `Evidence Draft: ${finding.content.query}`,
        summary: "Structured literature fields are proposed from verified Source Spans and remain researcher-gated.",
        evidenceBasis: "reported",
        sourceSpanIds: citationReports.map((report) => report.sourceSpanId),
        sourceCitations: citationReports,
        structuredChemistry: finding.content.structuredExtractions || [],
        limitations: (finding.content.structuredExtractions || []).flatMap((extraction) => extraction.unknowns || []),
        sourceFindingArtifactId: finding.id,
        draftOnly: true,
        scientificRecordWritten: false
      };
      await client.query(
        `INSERT INTO agent_artifacts (
          id, run_id, step_id, artifact_type, current_version, status,
          required_reviewer, risk_level, created_by_role
        ) VALUES ($1, $2, $3, 'evidence-draft', 1, 'awaiting-review',
          'researcher', 'scientific-record', 'chemistry-extractor')`,
        [draftArtifactId, runId, finding.step_id]
      );
      await client.query(
        `INSERT INTO agent_artifact_versions (
          id, run_id, step_id, artifact_id, version, content,
          source_span_ids, proposed_changes, created_by_role
        ) VALUES ($1, $2, $3, $4, 1, $5::jsonb, $6::jsonb, '[]'::jsonb, 'chemistry-extractor')`,
        [makeId("ARV"), runId, finding.step_id, draftArtifactId, JSON.stringify(draftContent), JSON.stringify(draftContent.sourceSpanIds)]
      );
      await client.query(
        `INSERT INTO agent_verification_reports (
          id, run_id, step_id, artifact_id, verifier_role, report_version,
          classification, status, findings, requirement_coverage, source_coverage,
          safety_findings, recommended_route, confidence
        ) VALUES ($1, $2, $3, $4, 'verifier-auditor', 'evidence-draft-verifier-v1',
          'correct', 'passed', '[]'::jsonb, $5::jsonb, $6::jsonb,
          '[]'::jsonb, 'awaiting-researcher', 1)`,
        [verificationReportId, runId, finding.step_id, draftArtifactId,
          JSON.stringify([
            { requirement: "reported-content-only", status: draftContent.evidenceBasis === "reported" ? "verified" : "failed" },
            { requirement: "reported-inferred-separation", status: "verified" },
            { requirement: "citation-linked-evidence", status: draftContent.sourceSpanIds.length ? "verified" : "failed" }
          ]),
          JSON.stringify(draftContent.sourceSpanIds.map((sourceId) => ({ sourceId, status: "linked" })))]
      );
      await client.query(
        `INSERT INTO agent_approval_requests (
          id, run_id, artifact_id, approval_type, requested_action,
          rationale, risk_level, required_reviewer, status, requested_by_role
        ) VALUES ($1, $2, $3, 'scientific-record', 'review-evidence-draft',
          $4, 'scientific-record', 'researcher', 'pending', 'chemistry-extractor')`,
        [approvalRequestId, runId, draftArtifactId,
          "Confirm the field-level citations and limitations before this Evidence Draft can enter the formal Evidence Ledger."]
      );
      const evidenceStage = await findRunWorkflowStageByOutputWithClient(client, {
        runId,
        outputArtifactType: "evidence-draft"
      });
      const structuredStage = evidenceStage || await findRunWorkflowStageByOutputWithClient(client, {
        runId,
        outputArtifactType: "structured-extraction"
      });
      if (structuredStage) {
        if (structuredStage.outputArtifactType === "evidence-draft") {
          await transitionRunWorkflowStageWithClient(client, {
            runId,
            stageIndex: structuredStage.stageIndex,
            toStatus: "waiting-approval",
            reason: "mechanistic-evidence-verified-awaiting-researcher",
            artifactIds: [draftArtifactId],
            verificationIds: [verificationReportId],
            approvalIds: [approvalRequestId],
            expectedOutputArtifactType: "evidence-draft"
          });
        } else {
          if (structuredStage.status === "ready") {
            await transitionRunWorkflowStageWithClient(client, {
              runId,
              stageIndex: structuredStage.stageIndex,
              toStatus: "in-progress",
              reason: "structured-extraction-stage-started"
            });
          }
          await appendRunWorkflowStageEvidenceWithClient(client, {
            runId,
            stageIndex: structuredStage.stageIndex,
            reason: "citation-verified-evidence-draft-recorded",
            artifactIds: [draftArtifactId],
            verificationIds: [verificationReportId],
            approvalIds: [approvalRequestId]
          });
        }
      }
      await client.query(
        `UPDATE agent_runs
         SET proposed_state = proposed_state || $2::jsonb,
             verified_state = verified_state || $3::jsonb,
             state_version = state_version + 1, updated_at = NOW()
         WHERE id = $1`,
        [
          runId,
          JSON.stringify({ evidenceDraftArtifactId: draftArtifactId, pendingEvidenceDraftApprovalId: approvalRequestId }),
          JSON.stringify({ citationVerificationPassed: true, evidenceDraftCreated: true, evidenceDraftVerificationReportId: verificationReportId, scientificRecordWritten: false })
        ]
      );
      await insertSessionEvent(client, {
        runId,
        stepId: finding.step_id,
        eventType: "evidence-draft-created",
        actorType: "harness",
        payload: { artifactId: draftArtifactId, sourceFindingArtifactId: finding.id, citationCount: citationReports.length }
      });
      await insertSessionEvent(client, {
        runId,
        eventType: "approval-requested",
        actorType: "harness",
        payload: { approvalRequestId, artifactId: draftArtifactId, approvalType: "scientific-record" }
      });
      draftCreated = true;
    });
    if (!draftCreated) throw new Error("Evidence Draft was not created");
    return getAgentRun(runId);
  }

  async createResearchDraftsFromEvidence(runId, expectedStateVersion) {
    await withTransaction(async (client) => {
      const run = await getRawRun(client, runId, true);
      assertExpectedRun(run, expectedStateVersion, "waiting-for-researcher");
      const existing = await client.query(
        `SELECT artifact_type FROM agent_artifacts
         WHERE run_id = $1 AND artifact_type IN ('hypothesis-draft', 'structured-extraction')`,
        [runId]
      );
      if (existing.rowCount) throw new Error("Hypothesis or Structured Research Drafts already exist for this Run");
      const evidenceResult = await client.query(
        `SELECT artifact.*, version.content
         FROM agent_artifacts artifact
         JOIN agent_artifact_versions version
           ON version.artifact_id = artifact.id AND version.version = artifact.current_version
         WHERE artifact.run_id = $1 AND artifact.artifact_type = 'evidence-draft'
           AND artifact.status = 'approved'
         ORDER BY artifact.created_at DESC, artifact.id DESC LIMIT 1`,
        [runId]
      );
      if (!evidenceResult.rowCount) throw new Error("A researcher-approved Evidence Draft is required before creating research drafts");
      const evidenceArtifact = evidenceResult.rows[0];
      if (evidenceArtifact.content?.draftType !== "literature-evidence-v1") {
        throw new Error("Research drafts require a citation-linked literature Evidence Draft");
      }
      const drafts = buildResearchDrafts({
        runId,
        evidenceDraftArtifactId: evidenceArtifact.id,
        evidenceDraft: evidenceArtifact.content
      });
      const reports = verifyResearchDrafts({
        evidenceDraftArtifactId: evidenceArtifact.id,
        ...drafts
      });
      const researchDraftVerifierPassed = reports.hypothesisReport.classification === "correct"
        && reports.structuredReport.classification === "correct";
      const definitions = [
        {
          artifactId: makeId("ART"),
          artifactType: "hypothesis-draft",
          content: drafts.hypothesisDraft,
          createdByRole: "research-supervisor",
          requestedAction: "review-hypothesis-draft",
          rationale: reports.hypothesisReport.status === "passed"
            ? "Review the Evidence links, scope, limitations and causal uncertainty before any formal Hypothesis write."
            : `Verifier blocked this Hypothesis Draft: ${reports.hypothesisReport.findings.map((finding) => finding.message).join(" ")}`,
          report: reports.hypothesisReport
        },
        {
          artifactId: makeId("ART"),
          artifactType: "structured-extraction",
          content: drafts.structuredDraft,
          createdByRole: "chemistry-extractor",
          requestedAction: "review-reaction-mechanism-draft",
          rationale: reports.structuredReport.status === "passed"
            ? "Review every Reaction/Mechanism field, encoding status, Source Span and unknown before any formal Reaction write."
            : `Verifier blocked this Structured Draft: ${reports.structuredReport.findings.map((finding) => finding.message).join(" ")}`,
          report: reports.structuredReport
        }
      ];
      const approvalIds = [];
      const verificationIds = [];
      for (const definition of definitions) {
        const approvalRequestId = makeId("APR");
        const verificationReportId = makeId("VRF");
        approvalIds.push(approvalRequestId);
        verificationIds.push(verificationReportId);
        await client.query(
          `INSERT INTO agent_artifacts (
            id, run_id, step_id, artifact_type, current_version, status,
            required_reviewer, risk_level, created_by_role
          ) VALUES ($1, $2, $3, $4, 1, 'awaiting-review',
            'researcher', 'scientific-record', $5)`,
          [definition.artifactId, runId, evidenceArtifact.step_id, definition.artifactType, definition.createdByRole]
        );
        await client.query(
          `INSERT INTO agent_artifact_versions (
            id, run_id, step_id, artifact_id, version, content,
            source_span_ids, proposed_changes, created_by_role
          ) VALUES ($1, $2, $3, $4, 1, $5::jsonb, $6::jsonb, '[]'::jsonb, $7)`,
          [makeId("ARV"), runId, evidenceArtifact.step_id, definition.artifactId,
            JSON.stringify(definition.content), JSON.stringify(definition.content.sourceSpanIds || []), definition.createdByRole]
        );
        await client.query(
          `INSERT INTO agent_verification_reports (
            id, run_id, step_id, artifact_id, verifier_role, report_version,
            classification, status, findings, requirement_coverage, source_coverage,
            safety_findings, recommended_route, confidence
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10::jsonb,
            $11::jsonb, $12::jsonb, $13, $14)`,
          [verificationReportId, runId, evidenceArtifact.step_id, definition.artifactId,
            definition.report.verifierRole, definition.report.reportVersion,
            definition.report.classification, definition.report.status,
            JSON.stringify(definition.report.findings), JSON.stringify(definition.report.requirementCoverage),
            JSON.stringify(definition.report.sourceCoverage), JSON.stringify(definition.report.safetyFindings),
            definition.report.recommendedRoute, definition.report.confidence]
        );
        await client.query(
          `INSERT INTO agent_approval_requests (
            id, run_id, artifact_id, approval_type, requested_action,
            rationale, risk_level, required_reviewer, status, requested_by_role
          ) VALUES ($1, $2, $3, 'scientific-record', $4, $5,
            'scientific-record', 'researcher', 'pending', $6)`,
          [approvalRequestId, runId, definition.artifactId, definition.requestedAction, definition.rationale, definition.createdByRole]
        );
        const workflowStage = await findRunWorkflowStageByOutputWithClient(client, {
          runId,
          outputArtifactType: definition.artifactType
        });
        if (workflowStage) {
          if (["ready", "in-progress"].includes(workflowStage.status)) {
            await transitionRunWorkflowStageWithClient(client, {
              runId,
              stageIndex: workflowStage.stageIndex,
              toStatus: "waiting-approval",
              reason: `${definition.artifactType}-verified-awaiting-researcher`,
              artifactIds: [definition.artifactId],
              verificationIds: [verificationReportId],
              approvalIds: [approvalRequestId],
              expectedOutputArtifactType: definition.artifactType
            });
          } else if (workflowStage.status === "pending") {
            await appendRunWorkflowStageEvidenceWithClient(client, {
              runId,
              stageIndex: workflowStage.stageIndex,
              reason: `${definition.artifactType}-precomputed-pending-prior-stage`,
              artifactIds: [definition.artifactId],
              verificationIds: [verificationReportId],
              approvalIds: [approvalRequestId]
            });
          } else {
            const error = new Error(`Workflow Stage ${workflowStage.stageId} cannot accept a new ${definition.artifactType}`);
            error.code = "WORKFLOW_STAGE_NOT_READY";
            throw error;
          }
        }
        await insertSessionEvent(client, {
          runId,
          stepId: evidenceArtifact.step_id,
          eventType: "research-draft-created",
          actorType: "harness",
          payload: { artifactId: definition.artifactId, artifactType: definition.artifactType, verificationReportId }
        });
      }
      await client.query(
        `UPDATE agent_runs
         SET proposed_state = proposed_state || $2::jsonb,
             verified_state = verified_state || $3::jsonb,
             state_version = state_version + 1, updated_at = NOW()
         WHERE id = $1`,
        [runId, JSON.stringify({
          hypothesisDraftArtifactId: definitions[0].artifactId,
          structuredDraftArtifactId: definitions[1].artifactId,
          pendingResearchDraftApprovalIds: approvalIds
        }), JSON.stringify({
          evidenceDraftApproved: true,
          researchDraftVerifierPassed,
          verificationReportIds: verificationIds,
          formalHypothesisWritten: false,
          formalReactionWritten: false
        })]
      );
      await insertSessionEvent(client, {
        runId,
        eventType: "approval-requested",
        actorType: "harness",
        payload: { approvalRequestIds: approvalIds, artifactIds: definitions.map((item) => item.artifactId), approvalType: "scientific-record" }
      });
    });
    return getAgentRun(runId);
  }

  async commitCancellation(runId, expectedStateVersion, cancellation, transition) {
    await withTransaction(async (client) => {
      const run = await getRawRun(client, runId, true);
      assertExpectedRun(run, expectedStateVersion);
      if (["completed", "failed", "cancelled", "unsafe-invalid"].includes(run.status)) {
        throw new Error("Terminal Agent Run cannot be cancelled");
      }
      await client.query(
        `UPDATE agent_approval_requests
         SET status = 'cancelled', decision_reason = $2, researcher_confirmed = TRUE,
             decided_by = 'researcher', decided_at = NOW()
         WHERE run_id = $1 AND status = 'pending'`,
        [runId, cancellation.reason]
      );
      const candidateApprovals = await client.query(
        `SELECT * FROM agent_scientific_candidate_approvals
         WHERE run_id = $1 AND status = 'pending' FOR UPDATE`,
        [runId]
      );
      for (const approval of candidateApprovals.rows) {
        await client.query(
          `UPDATE agent_scientific_candidate_approvals
           SET status = 'cancelled', decision_reason = $2, researcher_confirmed = TRUE,
               decided_by = 'researcher', decided_at = NOW()
           WHERE id = $1`,
          [approval.id, cancellation.reason]
        );
        await client.query(
          `INSERT INTO agent_scientific_candidate_approval_events (
            id, run_id, approval_id, candidate_id, candidate_version_id,
            event_type, actor_type, payload
          ) VALUES ($1, $2, $3, $4, $5, 'cancelled', 'researcher', $6::jsonb)`,
          [makeId("SCE"), runId, approval.id, approval.candidate_id,
            approval.candidate_version_id, JSON.stringify({ reason: cancellation.reason })]
        );
      }
      const openStages = await client.query(
        `SELECT stage_index FROM agent_workflow_stage_instances
         WHERE run_id = $1 AND status NOT IN ('completed', 'cancelled')
         ORDER BY stage_index FOR UPDATE`,
        [runId]
      );
      for (const stage of openStages.rows) {
        await transitionRunWorkflowStageWithClient(client, {
          runId,
          stageIndex: Number(stage.stage_index),
          toStatus: "cancelled",
          reason: "researcher-cancelled-run",
          actorType: "researcher"
        });
      }
      await client.query(
        `UPDATE agent_runs
         SET status = 'cancelled', outcome = 'cancelled',
             verified_state = verified_state || $2::jsonb,
             state_version = state_version + 1, updated_at = NOW(), completed_at = NOW()
         WHERE id = $1`,
        [runId, JSON.stringify({ cancelledByResearcher: true, cancellationReason: cancellation.reason })]
      );
      await insertTransition(
        client,
        runId,
        transition,
        `${run.workflowProtocolId}@${run.workflowProtocolVersion}`,
        "researcher"
      );
      await insertSessionEvent(client, {
        runId,
        eventType: "run-cancelled",
        actorType: "researcher",
        payload: { reason: cancellation.reason }
      });
    });
    return getAgentRun(runId);
  }
}
