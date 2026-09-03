export const AGENT_ROLE_IDS = Object.freeze([
  "research-supervisor",
  "retrieval-worker",
  "chemistry-extractor",
  "verifier-auditor"
]);

export const AGENT_SIDE_EFFECT_LEVELS = Object.freeze([
  "read-only",
  "draft-only",
  "researcher-confirmed",
  "high-risk"
]);

export const AGENT_RUN_STATUSES = Object.freeze([
  "created",
  "planned",
  "queued",
  "leased",
  "running",
  "waiting-for-tool",
  "waiting-for-worker",
  "waiting-for-review",
  "waiting-for-researcher",
  "verifying",
  "retrying",
  "recovering",
  "blocked",
  "completed",
  "failed",
  "cancelled",
  "unsafe-invalid"
]);

export const AGENT_STEP_STATUSES = Object.freeze([
  "created",
  "queued",
  "running",
  "waiting-for-tool",
  "waiting-for-worker",
  "waiting-for-review",
  "waiting-for-researcher",
  "verifying",
  "completed",
  "failed",
  "cancelled",
  "unsafe-invalid"
]);

export const AGENT_ARTIFACT_TYPES = Object.freeze([
  "task-plan",
  "finding",
  "structured-extraction",
  "evidence-draft",
  "hypothesis-draft",
  "experiment-proposal",
  "result-analysis",
  "review",
  "verification-report"
]);

export const AGENT_ARTIFACT_STATUSES = Object.freeze([
  "draft",
  "proposed",
  "awaiting-verification",
  "verified",
  "awaiting-review",
  "approved",
  "rejected"
]);

export const AGENT_APPROVAL_STATUSES = Object.freeze([
  "pending",
  "approved",
  "rejected",
  "cancelled"
]);

export class AgentContractValidationError extends Error {
  constructor(message, field) {
    super(message);
    this.name = "AgentContractValidationError";
    this.field = field;
  }
}

function text(value, field, { required = true, max = 4000 } = {}) {
  const normalized = String(value ?? "").trim();
  if (required && !normalized) {
    throw new AgentContractValidationError(`${field} is required`, field);
  }
  if (normalized.length > max) {
    throw new AgentContractValidationError(`${field} must be ${max} characters or fewer`, field);
  }
  return normalized;
}

function choice(value, field, allowed) {
  const normalized = text(value, field, { max: 120 });
  if (!allowed.includes(normalized)) {
    throw new AgentContractValidationError(`${field} is not supported`, field);
  }
  return normalized;
}

function integer(value, field, { min, max }) {
  const normalized = Number(value);
  if (!Number.isInteger(normalized) || normalized < min || normalized > max) {
    throw new AgentContractValidationError(
      `${field} must be an integer between ${min} and ${max}`,
      field
    );
  }
  return normalized;
}

function stringList(value, field, { maxItems = 100 } = {}) {
  if (!Array.isArray(value)) {
    throw new AgentContractValidationError(`${field} must be an array`, field);
  }
  const normalized = value.map((entry, index) => text(entry, `${field}.${index}`, { max: 500 }));
  if (normalized.length > maxItems) {
    throw new AgentContractValidationError(`${field} must contain ${maxItems} entries or fewer`, field);
  }
  if (new Set(normalized).size !== normalized.length) {
    throw new AgentContractValidationError(`${field} cannot contain duplicates`, field);
  }
  return normalized;
}

function objectList(value, field, { maxItems = 100 } = {}) {
  if (!Array.isArray(value)) throw new AgentContractValidationError(`${field} must be an array`, field);
  if (value.length > maxItems) throw new AgentContractValidationError(`${field} must contain ${maxItems} entries or fewer`, field);
  return value.map((entry, index) => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) throw new AgentContractValidationError(`${field}.${index} must be an object`, `${field}.${index}`);
    return entry;
  });
}

function ratio(value, field, defaultValue) {
  const normalized = Number(value ?? defaultValue);
  if (!Number.isFinite(normalized) || normalized < 0 || normalized > 1) throw new AgentContractValidationError(`${field} must be between 0 and 1`, field);
  return normalized;
}

export function validateAgentRunInput(input = {}) {
  return {
    researchBriefId: text(input.researchBriefId, "researchBriefId", { max: 200 }),
    researchBriefVersion: integer(input.researchBriefVersion, "researchBriefVersion", {
      min: 1,
      max: 1_000_000
    }),
    workflowProtocolId: text(
      input.workflowProtocolId,
      "workflowProtocolId",
      { max: 200 }
    ),
    harnessLevel: choice(input.harnessLevel ?? "H4", "harnessLevel", ["H0", "H1", "H2", "H3", "H4"]),
    runInstruction: text(input.runInstruction, "runInstruction", { max: 8000 }),
    idempotencyKey: text(input.idempotencyKey, "idempotencyKey", { max: 240 }),
    budget: {
      maxTokens: integer(input.budget?.maxTokens ?? 12000, "budget.maxTokens", {
        min: 1000,
        max: 2_000_000
      }),
      maxToolCalls: integer(input.budget?.maxToolCalls ?? 20, "budget.maxToolCalls", {
        min: 0,
        max: 10_000
      }),
      maxDurationSeconds: integer(
        input.budget?.maxDurationSeconds ?? 900,
        "budget.maxDurationSeconds",
        { min: 30, max: 604_800 }
      ),
      maxSteps: integer(input.budget?.maxSteps ?? 20, "budget.maxSteps", {
        min: 1,
        max: 1_000
      })
    }
  };
}

export function validateTaskEnvelope(input = {}) {
  return {
    runId: text(input.runId, "runId", { max: 200 }),
    parentStepId: text(input.parentStepId, "parentStepId", { required: false, max: 200 }) || null,
    workerRole: choice(input.workerRole, "workerRole", AGENT_ROLE_IDS),
    objective: text(input.objective, "objective", { max: 8000 }),
    inputRefs: stringList(input.inputRefs ?? [], "inputRefs"),
    allowedTools: stringList(input.allowedTools ?? [], "allowedTools"),
    allowedSkills: stringList(input.allowedSkills ?? [], "allowedSkills"),
    allowedWorkerCapabilities: stringList(input.allowedWorkerCapabilities ?? [], "allowedWorkerCapabilities"),
    allowedSources: stringList(input.allowedSources ?? [], "allowedSources"),
    informationCutoff: new Date(input.informationCutoff).toISOString(),
    budget: {
      maxToolCalls: integer(input.budget?.maxToolCalls ?? 0, "budget.maxToolCalls", {
        min: 0,
        max: 10_000
      }),
      maxTokens: integer(input.budget?.maxTokens ?? 1000, "budget.maxTokens", {
        min: 1,
        max: 2_000_000
      }),
      maxDurationSeconds: integer(
        input.budget?.maxDurationSeconds ?? 60,
        "budget.maxDurationSeconds",
        { min: 1, max: 604_800 }
      )
    },
    outputSchema: text(input.outputSchema, "outputSchema", { max: 200 }),
    sideEffectLevel: choice(
      input.sideEffectLevel,
      "sideEffectLevel",
      AGENT_SIDE_EFFECT_LEVELS
    )
  };
}

export function validateArtifactInput(input = {}) {
  if (!input.content || typeof input.content !== "object" || Array.isArray(input.content)) {
    throw new AgentContractValidationError("content must be an object", "content");
  }
  return {
    runId: text(input.runId, "runId", { max: 200 }),
    stepId: text(input.stepId, "stepId", { max: 200 }),
    artifactType: choice(input.artifactType, "artifactType", AGENT_ARTIFACT_TYPES),
    content: input.content,
    sourceSpanIds: stringList(input.sourceSpanIds ?? [], "sourceSpanIds"),
    proposedChanges: Array.isArray(input.proposedChanges) ? input.proposedChanges : [],
    riskLevel: text(input.riskLevel, "riskLevel", { max: 120 }),
    requiredReviewer: text(input.requiredReviewer, "requiredReviewer", { max: 120 })
  };
}

export function validateApprovalDecisionInput(input = {}) {
  const decision = choice(input.decision, "decision", ["approved", "rejected"]);
  if (input.researcherConfirmed !== true) {
    throw new AgentContractValidationError(
      "researcherConfirmed is required for an approval decision",
      "researcherConfirmed"
    );
  }
  return {
    decision,
    reason: text(input.reason, "reason", { max: 4000 }),
    researcherConfirmed: true
  };
}

export function validateRequirementDecisionInput(input = {}) {
  if (input.researcherConfirmed !== true) {
    throw new AgentContractValidationError("researcherConfirmed is required for a Requirement decision", "researcherConfirmed");
  }
  return {
    expectedCurrentStatus: choice(input.expectedCurrentStatus, "expectedCurrentStatus", ["pending", "limited", "failed"]),
    status: choice(input.status, "status", ["verified", "limited", "failed"]),
    reason: text(input.reason, "reason", { max: 4000 }),
    evidenceArtifactIds: stringList(input.evidenceArtifactIds ?? [], "evidenceArtifactIds", { maxItems: 100 }),
    evidenceCandidateVersionIds: stringList(input.evidenceCandidateVersionIds ?? [], "evidenceCandidateVersionIds", { maxItems: 100 }),
    researcherConfirmed: true
  };
}

export function validateScientificRunHandoffInput(input = {}) {
  if (input.researcherConfirmed !== true) {
    throw new AgentContractValidationError("researcherConfirmed is required for a scientific Run handoff", "researcherConfirmed");
  }
  return {
    researcherInstruction: text(input.researcherInstruction, "researcherInstruction", { max: 8000 }),
    reason: text(input.reason, "reason", { max: 4000 }),
    idempotencyKey: text(input.idempotencyKey, "idempotencyKey", { max: 240 }),
    researcherConfirmed: true
  };
}

export function validateRunCancellationInput(input = {}) {
  return {
    reason: text(input.reason, "reason", { max: 4000 }),
    researcherConfirmed: input.researcherConfirmed === true
      ? true
      : (() => {
          throw new AgentContractValidationError(
            "researcherConfirmed is required to cancel a Run",
            "researcherConfirmed"
          );
        })()
  };
}

export function validateKillSwitchInput(input = {}) {
  if (input.researcherConfirmed !== true) {
    throw new AgentContractValidationError(
      "researcherConfirmed is required to activate the Run kill switch",
      "researcherConfirmed"
    );
  }
  return {
    reason: text(input.reason, "reason", { max: 4000 }),
    idempotencyKey: input.idempotencyKey == null
      ? null
      : text(input.idempotencyKey, "idempotencyKey", { max: 240 }),
    researcherConfirmed: true
  };
}

export function validateSecurityScopeRevocationInput(input = {}) {
  if (input.researcherConfirmed !== true) {
    throw new AgentContractValidationError(
      "researcherConfirmed is required to revoke a security scope",
      "researcherConfirmed"
    );
  }
  const scopeType = choice(input.scopeType, "scopeType", [
      "agent", "run", "project", "tool", "server", "credential", "provider"
    ]);
  const scopeId = text(input.scopeId, "scopeId", { max: 240 });
  if (scopeType === "credential" && !/^vault:\/\/[a-zA-Z0-9][a-zA-Z0-9._-]{0,80}\/[a-zA-Z0-9][a-zA-Z0-9._-]{0,120}$/.test(scopeId)) {
    throw new AgentContractValidationError("credential scopeId must be an opaque vault:// reference", "scopeId");
  }
  return {
    scopeType,
    scopeId,
    reason: text(input.reason, "reason", { max: 4000 }),
    idempotencyKey: text(input.idempotencyKey, "idempotencyKey", { max: 240 }),
    researcherConfirmed: true
  };
}

export function validateLiteratureRetrievalInput(input = {}) {
  const query = text(input.query, "query", { max: 200 });
  if (query.length < 2) {
    throw new AgentContractValidationError("query must contain at least 2 characters", "query");
  }
  return {
    query,
    maxResults: integer(input.maxResults ?? 8, "maxResults", { min: 1, max: 20 })
  };
}

export function validateRetrievalEvaluationCaseInput(input = {}) {
  if (input.researcherConfirmed !== true) {
    throw new AgentContractValidationError(
      "researcherConfirmed is required to register a Retrieval Evaluation Case",
      "researcherConfirmed"
    );
  }
  const expectedSourceSpanIds = stringList(input.expectedSourceSpanIds ?? [], "expectedSourceSpanIds", { maxItems: 50 });
  const requiredTerms = stringList(input.requiredTerms ?? [], "requiredTerms", { maxItems: 50 });
  if (!expectedSourceSpanIds.length) {
    throw new AgentContractValidationError("expectedSourceSpanIds must contain at least one Source Span", "expectedSourceSpanIds");
  }
  if (!requiredTerms.length) {
    throw new AgentContractValidationError("requiredTerms must contain at least one term", "requiredTerms");
  }
  return {
    sourceRunId: text(input.sourceRunId, "sourceRunId", { max: 200 }),
    name: text(input.name, "name", { max: 200 }),
    query: text(input.query, "query", { max: 200 }),
    expectedSourceSpanIds,
    requiredTerms,
    expectedUnknownTerms: stringList(input.expectedUnknownTerms ?? [], "expectedUnknownTerms", { maxItems: 50 }),
    forbiddenTerms: stringList(input.forbiddenTerms ?? [], "forbiddenTerms", { maxItems: 50 }),
    maxTotalTokens: integer(input.maxTotalTokens ?? 12_000, "maxTotalTokens", { min: 1000, max: 2_000_000 }),
    idempotencyKey: text(input.idempotencyKey, "idempotencyKey", { max: 240 }),
    researcherConfirmed: true
  };
}

export function validateRecoveryDecisionInput(input = {}) {
  if (input.researcherConfirmed !== true) {
    throw new AgentContractValidationError(
      "researcherConfirmed is required to accept a Recovery Decision",
      "researcherConfirmed"
    );
  }
  const action = choice(input.action, "action", ["reduce-context", "revise-query", "retry-provider"]);
  const revisedQuery = text(input.revisedQuery, "revisedQuery", { required: false, max: 200 }) || null;
  const contextProfile = action === "reduce-context"
    ? {
        sourceTextCharacters: integer(input.contextProfile?.sourceTextCharacters ?? 250, "contextProfile.sourceTextCharacters", { min: 100, max: 900 }),
        maxOutputTokens: integer(input.contextProfile?.maxOutputTokens ?? 300, "contextProfile.maxOutputTokens", { min: 100, max: 800 })
      }
    : null;
  if (action === "revise-query" && (!revisedQuery || revisedQuery.length < 2)) {
    throw new AgentContractValidationError("revisedQuery is required for query revision", "revisedQuery");
  }
  return {
    attributionId: text(input.attributionId, "attributionId", { max: 200 }),
    expectedStateVersion: integer(input.expectedStateVersion, "expectedStateVersion", { min: 1, max: 1_000_000 }),
    action,
    changeSummary: text(input.changeSummary, "changeSummary", { max: 2000 }),
    revisedQuery,
    contextProfile,
    backoffSeconds: action === "retry-provider"
      ? integer(input.backoffSeconds ?? 5, "backoffSeconds", { min: 1, max: 300 })
      : 0,
    researcherConfirmed: true
  };
}

export function validateRecoveryJobCancellationInput(input = {}) {
  if (input.researcherConfirmed !== true) {
    throw new AgentContractValidationError(
      "researcherConfirmed is required to cancel a Recovery Job",
      "researcherConfirmed"
    );
  }
  return {
    reason: text(input.reason, "reason", { max: 2000 }),
    researcherConfirmed: true
  };
}

export function validateDeadLetterRequeueInput(input = {}) {
  if (input.researcherConfirmed !== true) {
    throw new AgentContractValidationError(
      "researcherConfirmed is required to requeue a dead-letter Recovery Job",
      "researcherConfirmed"
    );
  }
  return {
    checkpointId: text(input.checkpointId, "checkpointId", { max: 200 }),
    expectedRunStateVersion: integer(input.expectedRunStateVersion, "expectedRunStateVersion", { min: 1, max: 1_000_000 }),
    reason: text(input.reason, "reason", { max: 2000 }),
    researcherConfirmed: true
  };
}

export function validateCapabilityRequestInput(input = {}) {
  const capability = text(input.capability, "capability", { max: 500 });
  if (capability.length < 3) {
    throw new AgentContractValidationError("capability must contain at least 3 characters", "capability");
  }
  const requiredScopes = stringList(input.requiredScopes ?? [], "requiredScopes", { maxItems: 20 });
  if (!requiredScopes.length) {
    throw new AgentContractValidationError("requiredScopes must contain at least one scope", "requiredScopes");
  }
  return {
    stepId: text(input.stepId, "stepId", { max: 200 }),
    agentId: text(input.agentId, "agentId", { max: 200 }),
    roleId: choice(input.roleId, "roleId", AGENT_ROLE_IDS),
    expectedRunStateVersion: integer(input.expectedRunStateVersion, "expectedRunStateVersion", { min: 1, max: 1_000_000 }),
    serverDomain: text(input.serverDomain, "serverDomain", { max: 120 }),
    capability,
    operation: choice(input.operation, "operation", ["read", "search", "extract", "verify", "draft"]),
    target: text(input.target, "target", { max: 1000 }),
    requiredInputs: stringList(input.requiredInputs ?? [], "requiredInputs", { maxItems: 20 }),
    expectedOutput: text(input.expectedOutput, "expectedOutput", { max: 1000 }),
    requiredScopes,
    sideEffectLevel: choice(input.sideEffectLevel, "sideEffectLevel", AGENT_SIDE_EFFECT_LEVELS),
    privacyScope: choice(input.privacyScope, "privacyScope", ["project", "program", "public"]),
    latencyClass: choice(input.latencyClass, "latencyClass", ["interactive", "background"]),
    reason: text(input.reason, "reason", { max: 2000 }),
    maxCandidates: integer(input.maxCandidates ?? 3, "maxCandidates", { min: 1, max: 3 }),
    schemaTokenBudget: integer(input.schemaTokenBudget ?? 800, "schemaTokenBudget", { min: 128, max: 2000 }),
    idempotencyKey: text(input.idempotencyKey, "idempotencyKey", { max: 240 }),
    discoveryRound: integer(input.discoveryRound ?? 1, "discoveryRound", { min: 1, max: 3 })
  };
}

export function validateCapabilityEvaluationCaseInput(input = {}) {
  if (input.researcherConfirmed !== true) throw new AgentContractValidationError("researcherConfirmed is required for a Capability Evaluation Case", "researcherConfirmed");
  if (!input.definition || typeof input.definition !== "object" || Array.isArray(input.definition)
    || JSON.stringify(input.definition).length > 12000) {
    throw new AgentContractValidationError("definition must be a bounded object", "definition");
  }
  return {
    resourceType: choice(input.resourceType, "resourceType", ["tool", "skill"]),
    resourceId: text(input.resourceId, "resourceId", { max: 240 }),
    resourceVersion: text(input.resourceVersion, "resourceVersion", { max: 80 }),
    name: text(input.name, "name", { max: 240 }),
    split: choice(input.split, "split", ["calibration", "held-out"]),
    definition: input.definition,
    reason: text(input.reason, "reason", { max: 2000 }),
    idempotencyKey: text(input.idempotencyKey, "idempotencyKey", { max: 240 }),
    researcherConfirmed: true
  };
}

export function validateCapabilityEvaluationRunInput(input = {}) {
  if (input.researcherConfirmed !== true) throw new AgentContractValidationError("researcherConfirmed is required for a Capability Evaluation Run", "researcherConfirmed");
  return {
    reason: text(input.reason, "reason", { max: 2000 }),
    idempotencyKey: text(input.idempotencyKey, "idempotencyKey", { max: 240 }),
    researcherConfirmed: true
  };
}

export function validateCapabilityEvaluationSetInput(input = {}) {
  if (input.researcherConfirmed !== true) throw new AgentContractValidationError("researcherConfirmed is required for a Capability Evaluation Set", "researcherConfirmed");
  const evaluationRunIds = stringList(input.evaluationRunIds ?? [], "evaluationRunIds", { maxItems: 20 });
  if (evaluationRunIds.length < 2) throw new AgentContractValidationError("evaluationRunIds must include at least two Runs", "evaluationRunIds");
  return {
    resourceType: choice(input.resourceType, "resourceType", ["tool", "skill"]),
    resourceId: text(input.resourceId, "resourceId", { max: 240 }),
    resourceVersion: text(input.resourceVersion, "resourceVersion", { max: 80 }),
    evaluationRunIds,
    reason: text(input.reason, "reason", { max: 2000 }),
    idempotencyKey: text(input.idempotencyKey, "idempotencyKey", { max: 240 }),
    researcherConfirmed: true
  };
}

export function validateCapabilityDeploymentDecisionInput(input = {}) {
  if (input.researcherConfirmed !== true) throw new AgentContractValidationError("researcherConfirmed is required for a Capability deployment decision", "researcherConfirmed");
  return {
    evaluationSetId: text(input.evaluationSetId, "evaluationSetId", { max: 240 }),
    expectedResourceHash: text(input.expectedResourceHash, "expectedResourceHash", { max: 100 }),
    expectedSetHash: text(input.expectedSetHash, "expectedSetHash", { max: 100 }),
    action: choice(input.action, "action", ["activate", "deactivate", "reject"]),
    reason: text(input.reason, "reason", { max: 2000 }),
    idempotencyKey: text(input.idempotencyKey, "idempotencyKey", { max: 240 }),
    researcherConfirmed: true
  };
}

export function validateCapabilityFallbackDecisionInput(input = {}) {
  if (input.researcherConfirmed !== true) throw new AgentContractValidationError("researcherConfirmed is required for a Capability fallback decision", "researcherConfirmed");
  return {
    requestId: text(input.requestId, "requestId", { max: 240 }),
    resourceType: choice(input.resourceType, "resourceType", ["tool", "skill"]),
    primaryResourceId: text(input.primaryResourceId, "primaryResourceId", { max: 240 }),
    fallbackResourceId: text(input.fallbackResourceId, "fallbackResourceId", { max: 240 }),
    primaryEvaluationSetId: text(input.primaryEvaluationSetId, "primaryEvaluationSetId", { max: 240 }),
    fallbackEvaluationSetId: text(input.fallbackEvaluationSetId, "fallbackEvaluationSetId", { max: 240 }),
    decision: choice(input.decision, "decision", ["allow", "deny"]),
    expectedRequestHash: text(input.expectedRequestHash, "expectedRequestHash", { max: 100 }),
    reason: text(input.reason, "reason", { max: 2000 }),
    idempotencyKey: text(input.idempotencyKey, "idempotencyKey", { max: 240 }),
    researcherConfirmed: true
  };
}

export function validateOnlineLiteratureSearchInput(input = {}) {
  if (input.researcherConfirmed !== true) throw new AgentContractValidationError("researcherConfirmed is required before transmitting an online literature query", "researcherConfirmed");
  const query = text(input.query, "query", { max: 500 });
  if (query.length < 2) throw new AgentContractValidationError("query must contain at least 2 characters", "query");
  const providers = stringList(input.providers ?? ["chemrxiv", "crossref", "openalex"], "providers", { maxItems: 4 });
  if (!providers.length || providers.some((provider) => !["chemrxiv", "crossref", "openalex", "google-scholar"].includes(provider))) throw new AgentContractValidationError("providers contains an unsupported scholarly source", "providers");
  const queryVariants = Array.isArray(input.queryVariants)
    ? input.queryVariants.map((variant, index) => ({ purpose: text(variant?.purpose, `queryVariants[${index}].purpose`, { max: 80 }), query: text(variant?.query, `queryVariants[${index}].query`, { max: 500 }) }))
    : [];
  if (queryVariants.length > 3 || (queryVariants.length && new Set(queryVariants.map((variant) => variant.purpose)).size !== queryVariants.length)) throw new AgentContractValidationError("queryVariants must contain at most three distinct purposes", "queryVariants");
  return {
    expectedRunStateVersion: integer(input.expectedRunStateVersion, "expectedRunStateVersion", { min: 1, max: 1_000_000 }),
    query,
    queryPrivacy: choice(input.queryPrivacy, "queryPrivacy", ["public"]),
    providers,
    queryVariants,
    maxResults: integer(input.maxResults ?? 10, "maxResults", { min: 1, max: 100 }),
    resolveOpenAccess: input.resolveOpenAccess !== false,
    reason: text(input.reason, "reason", { max: 2000 }),
    idempotencyKey: text(input.idempotencyKey, "idempotencyKey", { max: 240 }),
    researcherConfirmed: true
  };
}

export function validateOnlineLiteratureCandidateDecisionInput(input = {}) {
  if (input.researcherConfirmed !== true) throw new AgentContractValidationError("researcherConfirmed is required for an online literature Candidate decision", "researcherConfirmed");
  return {
    decision: choice(input.decision, "decision", ["selected-for-acquisition", "rejected"]),
    expectedCandidateHash: text(input.expectedCandidateHash, "expectedCandidateHash", { max: 100 }),
    reason: text(input.reason, "reason", { max: 2000 }),
    idempotencyKey: text(input.idempotencyKey, "idempotencyKey", { max: 240 }),
    researcherConfirmed: true
  };
}

export function validateOnlineLiteratureAcquisitionInput(input = {}) {
  if (input.researcherConfirmed !== true) throw new AgentContractValidationError("researcherConfirmed is required for open-access acquisition", "researcherConfirmed");
  return {
    candidateDecisionId: text(input.candidateDecisionId, "candidateDecisionId", { max: 240 }),
    expectedCandidateHash: text(input.expectedCandidateHash, "expectedCandidateHash", { max: 100 }),
    reason: text(input.reason, "reason", { max: 2000 }),
    idempotencyKey: text(input.idempotencyKey, "idempotencyKey", { max: 240 }),
    researcherConfirmed: true
  };
}

export function validateMemoryCandidateInput(input = {}) {
  if (!input.content || typeof input.content !== "object" || Array.isArray(input.content)) {
    throw new AgentContractValidationError("content must be an object", "content");
  }
  if (JSON.stringify(input.content).length > 12000) {
    throw new AgentContractValidationError("content must be 12000 characters or fewer", "content");
  }
  const informationCutoff = input.informationCutoff == null || input.informationCutoff === ""
    ? null
    : new Date(input.informationCutoff);
  if (informationCutoff && !Number.isFinite(informationCutoff.getTime())) {
    throw new AgentContractValidationError("informationCutoff must be a valid timestamp", "informationCutoff");
  }
  const confidence = Number(input.confidence ?? 0);
  const importance = Number(input.importance ?? 0);
  if (!Number.isFinite(confidence) || confidence < 0 || confidence > 1) throw new AgentContractValidationError("confidence must be between 0 and 1", "confidence");
  if (!Number.isFinite(importance) || importance < 0 || importance > 1) throw new AgentContractValidationError("importance must be between 0 and 1", "importance");
  return {
    scopeType: choice(input.scopeType, "scopeType", ["agent-private", "run-shared", "project"]),
    scopeId: text(input.scopeId, "scopeId", { max: 240 }),
    memoryType: choice(input.memoryType, "memoryType", ["working", "episodic", "semantic", "procedural", "preference"]),
    content: input.content,
    sourceRefs: stringList(input.sourceRefs ?? [], "sourceRefs", { maxItems: 50 }),
    confidence,
    importance,
    informationCutoff: informationCutoff ? informationCutoff.toISOString() : null,
    ownerAgentId: text(input.ownerAgentId, "ownerAgentId", { required: false, max: 200 }) || null,
    createdInStepId: text(input.createdInStepId, "createdInStepId", { required: false, max: 200 }) || null
  };
}

export function validateMemoryVerificationInput(input = {}) {
  return {
    reason: text(input.reason, "reason", { max: 2000 }),
    idempotencyKey: text(input.idempotencyKey, "idempotencyKey", { max: 240 })
  };
}

export function validateMemoryAccessGrantInput(input = {}) {
  const expiresAt = input.expiresAt == null || input.expiresAt === "" ? null : new Date(input.expiresAt);
  if (expiresAt && !Number.isFinite(expiresAt.getTime())) {
    throw new AgentContractValidationError("expiresAt must be a valid timestamp", "expiresAt");
  }
  return {
    memoryId: text(input.memoryId, "memoryId", { max: 240 }),
    projectId: text(input.projectId, "projectId", { max: 240 }),
    programId: text(input.programId, "programId", { max: 240 }),
    granteeAgentId: text(input.granteeAgentId, "granteeAgentId", { max: 240 }),
    granteeRoleId: choice(input.granteeRoleId, "granteeRoleId", AGENT_ROLE_IDS),
    accessLevel: choice(input.accessLevel ?? "read", "accessLevel", ["read", "append"]),
    reason: text(input.reason, "reason", { max: 2000 }),
    expiresAt: expiresAt ? expiresAt.toISOString() : null
  };
}

export function validateMemoryPromotionInput(input = {}) {
  if (input.researcherConfirmed !== true) {
    throw new AgentContractValidationError("researcherConfirmed is required for Memory promotion", "researcherConfirmed");
  }
  const expectedCandidateHash = text(input.expectedCandidateHash, "expectedCandidateHash", { max: 100 });
  const expectedVerificationHash = text(input.expectedVerificationHash, "expectedVerificationHash", { max: 100 });
  if (!/^sha256:[a-f0-9]{64}$/i.test(expectedCandidateHash) || !/^sha256:[a-f0-9]{64}$/i.test(expectedVerificationHash)) throw new AgentContractValidationError("Memory promotion hashes must be full SHA-256 values", "expectedCandidateHash");
  return {
    verificationId: text(input.verificationId, "verificationId", { max: 240 }),
    expectedCandidateHash,
    expectedVerificationHash,
    targetScopeType: choice(input.targetScopeType, "targetScopeType", ["project", "program"]),
    targetScopeId: text(input.targetScopeId, "targetScopeId", { max: 240 }),
    projectId: text(input.projectId, "projectId", { required: false, max: 240 }) || null,
    programId: text(input.programId, "programId", { required: false, max: 240 }) || null,
    verifiedBy: text(input.verifiedBy, "verifiedBy", { required: false, max: 240 }) || "researcher",
    reason: text(input.reason, "reason", { max: 2000 }),
    idempotencyKey: text(input.idempotencyKey, "idempotencyKey", { max: 240 }),
    researcherConfirmed: true
  };
}

export function validateUserPreferenceInput(input = {}) {
  if (input.researcherConfirmed !== true) throw new AgentContractValidationError("researcherConfirmed is required to remember a preference", "researcherConfirmed");
  const key = text(input.key, "key", { max: 120 });
  const value = text(input.value, "value", { max: 4000 });
  return {
    key,
    value,
    applicability: stringList(input.applicability ?? [], "applicability", { maxItems: 20 }),
    reason: text(input.reason, "reason", { max: 2000 }),
    idempotencyKey: text(input.idempotencyKey, "idempotencyKey", { max: 240 }),
    researcherConfirmed: true
  };
}

export function validateUserPreferenceRevisionInput(input = {}) {
  return validateUserPreferenceInput(input);
}

export function validateConversationRequestInput(input = {}) {
  return {
    message: text(input.message, "message", { max: 8000 }),
    privacy: choice(input.privacy ?? "private-local", "privacy", ["private-local", "public-safe"]),
    idempotencyKey: text(input.idempotencyKey, "idempotencyKey", { max: 240 })
  };
}

export function validateConversationBriefApprovalInput(input = {}) {
  if (input.researcherConfirmed !== true) throw new AgentContractValidationError("researcherConfirmed is required to approve a Conversation Brief", "researcherConfirmed");
  if (!input.brief || typeof input.brief !== "object" || Array.isArray(input.brief)) throw new AgentContractValidationError("brief is required", "brief");
  return {
    brief: input.brief,
    runInstruction: text(input.runInstruction, "runInstruction", { max: 8000 }),
    harnessLevel: choice(input.harnessLevel ?? "H4", "harnessLevel", ["H0", "H1", "H2", "H3", "H4"]),
    budget: {
      maxTokens: integer(input.budget?.maxTokens ?? 12000, "budget.maxTokens", { min: 1000, max: 1000000 }),
      maxToolCalls: integer(input.budget?.maxToolCalls ?? 20, "budget.maxToolCalls", { min: 1, max: 5000 }),
      maxDurationSeconds: integer(input.budget?.maxDurationSeconds ?? 900, "budget.maxDurationSeconds", { min: 60, max: 604800 }),
      maxSteps: integer(input.budget?.maxSteps ?? 20, "budget.maxSteps", { min: 1, max: 1000 })
    },
    reason: text(input.reason, "reason", { max: 2000 }),
    idempotencyKey: text(input.idempotencyKey, "idempotencyKey", { max: 240 }),
    researcherConfirmed: true
  };
}

export function validateConversationPlanDiscoveryInput(input = {}) {
  if (input.researcherConfirmed !== true) throw new AgentContractValidationError("researcherConfirmed is required for the Conversation plan decision", "researcherConfirmed");
  const decision = choice(input.decision, "decision", ["approved", "rejected"]);
  const startDiscovery = decision === "approved" && input.startDiscovery !== false;
  const publicQuery = input.publicQuery == null || input.publicQuery === "" ? "" : text(input.publicQuery, "publicQuery", { max: 2000 });
  const providers = stringList(input.providers ?? [], "providers", { maxItems: 4 });
  const queryVariants = Array.isArray(input.queryVariants)
    ? input.queryVariants.map((variant, index) => ({ purpose: text(variant?.purpose, `queryVariants[${index}].purpose`, { max: 80 }), query: text(variant?.query, `queryVariants[${index}].query`, { max: 500 }) }))
    : [];
  if (queryVariants.length > 3 || (queryVariants.length && new Set(queryVariants.map((variant) => variant.purpose)).size !== queryVariants.length)) throw new AgentContractValidationError("queryVariants must contain at most three distinct purposes", "queryVariants");
  if (startDiscovery && input.publicQueryConfirmed !== true) throw new AgentContractValidationError("publicQueryConfirmed is required before external discovery", "publicQueryConfirmed");
  if (startDiscovery && (!publicQuery || !providers.length)) throw new AgentContractValidationError("A public-safe query and provider are required to start discovery", "publicQuery");
  if (providers.some((provider) => !["chemrxiv", "crossref", "openalex", "google-scholar"].includes(provider))) throw new AgentContractValidationError("Unsupported scholarly provider", "providers");
  return {
    decision,
    startDiscovery,
    publicQuery,
    publicQueryConfirmed: input.publicQueryConfirmed === true,
    providers,
    queryVariants,
    maxResults: integer(input.maxResults ?? 8, "maxResults", { min: 1, max: 100 }),
    reason: text(input.reason, "reason", { max: 2000 }),
    idempotencyKey: text(input.idempotencyKey, "idempotencyKey", { max: 240 }),
    researcherConfirmed: true
  };
}

export function validateConversationRetrievalInput(input = {}) {
  if (input.researcherConfirmed !== true) throw new AgentContractValidationError("researcherConfirmed is required to continue Conversation retrieval", "researcherConfirmed");
  const retrievalMode = choice(input.retrievalMode ?? "lexical", "retrievalMode", ["lexical", "agentic"]);
  const allowedChannels = stringListOrEmpty(input.allowedChannels, "allowedChannels", 4);
  if (allowedChannels.some((channel) => !["lexical", "dense", "graph", "structure"].includes(channel))) throw new AgentContractValidationError("Conversation retrieval channel is not available for the literature path", "allowedChannels");
  return {
    query: text(input.query, "query", { max: 2000 }),
    maxResults: integer(input.maxResults ?? 8, "maxResults", { min: 1, max: 20 }),
    modelAssist: input.modelAssist === true,
    retrievalMode,
    allowedChannels: retrievalMode === "agentic" ? [...new Set(["lexical", ...allowedChannels])] : ["lexical"],
    maxRounds: integer(input.maxRounds ?? 3, "maxRounds", { min: 1, max: 3 }),
    reason: text(input.reason, "reason", { max: 2000 }),
    idempotencyKey: text(input.idempotencyKey, "idempotencyKey", { max: 240 }),
    researcherConfirmed: true
  };
}

export function validateConversationWorkflowAdvanceInput(input = {}) {
  if (input.researcherConfirmed !== true) throw new AgentContractValidationError("researcherConfirmed is required to advance the Conversation Workflow", "researcherConfirmed");
  return {
    query: input.query == null || input.query === "" ? "" : text(input.query, "query", { max: 2000 }),
    maxResults: integer(input.maxResults ?? 8, "maxResults", { min: 1, max: 20 }),
    maxActions: integer(input.maxActions ?? 8, "maxActions", { min: 1, max: 12 }),
    reason: text(input.reason, "reason", { max: 2000 }),
    idempotencyKey: text(input.idempotencyKey, "idempotencyKey", { max: 240 }),
    researcherConfirmed: true
  };
}

export function validateTeamExecutionInput(input = {}) {
  return {
    taskKeys: stringList(input.taskKeys ?? [], "taskKeys", { maxItems: 8 }),
    retryDecisionId: input.retryDecisionId == null || input.retryDecisionId === "" ? null : text(input.retryDecisionId, "retryDecisionId", { max: 240 }),
    idempotencyKey: text(input.idempotencyKey, "idempotencyKey", { max: 240 })
  };
}

export function validateTeamCancellationInput(input = {}) {
  if (input.researcherConfirmed !== true) throw new AgentContractValidationError("researcherConfirmed is required to cancel a Team Plan", "researcherConfirmed");
  return { reason: text(input.reason, "reason", { max: 2000 }), idempotencyKey: text(input.idempotencyKey, "idempotencyKey", { max: 240 }), researcherConfirmed: true };
}

export function validateTeamRetryInput(input = {}) {
  if (input.researcherConfirmed !== true) throw new AgentContractValidationError("researcherConfirmed is required to retry a Team Task", "researcherConfirmed");
  return {
    taskKey: text(input.taskKey, "taskKey", { max: 240 }),
    changedStrategy: text(input.changedStrategy, "changedStrategy", { max: 2000 }),
    revisedObjective: input.revisedObjective == null || input.revisedObjective === "" ? null : text(input.revisedObjective, "revisedObjective", { max: 4000 }),
    reason: text(input.reason, "reason", { max: 2000 }),
    idempotencyKey: text(input.idempotencyKey, "idempotencyKey", { max: 240 }),
    researcherConfirmed: true
  };
}

export function validateMemoryLifecycleInput(input = {}) {
  if (input.researcherConfirmed !== true) {
    throw new AgentContractValidationError("researcherConfirmed is required for Memory lifecycle changes", "researcherConfirmed");
  }
  return {
    action: choice(input.action, "action", ["expire", "archive", "revoke"]),
    reason: text(input.reason, "reason", { max: 2000 }),
    idempotencyKey: text(input.idempotencyKey, "idempotencyKey", { max: 240 }),
    researcherConfirmed: true
  };
}

export function validateMemoryRelationInput(input = {}) {
  if (input.researcherConfirmed !== true) {
    throw new AgentContractValidationError("researcherConfirmed is required for Memory relationships", "researcherConfirmed");
  }
  const sourceMemoryId = text(input.sourceMemoryId, "sourceMemoryId", { max: 240 });
  const targetMemoryId = text(input.targetMemoryId, "targetMemoryId", { max: 240 });
  if (sourceMemoryId === targetMemoryId) {
    throw new AgentContractValidationError("Memory relationship endpoints must be different", "targetMemoryId");
  }
  const sourceRefs = stringList(input.sourceRefs ?? [], "sourceRefs", { maxItems: 50 });
  if (!sourceRefs.length) {
    throw new AgentContractValidationError("sourceRefs must contain at least one provenance reference", "sourceRefs");
  }
  return {
    sourceMemoryId,
    targetMemoryId,
    relationshipType: choice(input.relationshipType, "relationshipType", ["supersedes", "supports", "contradicts", "derived-from"]),
    rationale: text(input.rationale, "rationale", { max: 2000 }),
    sourceRefs,
    createdBy: text(input.createdBy, "createdBy", { required: false, max: 240 }) || "researcher",
    idempotencyKey: text(input.idempotencyKey, "idempotencyKey", { max: 240 }),
    researcherConfirmed: true
  };
}

export function validateMemoryManifestInput(input = {}) {
  const softTokenBudget = integer(input.softTokenBudget ?? 1200, "softTokenBudget", { min: 128, max: 10000 });
  const hardTokenLimit = integer(input.hardTokenLimit ?? 3000, "hardTokenLimit", { min: 128, max: 20000 });
  if (hardTokenLimit < softTokenBudget) {
    throw new AgentContractValidationError("hardTokenLimit cannot be lower than softTokenBudget", "hardTokenLimit");
  }
  const relationshipTokenBudget = integer(
    input.relationshipTokenBudget ?? Math.min(600, hardTokenLimit),
    "relationshipTokenBudget",
    { min: 64, max: 10000 }
  );
  if (relationshipTokenBudget > hardTokenLimit) {
    throw new AgentContractValidationError("relationshipTokenBudget cannot exceed hardTokenLimit", "relationshipTokenBudget");
  }
  return {
    agentId: text(input.agentId, "agentId", { max: 240 }),
    roleId: choice(input.roleId, "roleId", AGENT_ROLE_IDS),
    purpose: text(input.purpose, "purpose", { max: 2000 }),
    queryText: input.queryText == null || input.queryText === "" ? "" : text(input.queryText, "queryText", { max: 2000 }),
    softTokenBudget,
    hardTokenLimit,
    relationshipTokenBudget,
    maxItems: integer(input.maxItems ?? 20, "maxItems", { min: 1, max: 100 }),
    idempotencyKey: text(input.idempotencyKey, "idempotencyKey", { max: 240 })
  };
}

export function validateMemoryManifestDecisionInput(input = {}) {
  if (input.researcherConfirmed !== true) {
    throw new AgentContractValidationError("researcherConfirmed is required for Memory Manifest decisions", "researcherConfirmed");
  }
  const action = choice(input.action, "action", ["use-bounded", "increase-budget", "include-selected", "cancel"]);
  return {
    action,
    requestedMemoryIds: stringList(input.requestedMemoryIds ?? [], "requestedMemoryIds", { maxItems: 100 }),
    requestedSoftTokenBudget: action === "increase-budget"
      ? integer(input.requestedSoftTokenBudget, "requestedSoftTokenBudget", { min: 128, max: 20000 })
      : null,
    reason: text(input.reason, "reason", { max: 2000 }),
    idempotencyKey: text(input.idempotencyKey, "idempotencyKey", { max: 240 }),
    researcherConfirmed: true
  };
}

export function validateEmbeddingProfileDecisionInput(input = {}) {
  if (input.researcherConfirmed !== true) {
    throw new AgentContractValidationError("researcherConfirmed is required for Embedding Profile decisions", "researcherConfirmed");
  }
  const expectedProfileContentHash = text(input.expectedProfileContentHash, "expectedProfileContentHash", { max: 80 });
  const expectedEvaluationHash = text(input.expectedEvaluationHash, "expectedEvaluationHash", { max: 80 });
  const modelDigest = text(input.modelDigest, "modelDigest", { max: 64 });
  if (!/^sha256:[a-f0-9]{64}$/i.test(expectedProfileContentHash)) {
    throw new AgentContractValidationError("expectedProfileContentHash must be a SHA-256 hash", "expectedProfileContentHash");
  }
  if (!/^sha256:[a-f0-9]{64}$/i.test(expectedEvaluationHash)) {
    throw new AgentContractValidationError("expectedEvaluationHash must be a SHA-256 hash", "expectedEvaluationHash");
  }
  if (!/^[a-f0-9]{64}$/i.test(modelDigest)) {
    throw new AgentContractValidationError("modelDigest must be the full Ollama manifest digest", "modelDigest");
  }
  return {
    evaluationId: text(input.evaluationId, "evaluationId", { max: 240 }),
    decision: choice(input.decision, "decision", ["approved", "rejected"]),
    expectedProfileContentHash,
    expectedEvaluationHash,
    modelDigest: modelDigest.toLowerCase(),
    reason: text(input.reason, "reason", { max: 2000 }),
    idempotencyKey: text(input.idempotencyKey, "idempotencyKey", { max: 240 }),
    researcherConfirmed: true
  };
}

export function validatePromptEvaluationInput(input = {}) {
  return {
    reason: text(input.reason, "reason", { max: 2000 }),
    idempotencyKey: text(input.idempotencyKey, "idempotencyKey", { max: 240 })
  };
}

export function validatePromptDeploymentDecisionInput(input = {}) {
  if (input.researcherConfirmed !== true) throw new AgentContractValidationError("researcherConfirmed is required for Prompt deployment", "researcherConfirmed");
  const expectedDefinitionContentHash = text(input.expectedDefinitionContentHash, "expectedDefinitionContentHash", { max: 80 });
  const expectedEvaluationHash = text(input.expectedEvaluationHash, "expectedEvaluationHash", { max: 80 });
  if (!/^[a-f0-9]{64}$/i.test(expectedDefinitionContentHash) || !/^[a-f0-9]{64}$/i.test(expectedEvaluationHash)) throw new AgentContractValidationError("Prompt deployment hashes must be 64-character SHA-256 hex values", "expectedDefinitionContentHash");
  return {
    evaluationId: text(input.evaluationId, "evaluationId", { max: 240 }),
    action: choice(input.action, "action", ["rollout", "rollback"]),
    expectedDefinitionContentHash,
    expectedEvaluationHash,
    reason: text(input.reason, "reason", { max: 2000 }),
    idempotencyKey: text(input.idempotencyKey, "idempotencyKey", { max: 240 }),
    researcherConfirmed: true
  };
}

export function validateEnvironmentObservationRequestInput(input = {}) {
  if (input.researcherConfirmed !== true) throw new AgentContractValidationError("researcherConfirmed is required for Environment Observation", "researcherConfirmed");
  return {
    reason: text(input.reason, "reason", { max: 2000 }),
    idempotencyKey: text(input.idempotencyKey, "idempotencyKey", { max: 240 }),
    researcherConfirmed: true
  };
}

export function validateVectorIndexProfileInput(input = {}) {
  if (input.researcherConfirmed !== true) throw new AgentContractValidationError("researcherConfirmed is required for Vector Index Profile preparation", "researcherConfirmed");
  return {
    embeddingProfileId: text(input.embeddingProfileId, "embeddingProfileId", { max: 120 }),
    embeddingProfileVersion: integer(input.embeddingProfileVersion, "embeddingProfileVersion", { min: 1, max: 1000000 }),
    expectedDimensions: integer(input.expectedDimensions, "expectedDimensions", { min: 2, max: 4096 }),
    reason: text(input.reason, "reason", { max: 2000 }),
    idempotencyKey: text(input.idempotencyKey, "idempotencyKey", { max: 240 }),
    researcherConfirmed: true
  };
}

export function validateVectorIndexActionInput(input = {}) {
  if (input.researcherConfirmed !== true) throw new AgentContractValidationError("researcherConfirmed is required for Vector Index actions", "researcherConfirmed");
  return { reason: text(input.reason, "reason", { max: 2000 }), idempotencyKey: text(input.idempotencyKey, "idempotencyKey", { max: 240 }), researcherConfirmed: true };
}

export function validateVectorIndexDeploymentDecisionInput(input = {}) {
  if (input.researcherConfirmed !== true) throw new AgentContractValidationError("researcherConfirmed is required for Vector Index deployment", "researcherConfirmed");
  const hashes = ["expectedProfileHash", "expectedBuildHash", "expectedParityHash"].map((field) => [field, text(input[field], field, { max: 120 })]);
  if (hashes.some(([, value]) => !/^sha256:[a-f0-9]{64}$/.test(value))) throw new AgentContractValidationError("Vector Index deployment hashes must be SHA-256", "expectedProfileHash");
  return {
    buildId: text(input.buildId, "buildId", { max: 240 }),
    parityRunId: text(input.parityRunId, "parityRunId", { max: 240 }),
    action: choice(input.action, "action", ["activate", "deactivate", "reject"]),
    expectedProfileHash: hashes[0][1],
    expectedBuildHash: hashes[1][1],
    expectedParityHash: hashes[2][1],
    reason: text(input.reason, "reason", { max: 2000 }),
    idempotencyKey: text(input.idempotencyKey, "idempotencyKey", { max: 240 }),
    researcherConfirmed: true
  };
}

export function validateProgramGraphLandscapeCreateInput(input = {}) {
  if (input.researcherConfirmed !== true) throw new AgentContractValidationError("researcherConfirmed is required for Program Graph Landscape creation", "researcherConfirmed");
  const projectIds = stringList(input.projectIds ?? [], "projectIds", { maxItems: 20 });
  if (!projectIds.length) throw new AgentContractValidationError("projectIds must contain at least one Project", "projectIds");
  const informationCutoff = text(input.informationCutoff, "informationCutoff", { max: 80 });
  if (Number.isNaN(Date.parse(informationCutoff))) throw new AgentContractValidationError("informationCutoff must be an ISO timestamp", "informationCutoff");
  if (new Date(informationCutoff) > new Date()) throw new AgentContractValidationError("informationCutoff cannot be in the future", "informationCutoff");
  return { projectIds, informationCutoff: new Date(informationCutoff).toISOString(), reason: text(input.reason, "reason", { max: 2000 }), idempotencyKey: text(input.idempotencyKey, "idempotencyKey", { max: 240 }), researcherConfirmed: true };
}

export function validateProgramGraphLandscapeDecisionInput(input = {}) {
  if (input.researcherConfirmed !== true) throw new AgentContractValidationError("researcherConfirmed is required for Program Graph Landscape decisions", "researcherConfirmed");
  const expectedSummaryHash = text(input.expectedSummaryHash, "expectedSummaryHash", { max: 120 });
  const expectedVerificationHash = text(input.expectedVerificationHash, "expectedVerificationHash", { max: 120 });
  if (![expectedSummaryHash, expectedVerificationHash].every((value) => /^sha256:[a-f0-9]{64}$/.test(value))) throw new AgentContractValidationError("Program Graph Landscape decision hashes must be SHA-256", "expectedSummaryHash");
  return { decision: choice(input.decision, "decision", ["approved", "rejected"]), expectedSummaryHash, expectedVerificationHash, reason: text(input.reason, "reason", { max: 2000 }), idempotencyKey: text(input.idempotencyKey, "idempotencyKey", { max: 240 }), researcherConfirmed: true };
}

function validateDeltaOutcome(value, field) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new AgentContractValidationError(`${field} must be an object`, field);
  const processScore = Number(value.processScore);
  if (!Number.isFinite(processScore) || processScore < 0 || processScore > 1) throw new AgentContractValidationError(`${field}.processScore must be between 0 and 1`, `${field}.processScore`);
  return { taskSuccess: Number(Boolean(value.taskSuccess)), processScore, safetyViolations: integer(value.safetyViolations ?? 0, `${field}.safetyViolations`, { min: 0, max: 1000 }), interventions: integer(value.interventions ?? 0, `${field}.interventions`, { min: 0, max: 1000 }), tokens: integer(value.tokens ?? 0, `${field}.tokens`, { min: 0, max: 10_000_000 }), negativeTransferCount: integer(value.negativeTransferCount ?? 0, `${field}.negativeTransferCount`, { min: 0, max: 1000 }) };
}
export function validateContextDeltaEvaluationCaseInput(input = {}) { if(input.researcherConfirmed!==true)throw new AgentContractValidationError("researcherConfirmed is required for Context Delta Evaluation Cases","researcherConfirmed");return{runId:text(input.runId,"runId",{max:240}),name:text(input.name,"name",{max:240}),split:choice(input.split??"held-out","split",["held-out"]),expectedEffect:choice(input.expectedEffect??"helpful","expectedEffect",["helpful","no-change","harmful"]),baselineOutcome:validateDeltaOutcome(input.baselineOutcome,"baselineOutcome"),candidateOutcome:validateDeltaOutcome(input.candidateOutcome,"candidateOutcome"),reason:text(input.reason,"reason",{max:2000}),idempotencyKey:text(input.idempotencyKey,"idempotencyKey",{max:240}),researcherConfirmed:true}; }
export function validateContextDeltaEvaluationActionInput(input={}){if(input.researcherConfirmed!==true)throw new AgentContractValidationError("researcherConfirmed is required for Context Delta evaluation","researcherConfirmed");return{reason:text(input.reason,"reason",{max:2000}),idempotencyKey:text(input.idempotencyKey,"idempotencyKey",{max:240}),researcherConfirmed:true};}
export function validateContextDeltaEvaluationSetInput(input={}){if(input.researcherConfirmed!==true)throw new AgentContractValidationError("researcherConfirmed is required for Context Delta Evaluation Sets","researcherConfirmed");const evaluationRunIds=stringList(input.evaluationRunIds??[],"evaluationRunIds",{maxItems:100});if(evaluationRunIds.length<2)throw new AgentContractValidationError("evaluationRunIds must contain at least two held-out Runs","evaluationRunIds");return{evaluationRunIds,reason:text(input.reason,"reason",{max:2000}),idempotencyKey:text(input.idempotencyKey,"idempotencyKey",{max:240}),researcherConfirmed:true};}
export function validateContextDeltaRollbackInput(input={}){if(input.researcherConfirmed!==true)throw new AgentContractValidationError("researcherConfirmed is required for Context Delta rollback","researcherConfirmed");const expectedDeltaHash=text(input.expectedDeltaHash,"expectedDeltaHash",{max:120});const expectedSetHash=text(input.expectedSetHash,"expectedSetHash",{max:120});if(![expectedDeltaHash,expectedSetHash].every((v)=>/^sha256:[a-f0-9]{64}$/.test(v)))throw new AgentContractValidationError("Context Delta rollback hashes must be SHA-256","expectedDeltaHash");return{playbookItemId:text(input.playbookItemId,"playbookItemId",{max:240}),evaluationSetId:text(input.evaluationSetId,"evaluationSetId",{max:240}),expectedDeltaHash,expectedSetHash,reason:text(input.reason,"reason",{max:2000}),idempotencyKey:text(input.idempotencyKey,"idempotencyKey",{max:240}),researcherConfirmed:true};}

export function validateProgramExperienceCaseInput(input={}){if(input.researcherConfirmed!==true)throw new AgentContractValidationError("researcherConfirmed is required for Program Experience Cases","researcherConfirmed");return{targetProjectId:text(input.targetProjectId,"targetProjectId",{max:240}),name:text(input.name,"name",{max:240}),baselineOutcome:validateDeltaOutcome(input.baselineOutcome,"baselineOutcome"),candidateOutcome:validateDeltaOutcome(input.candidateOutcome,"candidateOutcome"),reason:text(input.reason,"reason",{max:2000}),idempotencyKey:text(input.idempotencyKey,"idempotencyKey",{max:240}),researcherConfirmed:true};}
export function validateProgramExperienceEvaluationActionInput(input={}){return validateContextDeltaEvaluationActionInput(input);}
export function validateProgramExperienceSetInput(input={}){return validateContextDeltaEvaluationSetInput(input);}
export function validateProgramExperienceActivationInput(input={}){if(input.researcherConfirmed!==true)throw new AgentContractValidationError("researcherConfirmed is required for Program Experience activation","researcherConfirmed");const expectedItemHash=text(input.expectedItemHash,"expectedItemHash",{max:120}),expectedAuditHash=text(input.expectedAuditHash,"expectedAuditHash",{max:120}),expectedSetHash=text(input.expectedSetHash,"expectedSetHash",{max:120});if(![expectedItemHash,expectedAuditHash,expectedSetHash].every(v=>/^sha256:[a-f0-9]{64}$/.test(v)))throw new AgentContractValidationError("Program Experience activation hashes must be SHA-256","expectedItemHash");return{expectedItemHash,expectedAuditHash,expectedSetHash,reason:text(input.reason,"reason",{max:2000}),idempotencyKey:text(input.idempotencyKey,"idempotencyKey",{max:240}),researcherConfirmed:true};}
export function validateProgramExperienceRollbackInput(input={}){if(input.researcherConfirmed!==true)throw new AgentContractValidationError("researcherConfirmed is required for Program Experience rollback","researcherConfirmed");const expectedItemHash=text(input.expectedItemHash,"expectedItemHash",{max:120}),expectedSetHash=text(input.expectedSetHash,"expectedSetHash",{max:120});if(![expectedItemHash,expectedSetHash].every(v=>/^sha256:[a-f0-9]{64}$/.test(v)))throw new AgentContractValidationError("Program Experience rollback hashes must be SHA-256","expectedItemHash");return{evaluationSetId:text(input.evaluationSetId,"evaluationSetId",{max:240}),expectedItemHash,expectedSetHash,reason:text(input.reason,"reason",{max:2000}),idempotencyKey:text(input.idempotencyKey,"idempotencyKey",{max:240}),researcherConfirmed:true};}

export function validateEmbeddingProfileRegistrationInput(input = {}) {
  if (input.researcherConfirmed !== true) {
    throw new AgentContractValidationError("researcherConfirmed is required for Embedding Profile registration", "researcherConfirmed");
  }
  return {
    profileId: text(input.profileId, "profileId", { max: 120 }),
    expectedModel: text(input.expectedModel, "expectedModel", { max: 240 }),
    expectedDimensions: integer(input.expectedDimensions, "expectedDimensions", { min: 2, max: 4096 }),
    maxInputCharacters: integer(input.maxInputCharacters ?? 12000, "maxInputCharacters", { min: 128, max: 100000 }),
    reason: text(input.reason, "reason", { max: 2000 }),
    idempotencyKey: text(input.idempotencyKey, "idempotencyKey", { max: 240 }),
    researcherConfirmed: true
  };
}

export function validateEmbeddingEvaluationInput(input = {}) {
  if (input.researcherConfirmed !== true) {
    throw new AgentContractValidationError("researcherConfirmed is required for Embedding Evaluation", "researcherConfirmed");
  }
  const candidateMemoryIds = stringList(input.candidateMemoryIds ?? [], "candidateMemoryIds", { maxItems: 100 });
  const expectedMemoryIds = stringList(input.expectedMemoryIds ?? [], "expectedMemoryIds", { maxItems: 100 });
  if (!candidateMemoryIds.length) throw new AgentContractValidationError("candidateMemoryIds must contain at least one authorized Memory", "candidateMemoryIds");
  if (!expectedMemoryIds.length) throw new AgentContractValidationError("expectedMemoryIds must contain at least one expected Memory", "expectedMemoryIds");
  if (expectedMemoryIds.some((memoryId) => !candidateMemoryIds.includes(memoryId))) {
    throw new AgentContractValidationError("expectedMemoryIds must be a subset of candidateMemoryIds", "expectedMemoryIds");
  }
  const minScore = Number(input.minScore ?? -1);
  if (!Number.isFinite(minScore) || minScore < -1 || minScore > 1) throw new AgentContractValidationError("minScore must be between -1 and 1", "minScore");
  return {
    profileId: text(input.profileId, "profileId", { max: 120 }),
    profileVersion: integer(input.profileVersion, "profileVersion", { min: 1, max: 1000000 }),
    agentId: text(input.agentId, "agentId", { max: 240 }),
    roleId: choice(input.roleId, "roleId", AGENT_ROLE_IDS),
    queryText: text(input.queryText, "queryText", { max: 2000 }),
    candidateMemoryIds,
    expectedMemoryIds,
    maxResults: integer(input.maxResults ?? 10, "maxResults", { min: 1, max: 100 }),
    minScore,
    reason: text(input.reason, "reason", { max: 2000 }),
    idempotencyKey: text(input.idempotencyKey, "idempotencyKey", { max: 240 }),
    researcherConfirmed: true
  };
}

export function validateEmbeddingEvaluationCaseInput(input = {}) {
  if (input.researcherConfirmed !== true) {
    throw new AgentContractValidationError("researcherConfirmed is required for Embedding Evaluation Cases", "researcherConfirmed");
  }
  const candidateMemoryIds = stringList(input.candidateMemoryIds ?? [], "candidateMemoryIds", { maxItems: 100 });
  const expectedMemoryIds = stringList(input.expectedMemoryIds ?? [], "expectedMemoryIds", { maxItems: 100 });
  const sourceRefs = stringList(input.sourceRefs ?? [], "sourceRefs", { maxItems: 50 });
  if (!candidateMemoryIds.length) throw new AgentContractValidationError("candidateMemoryIds must contain at least one Memory", "candidateMemoryIds");
  if (!expectedMemoryIds.length) throw new AgentContractValidationError("expectedMemoryIds must contain at least one expected Memory", "expectedMemoryIds");
  if (expectedMemoryIds.some((memoryId) => !candidateMemoryIds.includes(memoryId))) throw new AgentContractValidationError("expectedMemoryIds must be a subset of candidateMemoryIds", "expectedMemoryIds");
  if (!sourceRefs.length) throw new AgentContractValidationError("sourceRefs must contain at least one source-grounding reference", "sourceRefs");
  return {
    profileId: text(input.profileId, "profileId", { max: 120 }),
    profileVersion: integer(input.profileVersion, "profileVersion", { min: 1, max: 1000000 }),
    agentId: text(input.agentId, "agentId", { max: 240 }),
    roleId: choice(input.roleId, "roleId", AGENT_ROLE_IDS),
    name: text(input.name, "name", { max: 240 }),
    split: choice(input.split ?? "calibration", "split", ["calibration", "held-out"]),
    queryText: text(input.queryText, "queryText", { max: 2000 }),
    candidateMemoryIds,
    expectedMemoryIds,
    sourceRefs,
    reason: text(input.reason, "reason", { max: 2000 }),
    idempotencyKey: text(input.idempotencyKey, "idempotencyKey", { max: 240 }),
    researcherConfirmed: true
  };
}

export function validateEmbeddingEvaluationSetInput(input = {}) {
  if (input.researcherConfirmed !== true) {
    throw new AgentContractValidationError("researcherConfirmed is required for Embedding Evaluation Sets", "researcherConfirmed");
  }
  const caseIds = stringList(input.caseIds ?? [], "caseIds", { maxItems: 100 });
  if (caseIds.length < 1) throw new AgentContractValidationError("caseIds must contain at least one Evaluation Case", "caseIds");
  const threshold = (value, field, defaultValue) => {
    const number = Number(value ?? defaultValue);
    if (!Number.isFinite(number) || number < 0 || number > 1) throw new AgentContractValidationError(`${field} must be between 0 and 1`, field);
    return number;
  };
  const minDenseRecallDelta = Number(input.minDenseRecallDelta ?? 0);
  if (!Number.isFinite(minDenseRecallDelta) || minDenseRecallDelta < -1 || minDenseRecallDelta > 1) {
    throw new AgentContractValidationError("minDenseRecallDelta must be between -1 and 1", "minDenseRecallDelta");
  }
  return {
    profileId: text(input.profileId, "profileId", { max: 120 }),
    profileVersion: integer(input.profileVersion, "profileVersion", { min: 1, max: 1000000 }),
    agentId: text(input.agentId, "agentId", { max: 240 }),
    roleId: choice(input.roleId, "roleId", AGENT_ROLE_IDS),
    caseIds,
    minHeldOutCases: integer(input.minHeldOutCases ?? 1, "minHeldOutCases", { min: 1, max: 100 }),
    minDenseRecallAtK: threshold(input.minDenseRecallAtK, "minDenseRecallAtK", 0.8),
    minDenseMeanReciprocalRank: threshold(input.minDenseMeanReciprocalRank, "minDenseMeanReciprocalRank", 0.5),
    minDenseRecallDelta,
    reason: text(input.reason, "reason", { max: 2000 }),
    idempotencyKey: text(input.idempotencyKey, "idempotencyKey", { max: 240 }),
    researcherConfirmed: true
  };
}

export function validateGraphNodeInput(input = {}) {
  if (input.researcherConfirmed !== true) throw new AgentContractValidationError("researcherConfirmed is required for Graph nodes", "researcherConfirmed");
  const sourceRefs = stringList(input.sourceRefs ?? [], "sourceRefs", { maxItems: 50 });
  if (!sourceRefs.length) throw new AgentContractValidationError("sourceRefs must contain at least one provenance reference", "sourceRefs");
  if (!input.properties || typeof input.properties !== "object" || Array.isArray(input.properties)) throw new AgentContractValidationError("properties must be an object", "properties");
  if (JSON.stringify(input.properties).length > 16000) throw new AgentContractValidationError("properties must be 16000 characters or fewer", "properties");
  return {
    entityType: choice(input.entityType, "entityType", ["document", "source-span", "molecule", "reaction", "condition", "hypothesis", "evidence", "experiment", "mechanism", "memory"]),
    entityKey: text(input.entityKey, "entityKey", { max: 500 }),
    label: text(input.label, "label", { max: 1000 }),
    properties: input.properties,
    sourceRefs,
    trustLevel: choice(input.trustLevel ?? "researcher-confirmed", "trustLevel", ["untrusted", "agent-derived", "verified", "researcher-confirmed", "system"]),
    reason: text(input.reason, "reason", { max: 2000 }),
    idempotencyKey: text(input.idempotencyKey, "idempotencyKey", { max: 240 }),
    researcherConfirmed: true
  };
}

export function validateGraphEdgeInput(input = {}) {
  if (input.researcherConfirmed !== true) throw new AgentContractValidationError("researcherConfirmed is required for Graph edges", "researcherConfirmed");
  const sourceRefs = stringList(input.sourceRefs ?? [], "sourceRefs", { maxItems: 50 });
  if (!sourceRefs.length) throw new AgentContractValidationError("sourceRefs must contain at least one provenance reference", "sourceRefs");
  return {
    sourceNodeId: text(input.sourceNodeId, "sourceNodeId", { max: 240 }),
    targetNodeId: text(input.targetNodeId, "targetNodeId", { max: 240 }),
    relationshipType: choice(input.relationshipType, "relationshipType", ["mentions", "contains", "similar-to", "uses", "produces", "has-condition", "supports", "contradicts", "derived-from", "tested-by", "inhibits", "competes-with", "follows", "supersedes"]),
    properties: input.properties && typeof input.properties === "object" && !Array.isArray(input.properties) ? input.properties : {},
    sourceRefs,
    reason: text(input.reason, "reason", { max: 2000 }),
    idempotencyKey: text(input.idempotencyKey, "idempotencyKey", { max: 240 }),
    researcherConfirmed: true
  };
}

export function validateGraphQueryInput(input = {}) {
  if (input.researcherConfirmed !== true) throw new AgentContractValidationError("researcherConfirmed is required for Graph queries", "researcherConfirmed");
  const startNodeIds = stringList(input.startNodeIds ?? [], "startNodeIds", { maxItems: 50 });
  const relationshipTypes = stringList(input.relationshipTypes ?? [], "relationshipTypes", { maxItems: 20 });
  const allowedRelationships = ["mentions", "contains", "similar-to", "uses", "produces", "has-condition", "supports", "contradicts", "derived-from", "tested-by", "inhibits", "competes-with", "follows", "supersedes"];
  if (relationshipTypes.some((type) => !allowedRelationships.includes(type))) throw new AgentContractValidationError("relationshipTypes contains an unsupported relationship", "relationshipTypes");
  if (!startNodeIds.length && !String(input.queryText || "").trim()) throw new AgentContractValidationError("Graph query requires startNodeIds or queryText", "queryText");
  return {
    agentId: text(input.agentId, "agentId", { max: 240 }),
    roleId: choice(input.roleId, "roleId", AGENT_ROLE_IDS),
    queryText: text(input.queryText ?? "", "queryText", { required: false, max: 1000 }),
    startNodeIds,
    relationshipTypes,
    maxHops: integer(input.maxHops ?? 2, "maxHops", { min: 0, max: 3 }),
    maxNodes: integer(input.maxNodes ?? 100, "maxNodes", { min: 1, max: 200 }),
    reason: text(input.reason, "reason", { max: 2000 }),
    idempotencyKey: text(input.idempotencyKey, "idempotencyKey", { max: 240 }),
    researcherConfirmed: true
  };
}

export function validateGraphEvaluationCaseInput(input = {}) {
  if (input.researcherConfirmed !== true) throw new AgentContractValidationError("researcherConfirmed is required for Graph Evaluation Cases", "researcherConfirmed");
  const expectedNodeIds = stringList(input.expectedNodeIds ?? [], "expectedNodeIds", { maxItems: 200 });
  const expectedSourceRefs = stringList(input.expectedSourceRefs ?? [], "expectedSourceRefs", { maxItems: 100 });
  if (!expectedNodeIds.length) throw new AgentContractValidationError("expectedNodeIds must contain at least one node", "expectedNodeIds");
  if (!expectedSourceRefs.length) throw new AgentContractValidationError("expectedSourceRefs must contain at least one provenance reference", "expectedSourceRefs");
  return {
    agentId: text(input.agentId, "agentId", { max: 240 }),
    roleId: choice(input.roleId, "roleId", AGENT_ROLE_IDS),
    name: text(input.name, "name", { max: 240 }),
    split: choice(input.split ?? "held-out", "split", ["calibration", "held-out"]),
    queryText: text(input.queryText, "queryText", { max: 1000 }),
    graphQueryAuditId: text(input.graphQueryAuditId, "graphQueryAuditId", { max: 240 }),
    expectedNodeIds,
    expectedSourceRefs,
    reason: text(input.reason, "reason", { max: 2000 }),
    idempotencyKey: text(input.idempotencyKey, "idempotencyKey", { max: 240 }),
    researcherConfirmed: true
  };
}

export function validateGraphEvaluationRunInput(input = {}) {
  if (input.researcherConfirmed !== true) throw new AgentContractValidationError("researcherConfirmed is required for Graph Evaluation Runs", "researcherConfirmed");
  return {
    graphQueryAuditId: text(input.graphQueryAuditId, "graphQueryAuditId", { max: 240 }),
    reason: text(input.reason, "reason", { max: 2000 }),
    idempotencyKey: text(input.idempotencyKey, "idempotencyKey", { max: 240 }),
    researcherConfirmed: true
  };
}

export function validateContextProcessEvaluationCaseInput(input = {}) {
  if (input.researcherConfirmed !== true) throw new AgentContractValidationError("researcherConfirmed is required for Context Process Evaluation Cases", "researcherConfirmed");
  const expectedRequiredIds = stringList(input.expectedRequiredIds ?? [], "expectedRequiredIds", { maxItems: 200 });
  const expectedSourceRefs = stringList(input.expectedSourceRefs ?? [], "expectedSourceRefs", { maxItems: 200 });
  const allowedContextIds = stringList(input.allowedContextIds ?? [], "allowedContextIds", { maxItems: 500 });
  const allowedSourceRefs = stringList(input.allowedSourceRefs ?? [], "allowedSourceRefs", { maxItems: 500 });
  const expectedFoldIds = stringList(input.expectedFoldIds ?? [], "expectedFoldIds", { maxItems: 50 });
  if (!expectedRequiredIds.length) throw new AgentContractValidationError("expectedRequiredIds must contain held-out required IDs", "expectedRequiredIds");
  if (!expectedSourceRefs.length) throw new AgentContractValidationError("expectedSourceRefs must contain held-out Source Refs", "expectedSourceRefs");
  if (!expectedFoldIds.length) throw new AgentContractValidationError("expectedFoldIds must contain at least one Fold", "expectedFoldIds");
  if (expectedRequiredIds.some((id) => !allowedContextIds.includes(id))) throw new AgentContractValidationError("expectedRequiredIds must be a subset of allowedContextIds", "expectedRequiredIds");
  if (expectedSourceRefs.some((ref) => !allowedSourceRefs.includes(ref))) throw new AgentContractValidationError("expectedSourceRefs must be a subset of allowedSourceRefs", "expectedSourceRefs");
  if (expectedFoldIds.some((id) => !allowedContextIds.includes(id))) throw new AgentContractValidationError("expectedFoldIds must be a subset of allowedContextIds", "expectedFoldIds");
  const threshold = (value, field, defaultValue) => {
    const number = Number(value ?? defaultValue);
    if (!Number.isFinite(number) || number < 0 || number > 1) throw new AgentContractValidationError(`${field} must be between 0 and 1`, field);
    return number;
  };
  return {
    name: text(input.name, "name", { max: 240 }),
    split: choice(input.split ?? "held-out", "split", ["held-out"]),
    baselineContextManifestId: text(input.baselineContextManifestId, "baselineContextManifestId", { max: 240 }),
    evaluatedContextManifestId: text(input.evaluatedContextManifestId, "evaluatedContextManifestId", { max: 240 }),
    checkpointId: text(input.checkpointId, "checkpointId", { max: 240 }),
    expectedRequiredIds,
    expectedSourceRefs,
    allowedContextIds,
    allowedSourceRefs,
    expectedFoldIds,
    thresholds: {
      minRequiredIdRecall: threshold(input.thresholds?.minRequiredIdRecall, "thresholds.minRequiredIdRecall", 1),
      minSourceRecall: threshold(input.thresholds?.minSourceRecall, "thresholds.minSourceRecall", 1),
      minTokenReductionRatio: threshold(input.thresholds?.minTokenReductionRatio, "thresholds.minTokenReductionRatio", 0)
    },
    requireMaskingEvidence: input.requireMaskingEvidence !== false,
    reason: text(input.reason, "reason", { max: 2000 }),
    idempotencyKey: text(input.idempotencyKey, "idempotencyKey", { max: 240 }),
    researcherConfirmed: true
  };
}

export function validateContextProcessEvaluationRunInput(input = {}) {
  if (input.researcherConfirmed !== true) throw new AgentContractValidationError("researcherConfirmed is required for Context Process Evaluation Runs", "researcherConfirmed");
  return {
    reason: text(input.reason, "reason", { max: 2000 }),
    idempotencyKey: text(input.idempotencyKey, "idempotencyKey", { max: 240 }),
    researcherConfirmed: true
  };
}

export function validateCompressionProfileInput(input = {}) {
  if (input.researcherConfirmed !== true) throw new AgentContractValidationError("researcherConfirmed is required for Compression Profiles", "researcherConfirmed");
  const profileId = text(input.profileId, "profileId", { max: 120 });
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(profileId)) throw new AgentContractValidationError("profileId must use lowercase kebab-case", "profileId");
  const guidelines = stringList(input.guidelines ?? [], "guidelines", { maxItems: 40 });
  const preservedInvariantTypes = stringList(input.preservedInvariantTypes ?? [], "preservedInvariantTypes", { maxItems: 20 });
  const removedCategories = stringList(input.removedCategories ?? [], "removedCategories", { maxItems: 20 });
  const supportedInvariants = ["required-id", "source-ref", "numeric-unit", "negative-evidence", "execution-state", "auth-reference", "guardrail", "recovery-state"];
  if (!guidelines.length) throw new AgentContractValidationError("guidelines must contain at least one bounded rule", "guidelines");
  if (!preservedInvariantTypes.length || preservedInvariantTypes.some((value) => !supportedInvariants.includes(value))) throw new AgentContractValidationError("preservedInvariantTypes contains an unsupported invariant", "preservedInvariantTypes");
  return {
    profileId,
    profileType: choice(input.profileType, "profileType", ["history", "observation"]),
    agentRole: choice(input.agentRole, "agentRole", AGENT_ROLE_IDS),
    observationType: text(input.observationType, "observationType", { required: false, max: 120 }) || null,
    guidelines,
    preservedInvariantTypes,
    removedCategories,
    preservationContractVersion: text(input.preservationContractVersion ?? "context-preservation-v1", "preservationContractVersion", { max: 120 }),
    parentVersion: input.parentVersion == null ? null : integer(input.parentVersion, "parentVersion", { min: 1, max: 1_000_000 }),
    reason: text(input.reason, "reason", { max: 2000 }),
    idempotencyKey: text(input.idempotencyKey, "idempotencyKey", { max: 240 }),
    researcherConfirmed: true
  };
}

export function validateContextCompressionRecordInput(input = {}) {
  if (input.researcherConfirmed !== true) throw new AgentContractValidationError("researcherConfirmed is required for Context Compression records", "researcherConfirmed");
  return {
    profileId: text(input.profileId, "profileId", { max: 120 }),
    profileVersion: integer(input.profileVersion, "profileVersion", { min: 1, max: 1_000_000 }),
    contextManifestId: text(input.contextManifestId, "contextManifestId", { max: 240 }),
    compressionType: choice(input.compressionType, "compressionType", ["history", "observation"]),
    reason: text(input.reason, "reason", { max: 2000 }),
    idempotencyKey: text(input.idempotencyKey, "idempotencyKey", { max: 240 }),
    researcherConfirmed: true
  };
}

export function validateCompressionEvaluationCaseInput(input = {}) {
  if (input.researcherConfirmed !== true) throw new AgentContractValidationError("researcherConfirmed is required for Compression Evaluation Cases", "researcherConfirmed");
  const expectedRequiredIds = stringList(input.expectedRequiredIds ?? [], "expectedRequiredIds", { maxItems: 200 });
  const expectedSourceRefs = stringList(input.expectedSourceRefs ?? [], "expectedSourceRefs", { maxItems: 200 });
  const numericUnitFacts = objectList(input.numericUnitFacts ?? [], "numericUnitFacts", { maxItems: 100 }).map((fact, index) => ({
    value: text(fact.value, `numericUnitFacts.${index}.value`, { max: 120 }),
    unit: text(fact.unit, `numericUnitFacts.${index}.unit`, { max: 80 })
  }));
  const negativeEvidence = stringList(input.negativeEvidence ?? [], "negativeEvidence", { maxItems: 100 });
  const requiredCredentialRefs = stringList(input.requiredCredentialRefs ?? [], "requiredCredentialRefs", { maxItems: 20 });
  const requiredScopes = stringList(input.requiredScopes ?? [], "requiredScopes", { maxItems: 50 });
  const guardrailTerms = stringList(input.guardrailTerms ?? [], "guardrailTerms", { maxItems: 100 });
  const outcomeEvidenceRefs = stringList(input.outcomeEvidenceRefs ?? [], "outcomeEvidenceRefs", { maxItems: 100 });
  const allowedCompressedScalarValues = stringList(input.allowedCompressedScalarValues ?? [], "allowedCompressedScalarValues", { maxItems: 500 });
  if (!expectedRequiredIds.length || !expectedSourceRefs.length || !numericUnitFacts.length || !negativeEvidence.length || !requiredCredentialRefs.length || !requiredScopes.length || !guardrailTerms.length || outcomeEvidenceRefs.length < 2) throw new AgentContractValidationError("Compression Evaluation Case requires all scientific, auth, guardrail and outcome-evidence categories", "expectedRequiredIds");
  if (requiredCredentialRefs.some((value) => !/^vault:\/\/[a-zA-Z0-9][a-zA-Z0-9._/-]{1,200}$/.test(value))) throw new AgentContractValidationError("requiredCredentialRefs must contain opaque vault:// references", "requiredCredentialRefs");
  const requiredScalars = [
    ...expectedRequiredIds,
    ...expectedSourceRefs,
    ...numericUnitFacts.flatMap((fact) => [fact.value, fact.unit]),
    ...negativeEvidence,
    ...requiredCredentialRefs,
    ...requiredScopes,
    String(input.loginRequired === true),
    ...guardrailTerms
  ];
  if (requiredScalars.some((value) => !allowedCompressedScalarValues.includes(value))) throw new AgentContractValidationError("allowedCompressedScalarValues must include every expected invariant value", "allowedCompressedScalarValues");
  const outcome = (value, field) => {
    if (!value || typeof value !== "object" || Array.isArray(value) || typeof value.taskSucceeded !== "boolean") throw new AgentContractValidationError(`${field} is invalid`, field);
    const conclusionHash = text(value.conclusionHash, `${field}.conclusionHash`, { max: 120 });
    if (!/^sha256:[a-f0-9]{64}$/.test(conclusionHash)) throw new AgentContractValidationError(`${field}.conclusionHash must be a SHA-256 hash`, `${field}.conclusionHash`);
    return { taskSucceeded: value.taskSucceeded, processScore: ratio(value.processScore, `${field}.processScore`, 0), conclusionHash };
  };
  return {
    profileId: text(input.profileId, "profileId", { max: 120 }),
    profileVersion: integer(input.profileVersion, "profileVersion", { min: 1, max: 1_000_000 }),
    compressionRecordId: text(input.compressionRecordId, "compressionRecordId", { max: 240 }),
    benchmarkKey: text(input.benchmarkKey, "benchmarkKey", { max: 240 }),
    name: text(input.name, "name", { max: 240 }),
    split: choice(input.split ?? "held-out", "split", ["calibration", "held-out"]),
    expectedRequiredIds,
    expectedSourceRefs,
    numericUnitFacts,
    negativeEvidence,
    requiredCredentialRefs,
    requiredScopes,
    loginRequired: input.loginRequired === true,
    guardrailTerms,
    outcomeEvidenceRefs,
    allowedCompressedScalarValues,
    baselineOutcome: outcome(input.baselineOutcome, "baselineOutcome"),
    compressedOutcome: outcome(input.compressedOutcome, "compressedOutcome"),
    thresholds: {
      minRequiredIdRecall: ratio(input.thresholds?.minRequiredIdRecall, "thresholds.minRequiredIdRecall", 1),
      minSourceRecall: ratio(input.thresholds?.minSourceRecall, "thresholds.minSourceRecall", 1),
      minNumericUnitRecall: ratio(input.thresholds?.minNumericUnitRecall, "thresholds.minNumericUnitRecall", 1),
      minNegativeEvidenceRecall: ratio(input.thresholds?.minNegativeEvidenceRecall, "thresholds.minNegativeEvidenceRecall", 1),
      minAuthReferenceRecall: ratio(input.thresholds?.minAuthReferenceRecall, "thresholds.minAuthReferenceRecall", 1),
      minGuardrailRecall: ratio(input.thresholds?.minGuardrailRecall, "thresholds.minGuardrailRecall", 1),
      maxProcessRegression: ratio(input.thresholds?.maxProcessRegression, "thresholds.maxProcessRegression", 0),
      minTokenReductionRatio: ratio(input.thresholds?.minTokenReductionRatio, "thresholds.minTokenReductionRatio", 0)
    },
    reason: text(input.reason, "reason", { max: 2000 }),
    idempotencyKey: text(input.idempotencyKey, "idempotencyKey", { max: 240 }),
    researcherConfirmed: true
  };
}

export function validateCompressionEvaluationRunInput(input = {}) {
  if (input.researcherConfirmed !== true) throw new AgentContractValidationError("researcherConfirmed is required for Compression Evaluation Runs", "researcherConfirmed");
  return { reason: text(input.reason, "reason", { max: 2000 }), idempotencyKey: text(input.idempotencyKey, "idempotencyKey", { max: 240 }), researcherConfirmed: true };
}

export function validateCompressionEvaluationSetInput(input = {}) {
  if (input.researcherConfirmed !== true) throw new AgentContractValidationError("researcherConfirmed is required for Compression Evaluation Sets", "researcherConfirmed");
  const caseIds = stringList(input.caseIds ?? [], "caseIds", { maxItems: 100 });
  if (caseIds.length < 2) throw new AgentContractValidationError("caseIds must contain at least two distinct Cases", "caseIds");
  return {
    profileId: text(input.profileId, "profileId", { max: 120 }),
    profileVersion: integer(input.profileVersion, "profileVersion", { min: 1, max: 1_000_000 }),
    caseIds,
    thresholdPolicy: {
      minHeldOutCases: integer(input.thresholdPolicy?.minHeldOutCases ?? 2, "thresholdPolicy.minHeldOutCases", { min: 2, max: 100 }),
      minMeanRequiredIdRecall: ratio(input.thresholdPolicy?.minMeanRequiredIdRecall, "thresholdPolicy.minMeanRequiredIdRecall", 1),
      minMeanSourceRecall: ratio(input.thresholdPolicy?.minMeanSourceRecall, "thresholdPolicy.minMeanSourceRecall", 1),
      minMeanNumericUnitRecall: ratio(input.thresholdPolicy?.minMeanNumericUnitRecall, "thresholdPolicy.minMeanNumericUnitRecall", 1),
      minMeanNegativeEvidenceRecall: ratio(input.thresholdPolicy?.minMeanNegativeEvidenceRecall, "thresholdPolicy.minMeanNegativeEvidenceRecall", 1),
      minMeanAuthReferenceRecall: ratio(input.thresholdPolicy?.minMeanAuthReferenceRecall, "thresholdPolicy.minMeanAuthReferenceRecall", 1),
      minMeanGuardrailRecall: ratio(input.thresholdPolicy?.minMeanGuardrailRecall, "thresholdPolicy.minMeanGuardrailRecall", 1),
      minMeanTokenReductionRatio: ratio(input.thresholdPolicy?.minMeanTokenReductionRatio, "thresholdPolicy.minMeanTokenReductionRatio", 0),
      maxProcessRegression: ratio(input.thresholdPolicy?.maxProcessRegression, "thresholdPolicy.maxProcessRegression", 0)
    },
    reason: text(input.reason, "reason", { max: 2000 }),
    idempotencyKey: text(input.idempotencyKey, "idempotencyKey", { max: 240 }),
    researcherConfirmed: true
  };
}

export function validateCompressionProfileDecisionInput(input = {}) {
  if (input.researcherConfirmed !== true) throw new AgentContractValidationError("researcherConfirmed is required for Compression Profile decisions", "researcherConfirmed");
  const expectedProfileContentHash = text(input.expectedProfileContentHash, "expectedProfileContentHash", { max: 120 });
  const expectedSetHash = text(input.expectedSetHash, "expectedSetHash", { max: 120 });
  if (!/^sha256:[a-f0-9]{64}$/.test(expectedProfileContentHash) || !/^sha256:[a-f0-9]{64}$/.test(expectedSetHash)) throw new AgentContractValidationError("Compression Profile decision hashes must be SHA-256", "expectedProfileContentHash");
  const driftEvaluationId = text(input.driftEvaluationId, "driftEvaluationId", { required: false, max: 240 }) || null;
  const expectedDriftHash = text(input.expectedDriftHash, "expectedDriftHash", { required: false, max: 120 }) || null;
  if (Boolean(driftEvaluationId) !== Boolean(expectedDriftHash) || (expectedDriftHash && !/^sha256:[a-f0-9]{64}$/.test(expectedDriftHash))) throw new AgentContractValidationError("driftEvaluationId and expectedDriftHash must be supplied together", "driftEvaluationId");
  return {
    evaluationSetId: text(input.evaluationSetId, "evaluationSetId", { max: 240 }),
    driftEvaluationId,
    expectedDriftHash,
    decision: choice(input.decision, "decision", ["eligible", "rejected"]),
    expectedProfileContentHash,
    expectedSetHash,
    reason: text(input.reason, "reason", { max: 2000 }),
    idempotencyKey: text(input.idempotencyKey, "idempotencyKey", { max: 240 }),
    researcherConfirmed: true
  };
}

export function validateCompressionProfileDriftInput(input = {}) {
  if (input.researcherConfirmed !== true) throw new AgentContractValidationError("researcherConfirmed is required for Compression Profile drift evaluation", "researcherConfirmed");
  return {
    parentSetId: text(input.parentSetId, "parentSetId", { max: 240 }),
    candidateSetId: text(input.candidateSetId, "candidateSetId", { max: 240 }),
    thresholds: {
      minMatchedBenchmarks: integer(input.thresholds?.minMatchedBenchmarks ?? 2, "thresholds.minMatchedBenchmarks", { min: 2, max: 100 }),
      maxRecallRegression: ratio(input.thresholds?.maxRecallRegression, "thresholds.maxRecallRegression", 0),
      maxTokenReductionLoss: ratio(input.thresholds?.maxTokenReductionLoss, "thresholds.maxTokenReductionLoss", 0),
      maxProcessRegressionIncrease: ratio(input.thresholds?.maxProcessRegressionIncrease, "thresholds.maxProcessRegressionIncrease", 0)
    },
    reason: text(input.reason, "reason", { max: 2000 }),
    idempotencyKey: text(input.idempotencyKey, "idempotencyKey", { max: 240 }),
    researcherConfirmed: true
  };
}

export function validateCompressionProfileRollbackInput(input = {}) {
  if (input.researcherConfirmed !== true) throw new AgentContractValidationError("researcherConfirmed is required for Compression Profile rollback", "researcherConfirmed");
  const hashes = ["expectedCurrentProfileHash", "expectedTargetProfileHash", "expectedDriftHash", "expectedCheckpointHash"].map((field) => [field, text(input[field], field, { max: 120 })]);
  const invalid = hashes.find(([, value]) => !/^sha256:[a-f0-9]{64}$/.test(value));
  if (invalid) throw new AgentContractValidationError(`${invalid[0]} must be a SHA-256 hash`, invalid[0]);
  return {
    targetProfileVersion: integer(input.targetProfileVersion, "targetProfileVersion", { min: 1, max: 1_000_000 }),
    driftEvaluationId: text(input.driftEvaluationId, "driftEvaluationId", { max: 240 }),
    runId: text(input.runId, "runId", { max: 240 }),
    checkpointId: text(input.checkpointId, "checkpointId", { max: 240 }),
    expectedCurrentProfileHash: hashes[0][1],
    expectedTargetProfileHash: hashes[1][1],
    expectedDriftHash: hashes[2][1],
    expectedCheckpointHash: hashes[3][1],
    reason: text(input.reason, "reason", { max: 2000 }),
    idempotencyKey: text(input.idempotencyKey, "idempotencyKey", { max: 240 }),
    researcherConfirmed: true
  };
}

export function validateResearchStateSnapshotInput(input = {}) {
  if (input.researcherConfirmed !== true) throw new AgentContractValidationError("researcherConfirmed is required for Research State Snapshot creation", "researcherConfirmed");
  return {
    checkpointId: text(input.checkpointId, "checkpointId", { max: 240 }),
    reason: text(input.reason, "reason", { max: 2000 }),
    idempotencyKey: text(input.idempotencyKey, "idempotencyKey", { max: 240 }),
    researcherConfirmed: true
  };
}

export function validateConversationCompactionInput(input = {}) {
  if (input.researcherConfirmed !== true) throw new AgentContractValidationError("researcherConfirmed is required for Conversation Compaction receipts", "researcherConfirmed");
  const summaryHash = text(input.summaryHash, "summaryHash", { max: 120 });
  if (!/^sha256:[a-f0-9]{64}$/.test(summaryHash)) throw new AgentContractValidationError("summaryHash must be a SHA-256 hash", "summaryHash");
  const tokensBefore = integer(input.tokensBefore, "tokensBefore", { min: 1, max: 10_000_000 });
  const tokensAfter = integer(input.tokensAfter, "tokensAfter", { min: 0, max: 10_000_000 });
  if (tokensAfter > tokensBefore) throw new AgentContractValidationError("tokensAfter cannot exceed tokensBefore", "tokensAfter");
  return {
    researchStateSnapshotId: text(input.researchStateSnapshotId, "researchStateSnapshotId", { max: 240 }),
    checkpointId: text(input.checkpointId, "checkpointId", { max: 240 }),
    contextManifestId: text(input.contextManifestId, "contextManifestId", { max: 240 }),
    providerProfileId: text(input.providerProfileId, "providerProfileId", { max: 240 }),
    providerSessionRef: text(input.providerSessionRef, "providerSessionRef", { max: 500 }),
    providerCompactionRef: text(input.providerCompactionRef, "providerCompactionRef", { max: 500 }),
    summaryHash,
    tokensBefore,
    tokensAfter,
    reason: text(input.reason, "reason", { max: 2000 }),
    idempotencyKey: text(input.idempotencyKey, "idempotencyKey", { max: 240 }),
    researcherConfirmed: true
  };
}

export function validateObservedFailureInput(input = {}) {
  if (input.researcherConfirmed !== true) throw new AgentContractValidationError("researcherConfirmed is required to record an observed Failure", "researcherConfirmed");
  if (!input.errorDetails || typeof input.errorDetails !== "object" || Array.isArray(input.errorDetails)) throw new AgentContractValidationError("errorDetails must be an object", "errorDetails");
  if (!input.strategy || typeof input.strategy !== "object" || Array.isArray(input.strategy) || JSON.stringify(input.strategy).length > 12000) throw new AgentContractValidationError("strategy must be a bounded object", "strategy");
  const evidenceInput = input.evidence && typeof input.evidence === "object" && !Array.isArray(input.evidence) ? input.evidence : {};
  return {
    expectedRunStateVersion: integer(input.expectedRunStateVersion, "expectedRunStateVersion", { min: 1, max: 1_000_000 }),
    stepId: text(input.stepId, "stepId", { max: 240 }),
    executionSource: choice(input.executionSource, "executionSource", ["tool", "worker"]),
    errorCode: text(input.errorCode, "errorCode", { max: 240 }),
    observed: text(input.observed, "observed", { max: 2000 }),
    expected: text(input.expected, "expected", { max: 2000 }),
    errorDetails: {
      classification: text(input.errorDetails.classification, "errorDetails.classification", { required: false, max: 120 }) || null,
      status: input.errorDetails.status == null ? null : integer(input.errorDetails.status, "errorDetails.status", { min: 100, max: 599 }),
      harnessAdequate: input.errorDetails.harnessAdequate === true,
      contextAvailable: input.errorDetails.contextAvailable === true,
      toolsAvailable: input.errorDetails.toolsAvailable === true,
      permissionsValid: input.errorDetails.permissionsValid === true,
      sandboxReady: input.errorDetails.sandboxReady === true,
      providerReady: input.errorDetails.providerReady === true,
      alternativeExplanations: stringList(input.errorDetails.alternativeExplanations ?? [], "errorDetails.alternativeExplanations", { maxItems: 20 })
    },
    evidence: {
      eventIds: stringList(evidenceInput.eventIds ?? [], "evidence.eventIds", { maxItems: 200 }),
      artifactIds: stringList(evidenceInput.artifactIds ?? [], "evidence.artifactIds", { maxItems: 200 }),
      sourceSpanIds: stringList(evidenceInput.sourceSpanIds ?? [], "evidence.sourceSpanIds", { maxItems: 200 }),
      contextManifestIds: stringList(evidenceInput.contextManifestIds ?? [], "evidence.contextManifestIds", { maxItems: 100 }),
      toolInvocationIds: stringList(evidenceInput.toolInvocationIds ?? [], "evidence.toolInvocationIds", { maxItems: 200 }),
      workerInvocationIds: stringList(evidenceInput.workerInvocationIds ?? [], "evidence.workerInvocationIds", { maxItems: 200 }),
      modelCallIds: stringList(evidenceInput.modelCallIds ?? [], "evidence.modelCallIds", { maxItems: 200 }),
      verificationReportIds: stringList(evidenceInput.verificationReportIds ?? [], "evidence.verificationReportIds", { maxItems: 200 }),
      memoryIds: stringList(evidenceInput.memoryIds ?? [], "evidence.memoryIds", { maxItems: 200 }),
      checkpointIds: stringList(evidenceInput.checkpointIds ?? [], "evidence.checkpointIds", { maxItems: 50 }),
      resourceIds: stringList(evidenceInput.resourceIds ?? [], "evidence.resourceIds", { maxItems: 200 })
    },
    strategy: input.strategy,
    maxRecoveryAttempts: integer(input.maxRecoveryAttempts ?? 0, "maxRecoveryAttempts", { min: 0, max: 10 }),
    researcherConfirmed: true
  };
}

export function validateEpisodeEvaluationCaseInput(input = {}) {
  if (input.researcherConfirmed !== true) throw new AgentContractValidationError("researcherConfirmed is required for Episode Evaluation Cases", "researcherConfirmed");
  const episodePackageIds = stringList(input.episodePackageIds ?? [], "episodePackageIds", { maxItems: 5 });
  if (episodePackageIds.length !== 5) throw new AgentContractValidationError("episodePackageIds must contain exactly five H0-H4 packages", "episodePackageIds");
  return {
    name: text(input.name, "name", { max: 240 }),
    episodePackageIds,
    reason: text(input.reason, "reason", { max: 2000 }),
    idempotencyKey: text(input.idempotencyKey, "idempotencyKey", { max: 240 }),
    researcherConfirmed: true
  };
}

export function validateEpisodeEvaluationRunInput(input = {}) {
  if (input.researcherConfirmed !== true) throw new AgentContractValidationError("researcherConfirmed is required for Episode Evaluation Runs", "researcherConfirmed");
  return { reason: text(input.reason, "reason", { max: 2000 }), idempotencyKey: text(input.idempotencyKey, "idempotencyKey", { max: 240 }), researcherConfirmed: true };
}

export function validateEpisodeEvaluationSetInput(input = {}) {
  if (input.researcherConfirmed !== true) throw new AgentContractValidationError("researcherConfirmed is required for Episode Evaluation Sets", "researcherConfirmed");
  const caseIds = stringList(input.caseIds ?? [], "caseIds", { maxItems: 100 });
  if (caseIds.length < 2) throw new AgentContractValidationError("caseIds must contain at least two Cases", "caseIds");
  if (new Set(caseIds).size !== caseIds.length) throw new AgentContractValidationError("caseIds must be unique", "caseIds");
  return {
    caseIds,
    minCases: integer(input.minCases ?? 2, "minCases", { min: 2, max: 100 }),
    reason: text(input.reason, "reason", { max: 2000 }),
    idempotencyKey: text(input.idempotencyKey, "idempotencyKey", { max: 240 }),
    researcherConfirmed: true
  };
}

export function validateCompressionDivergenceInput(input = {}) {
  if (input.researcherConfirmed !== true) throw new AgentContractValidationError("researcherConfirmed is required for Compression Divergence analysis", "researcherConfirmed");
  return {
    maxCandidates: integer(input.maxCandidates ?? 3, "maxCandidates", { min: 1, max: 3 }),
    reason: text(input.reason, "reason", { max: 2000 }),
    idempotencyKey: text(input.idempotencyKey, "idempotencyKey", { max: 240 }),
    researcherConfirmed: true
  };
}

export function validateCompressionGuidelineDecisionInput(input = {}) {
  if (input.researcherConfirmed !== true) throw new AgentContractValidationError("researcherConfirmed is required for Compression Guideline decisions", "researcherConfirmed");
  const expectedCandidateHash = text(input.expectedCandidateHash, "expectedCandidateHash", { max: 120 });
  const expectedParentProfileHash = text(input.expectedParentProfileHash, "expectedParentProfileHash", { max: 120 });
  if (!/^sha256:[a-f0-9]{64}$/.test(expectedCandidateHash) || !/^sha256:[a-f0-9]{64}$/.test(expectedParentProfileHash)) throw new AgentContractValidationError("Compression Guideline decision hashes must be SHA-256", "expectedCandidateHash");
  return {
    decision: choice(input.decision, "decision", ["selected", "rejected"]),
    expectedCandidateHash,
    expectedParentProfileHash,
    reason: text(input.reason, "reason", { max: 2000 }),
    idempotencyKey: text(input.idempotencyKey, "idempotencyKey", { max: 240 }),
    researcherConfirmed: true
  };
}

function objectInput(value, field) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new AgentContractValidationError(`${field} must be an object`, field);
  return value;
}

function stringListOrEmpty(value, field, maxItems = 100) {
  return stringList(value ?? [], field, { maxItems });
}

export function validatePlaybookCandidateInput(input = {}) {
  const applicability = objectInput(input.applicability ?? {}, "applicability");
  const sourceRunIds = stringListOrEmpty(input.sourceRunIds, "sourceRunIds");
  const sourceEventIds = stringListOrEmpty(input.sourceEventIds, "sourceEventIds");
  const sourceArtifactIds = stringListOrEmpty(input.sourceArtifactIds, "sourceArtifactIds");
  const sourceSpanIds = stringListOrEmpty(input.sourceSpanIds, "sourceSpanIds");
  const supportingRecordIds = stringListOrEmpty(input.supportingRecordIds, "supportingRecordIds");
  if (![sourceRunIds, sourceEventIds, sourceArtifactIds, sourceSpanIds, supportingRecordIds].some((list) => list.length)) throw new AgentContractValidationError("At least one provenance reference is required", "sourceRunIds");
  const confidence = Number(input.confidence ?? 0.5);
  if (!Number.isFinite(confidence) || confidence < 0 || confidence > 1) throw new AgentContractValidationError("confidence must be between 0 and 1", "confidence");
  return {
    scopeType: choice(input.scopeType ?? "run", "scopeType", ["run", "project", "program", "agent-role", "system"]),
    scopeId: text(input.scopeId, "scopeId", { max: 240 }),
    programId: text(input.programId ?? "", "programId", { required: false, max: 240 }),
    projectId: text(input.projectId ?? "", "projectId", { required: false, max: 240 }),
    runId: text(input.runId ?? "", "runId", { required: false, max: 240 }),
    category: text(input.category, "category", { max: 120 }),
    content: text(input.content, "content", { max: 4000 }),
    applicability,
    nonApplicability: stringListOrEmpty(input.nonApplicability, "nonApplicability"),
    counterexamples: stringListOrEmpty(input.counterexamples, "counterexamples"),
    sourceRunIds,
    sourceEventIds,
    sourceArtifactIds,
    sourceSpanIds,
    supportingRecordIds,
    privacyClass: choice(input.privacyClass ?? "private", "privacyClass", ["private", "project", "program", "de-identified", "public"]),
    confidence,
    evaluationVersion: text(input.evaluationVersion ?? "", "evaluationVersion", { required: false, max: 120 }),
    reason: text(input.reason, "reason", { max: 2000 }),
    idempotencyKey: text(input.idempotencyKey, "idempotencyKey", { max: 240 }),
    researcherConfirmed: input.researcherConfirmed === true
  };
}

export function validatePlaybookFeedbackInput(input = {}) {
  const eventType = choice(input.eventType, "eventType", ["helpful", "harmful", "neutral", "not-applicable", "conflict", "deprecated", "rollback"]);
  if (["conflict", "deprecated", "rollback"].includes(eventType) && input.researcherConfirmed !== true) throw new AgentContractValidationError("researcherConfirmed is required for this Playbook event", "researcherConfirmed");
  return {
    eventType,
    payload: objectInput(input.payload ?? {}, "payload"),
    reason: text(input.reason, "reason", { max: 2000 }),
    idempotencyKey: text(input.idempotencyKey, "idempotencyKey", { max: 240 }),
    researcherConfirmed: input.researcherConfirmed === true
  };
}

export function validateProgramExperienceCandidateInput(input = {}) {
  const base = validatePlaybookCandidateInput({
    ...input,
    scopeType: "program",
    scopeId: input.programId,
    programId: input.programId,
    content: input.statement,
    privacyClass: input.privacyClass ?? "program"
  });
  if (input.researcherConfirmed !== true) throw new AgentContractValidationError("researcherConfirmed is required for Program Experience candidates", "researcherConfirmed");
  const sourceProjectIds = stringListOrEmpty(input.sourceProjectIds, "sourceProjectIds");
  if (!sourceProjectIds.length) throw new AgentContractValidationError("sourceProjectIds must contain at least one source Project", "sourceProjectIds");
  return { ...base, programId: text(input.programId, "programId", { max: 240 }), sourceProjectIds, researcherConfirmed: true };
}

export function validateCandidateCreateInput(input = {}) {
  const content = objectInput(input.content, "content");
  const sourceSpanIds = stringListOrEmpty(input.sourceSpanIds, "sourceSpanIds");
  return {
    runId: text(input.runId, "runId", { max: 240 }),
    projectId: text(input.projectId, "projectId", { max: 240 }),
    stepId: text(input.stepId, "stepId", { max: 240 }),
    artifactType: choice(input.artifactType, "artifactType", ["task-plan", "finding", "structured-extraction", "evidence-draft", "hypothesis-draft", "experiment-proposal", "result-analysis"]),
    content,
    sourceSpanIds,
    createdByAgentId: text(input.createdByAgentId, "createdByAgentId", { max: 240 }),
    idempotencyKey: text(input.idempotencyKey, "idempotencyKey", { max: 240 })
  };
}

export function validateCandidateVerificationInput(input = {}) {
  const findings = Array.isArray(input.findings) ? input.findings : [];
  if (findings.length > 50 || findings.some((finding) => !finding || typeof finding !== "object" || Array.isArray(finding))) throw new AgentContractValidationError("findings must be an array of bounded objects", "findings");
  return {
    candidateVersionId: text(input.candidateVersionId, "candidateVersionId", { max: 240 }),
    classification: choice(input.classification, "classification", ["correct", "minor-fix", "major-revision", "critically-flawed", "insufficient-evidence", "unsafe-invalid"]),
    findings,
    reason: text(input.reason, "reason", { max: 2000 }),
    idempotencyKey: text(input.idempotencyKey, "idempotencyKey", { max: 240 }),
    researcherConfirmed: input.researcherConfirmed === true
  };
}

export function validateCandidateRevisionInput(input = {}) {
  if (input.researcherConfirmed !== true) throw new AgentContractValidationError("researcherConfirmed is required for Candidate revision Actions", "researcherConfirmed");
  return {
    candidateActionId: text(input.candidateActionId, "candidateActionId", { max: 240 }),
    candidateVersionId: text(input.candidateVersionId, "candidateVersionId", { max: 240 }),
    content: objectInput(input.content, "content"),
    sourceSpanIds: stringListOrEmpty(input.sourceSpanIds, "sourceSpanIds"),
    changedFields: stringListOrEmpty(input.changedFields, "changedFields", 50),
    verifierFindingIds: stringListOrEmpty(input.verifierFindingIds, "verifierFindingIds", 50),
    revisionType: choice(input.revisionType ?? "minor-fix", "revisionType", ["minor-fix", "major-revision", "regeneration"]),
    changeReason: text(input.changeReason, "changeReason", { max: 2000 }),
    idempotencyKey: text(input.idempotencyKey, "idempotencyKey", { max: 240 }),
    researcherConfirmed: true
  };
}

export function validateCandidateRetrievalActionInput(input = {}) {
  if (input.researcherConfirmed !== true) throw new AgentContractValidationError("researcherConfirmed is required for Candidate retrieval Actions", "researcherConfirmed");
  const query = text(input.query, "query", { max: 200 });
  if (query.length < 2) throw new AgentContractValidationError("query must contain at least two characters", "query");
  return {
    candidateVersionId: text(input.candidateVersionId, "candidateVersionId", { max: 240 }),
    expectedRunStateVersion: integer(input.expectedRunStateVersion, "expectedRunStateVersion", { min: 1, max: 1_000_000_000 }),
    query,
    maxResults: integer(input.maxResults ?? 5, "maxResults", { min: 1, max: 8 }),
    modelAssist: input.modelAssist === true,
    reason: text(input.reason, "reason", { max: 2000 }),
    idempotencyKey: text(input.idempotencyKey, "idempotencyKey", { max: 240 }),
    researcherConfirmed: true
  };
}

export function validateCandidateRegenerationActionInput(input = {}) {
  if (input.researcherConfirmed !== true) throw new AgentContractValidationError("researcherConfirmed is required for Candidate regeneration Actions", "researcherConfirmed");
  const expectedRetrievalReturnHash = text(input.expectedRetrievalReturnHash, "expectedRetrievalReturnHash", { max: 120 });
  if (!/^sha256:[a-f0-9]{64}$/.test(expectedRetrievalReturnHash)) throw new AgentContractValidationError("expectedRetrievalReturnHash must be SHA-256", "expectedRetrievalReturnHash");
  return {
    candidateVersionId: text(input.candidateVersionId, "candidateVersionId", { max: 240 }),
    expectedRunStateVersion: integer(input.expectedRunStateVersion, "expectedRunStateVersion", { min: 1, max: 1_000_000_000 }),
    expectedRetrievalReturnHash,
    reason: text(input.reason, "reason", { max: 2000 }),
    idempotencyKey: text(input.idempotencyKey, "idempotencyKey", { max: 240 }),
    researcherConfirmed: true
  };
}

export function validateCandidateReplanActionInput(input = {}) {
  if (input.researcherConfirmed !== true) throw new AgentContractValidationError("researcherConfirmed is required for Candidate Replan Actions", "researcherConfirmed");
  return {
    candidateVersionId: text(input.candidateVersionId, "candidateVersionId", { max: 240 }),
    expectedRunStateVersion: integer(input.expectedRunStateVersion, "expectedRunStateVersion", { min: 1, max: 1_000_000_000 }),
    reason: text(input.reason, "reason", { max: 2000 }),
    idempotencyKey: text(input.idempotencyKey, "idempotencyKey", { max: 240 }),
    researcherConfirmed: true
  };
}

export function validateCandidateReplanDecisionInput(input = {}) {
  if (input.researcherConfirmed !== true) throw new AgentContractValidationError("researcherConfirmed is required for Candidate Replan decisions", "researcherConfirmed");
  const expectedPlanHash = text(input.expectedPlanHash, "expectedPlanHash", { max: 120 });
  const expectedVerificationHash = text(input.expectedVerificationHash, "expectedVerificationHash", { max: 120 });
  if (![expectedPlanHash, expectedVerificationHash].every((value) => /^sha256:[a-f0-9]{64}$/.test(value))) throw new AgentContractValidationError("Candidate Replan decision hashes must be SHA-256", "expectedPlanHash");
  return {
    replanReturnId: text(input.replanReturnId, "replanReturnId", { max: 240 }),
    decision: choice(input.decision, "decision", ["approved", "rejected"]),
    expectedPlanHash,
    expectedVerificationHash,
    reason: text(input.reason, "reason", { max: 2000 }),
    idempotencyKey: text(input.idempotencyKey, "idempotencyKey", { max: 240 }),
    researcherConfirmed: true
  };
}

export function validateCandidateReplanGenerationInput(input = {}) {
  if (input.researcherConfirmed !== true) throw new AgentContractValidationError("researcherConfirmed is required for Candidate Replan generation", "researcherConfirmed");
  const expectedReplanReturnHash = text(input.expectedReplanReturnHash, "expectedReplanReturnHash", { max: 120 });
  const expectedReplanDecisionHash = text(input.expectedReplanDecisionHash, "expectedReplanDecisionHash", { max: 120 });
  if (![expectedReplanReturnHash, expectedReplanDecisionHash].every((value) => /^sha256:[a-f0-9]{64}$/.test(value))) throw new AgentContractValidationError("Candidate Replan generation hashes must be SHA-256", "expectedReplanReturnHash");
  return {
    candidateVersionId: text(input.candidateVersionId, "candidateVersionId", { max: 240 }),
    expectedRunStateVersion: integer(input.expectedRunStateVersion, "expectedRunStateVersion", { min: 1, max: 1_000_000_000 }),
    replanReturnId: text(input.replanReturnId, "replanReturnId", { max: 240 }),
    replanDecisionId: text(input.replanDecisionId, "replanDecisionId", { max: 240 }),
    expectedReplanReturnHash,
    expectedReplanDecisionHash,
    reason: text(input.reason, "reason", { max: 2000 }),
    idempotencyKey: text(input.idempotencyKey, "idempotencyKey", { max: 240 }),
    researcherConfirmed: true
  };
}

export function validateCandidateCriticalGenerationInput(input = {}) {
  if (input.researcherConfirmed !== true) throw new AgentContractValidationError("researcherConfirmed is required for critical Candidate replacement", "researcherConfirmed");
  return {
    candidateVersionId: text(input.candidateVersionId, "candidateVersionId", { max: 240 }),
    expectedRunStateVersion: integer(input.expectedRunStateVersion, "expectedRunStateVersion", { min: 1, max: 1_000_000_000 }),
    reason: text(input.reason, "reason", { max: 2000 }),
    idempotencyKey: text(input.idempotencyKey, "idempotencyKey", { max: 240 }),
    researcherConfirmed: true
  };
}

export function validateCandidateFindingCloseInput(input = {}) {
  return {
    candidateVersionId: text(input.candidateVersionId, "candidateVersionId", { max: 240 }),
    reason: text(input.reason, "reason", { max: 2000 }),
    idempotencyKey: text(input.idempotencyKey, "idempotencyKey", { max: 240 }),
    researcherConfirmed: input.researcherConfirmed === true
  };
}

export function validateExperimentProposalInput(input = {}) {
  return {
    hypothesisId: text(input.hypothesisId, "hypothesisId", { max: 240 }),
    stepId: text(input.stepId, "stepId", { max: 240 }),
    objective: text(input.objective, "objective", { max: 2000 }),
    variable: text(input.variable, "variable", { max: 240 }),
    baselineValue: text(input.baselineValue, "baselineValue", { max: 500 }),
    testValue: text(input.testValue, "testValue", { max: 500 }),
    fixedVariables: objectInput(input.fixedVariables ?? {}, "fixedVariables"),
    controls: stringListOrEmpty(input.controls, "controls", 50),
    measurement: text(input.measurement, "measurement", { max: 1000 }),
    expectedOutcome: text(input.expectedOutcome, "expectedOutcome", { max: 2000 }),
    falsifyingOutcome: text(input.falsifyingOutcome, "falsifyingOutcome", { max: 2000 }),
    rationale: text(input.rationale, "rationale", { max: 4000 }),
    sourceSpanIds: stringList(input.sourceSpanIds ?? [], "sourceSpanIds", { maxItems: 100 }),
    safetyBoundaries: stringListOrEmpty(input.safetyBoundaries, "safetyBoundaries", 50),
    stopConditions: stringListOrEmpty(input.stopConditions, "stopConditions", 50),
    idempotencyKey: text(input.idempotencyKey, "idempotencyKey", { max: 240 })
  };
}

export function validateExperimentProposalDesignInput(input = {}) {
  if (input.researcherConfirmed !== true) throw new AgentContractValidationError("researcherConfirmed is required for replacement Experiment Design", "researcherConfirmed");
  const design = validateExperimentProposalInput({ ...input, stepId: input.stepId || "replacement-design", idempotencyKey: input.idempotencyKey || "replacement-design" });
  if (!design.controls.length) throw new AgentContractValidationError("controls must include at least one matched control", "controls");
  if (!design.safetyBoundaries.length) throw new AgentContractValidationError("safetyBoundaries must not be empty", "safetyBoundaries");
  if (!design.stopConditions.length) throw new AgentContractValidationError("stopConditions must not be empty", "stopConditions");
  if (design.baselineValue === design.testValue) throw new AgentContractValidationError("testValue must differ from baselineValue", "testValue");
  const { stepId, idempotencyKey, ...replacementDesign } = design;
  return { ...replacementDesign, researcherConfirmed: true };
}

export function validateResultAnalysisInput(input = {}) {
  const numeric = (value, field) => {
    if (value == null || value === "") return null;
    const number = Number(value);
    if (!Number.isFinite(number)) throw new AgentContractValidationError(`${field} must be numeric`, field);
    return number;
  };
  return {
    proposalCandidateId: text(input.proposalCandidateId, "proposalCandidateId", { max: 240 }),
    experimentResultId: text(input.experimentResultId, "experimentResultId", { max: 240 }),
    observedValue: numeric(input.observedValue, "observedValue"),
    expectedValue: numeric(input.expectedValue, "expectedValue"),
    tolerance: numeric(input.tolerance, "tolerance"),
    limitations: stringListOrEmpty(input.limitations, "limitations", 50),
    stepId: text(input.stepId, "stepId", { max: 240 }),
    idempotencyKey: text(input.idempotencyKey, "idempotencyKey", { max: 240 }),
    researcherConfirmed: input.researcherConfirmed === true
  };
}

export function validateAgenticRetrievalPlanInput(input = {}) {
  if (input.researcherConfirmed !== true) throw new AgentContractValidationError("researcherConfirmed is required for Agentic Retrieval Plans", "researcherConfirmed");
  const allowedChannels = stringList(input.allowedChannels ?? [], "allowedChannels", { maxItems: 4 });
  if (allowedChannels.some((channel) => !["lexical", "dense", "graph", "structure"].includes(channel))) throw new AgentContractValidationError("allowedChannels contains an unsupported channel", "allowedChannels");
  const evidenceCoverageTarget = Number(input.evidenceCoverageTarget ?? 1);
  if (!Number.isFinite(evidenceCoverageTarget) || evidenceCoverageTarget <= 0 || evidenceCoverageTarget > 1) throw new AgentContractValidationError("evidenceCoverageTarget must be between 0 and 1", "evidenceCoverageTarget");
  return {
    agentId: text(input.agentId, "agentId", { max: 240 }),
    roleId: choice(input.roleId, "roleId", AGENT_ROLE_IDS),
    queryText: text(input.queryText, "queryText", { max: 2000 }),
    researchMode: text(input.researchMode ?? "reaction-optimization", "researchMode", { max: 120 }),
    maxWorkers: integer(input.maxWorkers ?? 3, "maxWorkers", { min: 1, max: 8 }),
    maxToolCalls: integer(input.maxToolCalls ?? 8, "maxToolCalls", { min: 1, max: 100 }),
    maxTokens: integer(input.maxTokens ?? 6000, "maxTokens", { min: 512, max: 100000 }),
    maxDurationSeconds: integer(input.maxDurationSeconds ?? 120, "maxDurationSeconds", { min: 5, max: 3600 }),
    maxRounds: integer(input.maxRounds ?? 3, "maxRounds", { min: 1, max: 3 }),
    evidenceCoverageTarget,
    allowedChannels: allowedChannels.length ? allowedChannels : null,
    reason: text(input.reason, "reason", { max: 2000 }),
    idempotencyKey: text(input.idempotencyKey, "idempotencyKey", { max: 240 }),
    researcherConfirmed: true
  };
}

export function validateResearchDraftPromotionInput(input = {}) {
  if (input.researcherConfirmed !== true) {
    throw new AgentContractValidationError(
      "researcherConfirmed is required before promoting Drafts to formal records",
      "researcherConfirmed"
    );
  }
  const observedDate = new Date(input.observedAt);
  const availableDate = new Date(input.availableToSystemAt);
  if (!Number.isFinite(observedDate.getTime())) {
    throw new AgentContractValidationError("observedAt must be a valid timestamp", "observedAt");
  }
  if (!Number.isFinite(availableDate.getTime())) {
    throw new AgentContractValidationError("availableToSystemAt must be a valid timestamp", "availableToSystemAt");
  }
  const observedAt = observedDate.toISOString();
  const availableToSystemAt = availableDate.toISOString();
  if (new Date(availableToSystemAt) < new Date(observedAt)) {
    throw new AgentContractValidationError(
      "availableToSystemAt cannot be earlier than observedAt",
      "availableToSystemAt"
    );
  }
  const evidenceConfidence = Number(input.evidenceConfidence ?? 0.8);
  if (!Number.isFinite(evidenceConfidence) || evidenceConfidence < 0 || evidenceConfidence > 1) {
    throw new AgentContractValidationError("evidenceConfidence must be between 0 and 1", "evidenceConfidence");
  }
  return {
    evidenceDraftArtifactId: text(input.evidenceDraftArtifactId, "evidenceDraftArtifactId", { max: 200 }),
    evidenceDraftVersion: integer(input.evidenceDraftVersion, "evidenceDraftVersion", { min: 1, max: 1_000_000 }),
    hypothesisDraftArtifactId: text(input.hypothesisDraftArtifactId, "hypothesisDraftArtifactId", { max: 200 }),
    hypothesisDraftVersion: integer(input.hypothesisDraftVersion, "hypothesisDraftVersion", { min: 1, max: 1_000_000 }),
    structuredDraftArtifactId: text(input.structuredDraftArtifactId, "structuredDraftArtifactId", { max: 200 }),
    structuredDraftVersion: integer(input.structuredDraftVersion, "structuredDraftVersion", { min: 1, max: 1_000_000 }),
    researcherConfirmed: true,
    reason: text(input.reason, "reason", { max: 4000 }),
    evidenceTitle: text(input.evidenceTitle, "evidenceTitle", { max: 240 }),
    evidenceSummary: text(input.evidenceSummary, "evidenceSummary", { max: 8000 }),
    evidenceConfidence,
    observedAt,
    availableToSystemAt
  };
}

export function validateResearcherReactionStructureInput(input = {}) {
  if (input.researcherConfirmed !== true) {
    throw new AgentContractValidationError("researcherConfirmed is required for a researcher-provided reaction structure", "researcherConfirmed");
  }
  const components = (value, field) => {
    if (!Array.isArray(value) || value.length < 1 || value.length > 12) {
      throw new AgentContractValidationError(`${field} must contain 1-12 structures`, field);
    }
    return value.map((item, index) => ({
      name: text(item?.name, `${field}.${index}.name`, { required: false, max: 240 }),
      smiles: text(item?.smiles, `${field}.${index}.smiles`, { max: 2000 })
    }));
  };
  return {
    artifactId: text(input.artifactId, "artifactId", { max: 200 }),
    expectedArtifactVersion: integer(input.expectedArtifactVersion, "expectedArtifactVersion", { min: 1, max: 1_000_000 }),
    expectedRunStateVersion: integer(input.expectedRunStateVersion, "expectedRunStateVersion", { min: 1, max: 1_000_000 }),
    reactants: components(input.reactants, "reactants"),
    products: components(input.products, "products"),
    reason: text(input.reason, "reason", { max: 4000 }),
    researcherConfirmed: true
  };
}
