import crypto from "node:crypto";
import {
  authorizeCapabilitySelection,
  authorizeSkillSelection,
  capabilityRequestFingerprint,
  getRolePermissionPolicy,
  routeCapabilityRequest,
  routeSkillRequest
} from "@auto-r/agent";
import { query, withTransaction } from "./database.mjs";

const INTERNAL_SERVER_ID = "capability-server-internal-research";
const SCHOLARLY_SERVER_ID = "capability-server-scholarly-discovery";
const APPROVED_BRIEF_TOOL_ID = "get-approved-brief-v1";
const ONLINE_LITERATURE_TOOL_ID = "discover-online-literature-v2";
const ONLINE_LITERATURE_SKILL_ID = "online-literature-discovery-skill-v2";
const ONLINE_LITERATURE_TOOL_ID_V3 = "discover-online-literature-v3";
const ONLINE_LITERATURE_SKILL_ID_V3 = "online-literature-discovery-skill-v3";
const ONLINE_LITERATURE_TOOL_ID_V4 = "discover-online-literature-v4";
const ONLINE_LITERATURE_SKILL_ID_V4 = "online-literature-discovery-skill-v4";
const makeId = (prefix) => `${prefix}-${crypto.randomUUID()}`;
const iso = (value) => value == null ? null : new Date(value).toISOString();

const approvedBriefInputSchema = {
  type: "object",
  required: ["runId"],
  additionalProperties: false,
  properties: { runId: { type: "string", maxLength: 200 } }
};

const approvedBriefOutputSchema = {
  type: "object",
  required: [
    "runId", "projectId", "briefId", "briefVersion", "researchMode", "title",
    "objective", "scope", "successCriteria", "safetyBoundaries", "approvedSources",
    "informationCutoff"
  ],
  additionalProperties: false,
  properties: {
    runId: { type: "string", maxLength: 200 },
    projectId: { type: "string", maxLength: 200 },
    briefId: { type: "string", maxLength: 200 },
    briefVersion: { type: "integer" },
    researchMode: { type: "string", maxLength: 120 },
    title: { type: "string", maxLength: 4000 },
    objective: { type: "string", maxLength: 8000 },
    scope: { type: "array" },
    successCriteria: { type: "array" },
    safetyBoundaries: { type: "array" },
    approvedSources: { type: "array" },
    informationCutoff: { type: "string", maxLength: 120 }
  }
};

const literatureSearchInputSchema = {
  type: "object",
  required: ["runId", "query"],
  additionalProperties: false,
  properties: {
    runId: { type: "string", maxLength: 200 },
    query: { type: "string", minLength: 2, maxLength: 200 },
    maxResults: { type: "integer", minimum: 1, maximum: 20 }
  }
};

const literatureSearchOutputSchema = {
  type: "object",
  required: ["runId", "projectId", "query", "results"],
  additionalProperties: false,
  properties: {
    runId: { type: "string", maxLength: 200 },
    projectId: { type: "string", maxLength: 200 },
    query: { type: "string", maxLength: 200 },
    results: {
      type: "array",
      maxItems: 20,
      items: {
        type: "object",
        required: ["documentId", "documentTitle", "pageNumber", "quote", "context", "rank"],
        additionalProperties: false,
        properties: {
          documentId: { type: "string", maxLength: 200 },
          documentTitle: { type: "string", maxLength: 4000 },
          pageNumber: { type: "integer", minimum: 1 },
          printedPageLabel: { type: "string", maxLength: 200 },
          quote: { type: "string", maxLength: 1200 },
          context: { type: "string", maxLength: 1600 },
          rank: { type: "number" }
        }
      }
    }
  }
};

const sourceSpanInputSchema = {
  type: "object",
  required: ["runId", "documentId", "pageNumber"],
  additionalProperties: false,
  properties: {
    runId: { type: "string", maxLength: 200 },
    documentId: { type: "string", maxLength: 200 },
    pageNumber: { type: "integer", minimum: 1 }
  }
};

const sourceSpanOutputSchema = {
  type: "object",
  required: ["runId", "projectId", "documentId", "documentTitle", "pageNumber", "textContent", "textItems"],
  additionalProperties: false,
  properties: {
    runId: { type: "string", maxLength: 200 },
    projectId: { type: "string", maxLength: 200 },
    documentId: { type: "string", maxLength: 200 },
    documentTitle: { type: "string", maxLength: 4000 },
    pageNumber: { type: "integer", minimum: 1 },
    printedPageLabel: { type: "string", maxLength: 200 },
    textContent: { type: "string", maxLength: 100000 },
    textItems: { type: "array", maxItems: 10000 },
    characterCount: { type: "integer", minimum: 0 }
  }
};

const onlineLiteratureInputSchemaV2 = {
  type: "object",
  required: ["runId", "query", "queryPrivacy", "providers", "maxResults", "researcherConfirmed"],
  additionalProperties: false,
  properties: {
    runId: { type: "string", maxLength: 200 },
    query: { type: "string", minLength: 2, maxLength: 500 },
    queryPrivacy: { type: "string", enum: ["public"] },
    providers: { type: "array", maxItems: 3, items: { type: "string", enum: ["chemrxiv", "crossref", "openalex"] } },
    maxResults: { type: "integer", minimum: 1, maximum: 20 },
    informationCutoff: { type: "string", maxLength: 120 },
    resolveOpenAccess: { type: "boolean" },
    researcherConfirmed: { type: "boolean", enum: [true] }
  }
};

const onlineLiteratureInputSchemaV3 = {
  ...onlineLiteratureInputSchemaV2,
  properties: {
    ...onlineLiteratureInputSchemaV2.properties,
    providers: { type: "array", maxItems: 4, items: { type: "string", enum: ["chemrxiv", "crossref", "openalex", "google-scholar"] } },
    queryVariants: { type: "array", maxItems: 3, items: { type: "object", additionalProperties: false, required: ["purpose", "query"], properties: { purpose: { type: "string", minLength: 2, maxLength: 80 }, query: { type: "string", minLength: 2, maxLength: 500 } } } }
  }
};

const onlineLiteratureInputSchemaV4 = {
  ...onlineLiteratureInputSchemaV3,
  properties: {
    ...onlineLiteratureInputSchemaV3.properties,
    maxResults: { type: "integer", minimum: 1, maximum: 100 }
  }
};

const onlineLiteratureOutputSchema = {
  type: "object",
  required: ["adapterVersion", "queryHash", "queryPrivacy", "candidates", "providerCalls", "metadataOnly", "fullTextRetrieved", "evidenceEligible", "formalRecordWrite", "resultHash"],
  additionalProperties: false,
  properties: {
    adapterVersion: { type: "string", maxLength: 120 },
    queryHash: { type: "string", maxLength: 100 },
    queryPrivacy: { type: "string", enum: ["public"] },
    informationCutoff: {},
    candidates: { type: "array", maxItems: 20 },
    providerCalls: { type: "array", maxItems: 42 },
    metadataOnly: { type: "boolean", enum: [true] },
    fullTextRetrieved: { type: "boolean", enum: [false] },
    evidenceEligible: { type: "boolean", enum: [false] },
    formalRecordWrite: { type: "boolean", enum: [false] },
    resultHash: { type: "string", maxLength: 100 }
  }
};

const onlineLiteratureOutputSchemaV3 = {
  ...onlineLiteratureOutputSchema,
  properties: {
    ...onlineLiteratureOutputSchema.properties,
    queryVariants: { type: "array", maxItems: 3, items: { type: "object", additionalProperties: false, required: ["purpose", "query"], properties: { purpose: { type: "string", minLength: 2, maxLength: 80 }, query: { type: "string", minLength: 2, maxLength: 500 } } } }
  }
};

const onlineLiteratureOutputSchemaV4 = {
  ...onlineLiteratureOutputSchemaV3,
  properties: {
    ...onlineLiteratureOutputSchemaV3.properties,
    candidates: { type: "array", maxItems: 100 },
    providerCalls: { type: "array", maxItems: 400 }
  }
};

const approvedBriefDefinition = Object.freeze({
  toolId: APPROVED_BRIEF_TOOL_ID,
  serverId: INTERNAL_SERVER_ID,
  name: APPROVED_BRIEF_TOOL_ID,
  capabilitySummary: "Read the researcher-approved Brief bound to the current Run.",
  inputSchema: approvedBriefInputSchema,
  outputSchema: approvedBriefOutputSchema,
  sideEffectLevel: "read-only",
  requiredScopes: ["brief:read"],
  privacyClasses: ["project"],
  idempotencyStrategy: "run-tool-key",
  retryPolicy: { maxAttempts: 1, retryable: false },
  costClass: "internal",
  latencyClass: "low",
  compatibility: { agentRoles: ["research-supervisor"], researchModes: ["reaction-optimization", "reaction-discovery", "mechanism"] },
  trustTier: "internal",
  version: "1",
  status: "active",
  credentialRef: null
});

const literatureSearchDefinition = Object.freeze({
  toolId: "search-literature-v1",
  serverId: INTERNAL_SERVER_ID,
  name: "search-literature-v1",
  capabilitySummary: "Search ready Program PDF pages with the lexical baseline inside the current Project scope.",
  inputSchema: literatureSearchInputSchema,
  outputSchema: literatureSearchOutputSchema,
  sideEffectLevel: "read-only",
  requiredScopes: ["literature:read"],
  privacyClasses: ["project"],
  idempotencyStrategy: "run-tool-query-key",
  retryPolicy: { maxAttempts: 1, retryable: false },
  costClass: "internal",
  latencyClass: "low",
  compatibility: { agentRoles: ["retrieval-worker"], researchModes: ["reaction-optimization", "reaction-discovery", "mechanism"] },
  trustTier: "internal",
  version: "1",
  status: "active",
  credentialRef: null
});

const sourceSpanDefinition = Object.freeze({
  toolId: "get-source-span-v1",
  serverId: INTERNAL_SERVER_ID,
  name: "get-source-span-v1",
  capabilitySummary: "Read one exact page Source Span from a ready Program PDF inside the current Project scope.",
  inputSchema: sourceSpanInputSchema,
  outputSchema: sourceSpanOutputSchema,
  sideEffectLevel: "read-only",
  requiredScopes: ["source-span:read"],
  privacyClasses: ["project"],
  idempotencyStrategy: "run-tool-page-key",
  retryPolicy: { maxAttempts: 1, retryable: false },
  costClass: "internal",
  latencyClass: "low",
  compatibility: { agentRoles: ["retrieval-worker"], researchModes: ["reaction-optimization", "reaction-discovery", "mechanism"] },
  trustTier: "internal",
  version: "1",
  status: "active",
  credentialRef: null
});

const onlineLiteratureDefinition = Object.freeze({
  toolId: ONLINE_LITERATURE_TOOL_ID,
  serverId: SCHOLARLY_SERVER_ID,
  name: ONLINE_LITERATURE_TOOL_ID,
  capabilitySummary: "Search evaluated scholarly metadata providers for DOI-bound literature candidates and legal open-access locations.",
  inputSchema: onlineLiteratureInputSchemaV2,
  outputSchema: onlineLiteratureOutputSchema,
  sideEffectLevel: "read-only",
  requiredScopes: ["online-literature:search"],
  privacyClasses: ["public"],
  idempotencyStrategy: "run-tool-public-query-key",
  retryPolicy: { maxAttempts: 1, retryable: false },
  costClass: "external-metered",
  latencyClass: "interactive",
  compatibility: { agentRoles: ["retrieval-worker"], researchModes: ["reaction-optimization", "reaction-discovery", "mechanism"] },
  trustTier: "verified",
  version: "1",
  status: "active",
  credentialRef: null,
  activationPolicy: "evaluated-researcher"
});

const onlineLiteratureDefinitionV3 = Object.freeze({
  ...onlineLiteratureDefinition,
  toolId: ONLINE_LITERATURE_TOOL_ID_V3,
  name: ONLINE_LITERATURE_TOOL_ID_V3,
  capabilitySummary: "Search evaluated scholarly metadata providers including the optional SerpApi Google Scholar engine without claiming full-text access.",
  inputSchema: onlineLiteratureInputSchemaV3,
  outputSchema: onlineLiteratureOutputSchemaV3
});

const onlineLiteratureDefinitionV4 = Object.freeze({
  ...onlineLiteratureDefinitionV3,
  toolId: ONLINE_LITERATURE_TOOL_ID_V4,
  name: ONLINE_LITERATURE_TOOL_ID_V4,
  capabilitySummary: "Search up to 100 deduplicated scholarly metadata candidates across evaluated providers without claiming full-text access.",
  inputSchema: onlineLiteratureInputSchemaV4,
  outputSchema: onlineLiteratureOutputSchemaV4
});

const definitions = Object.freeze({
  [approvedBriefDefinition.toolId]: approvedBriefDefinition,
  [literatureSearchDefinition.toolId]: literatureSearchDefinition,
  [sourceSpanDefinition.toolId]: sourceSpanDefinition,
  [onlineLiteratureDefinition.toolId]: onlineLiteratureDefinition,
  [onlineLiteratureDefinitionV3.toolId]: onlineLiteratureDefinitionV3,
  [onlineLiteratureDefinitionV4.toolId]: onlineLiteratureDefinitionV4
});

function makeSkill(input) {
  return Object.freeze({
    ...input,
    instructionHash: `sha256:${stableHash(input.instructions)}`,
    instructionTokenCount: Math.ceil(input.instructions.length / 4)
  });
}

const skillDefinitions = Object.freeze({
  "research-planning-skill-v1": makeSkill({
    skillId: "research-planning-skill-v1",
    serverId: INTERNAL_SERVER_ID,
    name: "Research planning",
    capabilitySummary: "Structure a researcher-confirmed brief into bounded tasks and review gates.",
    instructions: "Use only the approved Research Brief. Decompose the objective into observable tasks, keep each task within its Role and Tool envelope, state why each task is needed, and stop before proposing any consequential action. Never invent evidence, credentials, or permissions.",
    requiredTools: [APPROVED_BRIEF_TOOL_ID],
    requiredScopes: ["brief:read"],
    privacyClasses: ["project"],
    compatibility: { agentRoles: ["research-supervisor"], researchModes: ["reaction-optimization", "reaction-discovery", "mechanism"] },
    latencyClass: "low",
    sideEffectLevel: "draft-only",
    trustTier: "internal",
    version: "1",
    status: "active",
    evaluationVersion: "skill-eval-v1"
  }),
  "literature-retrieval-skill-v1": makeSkill({
    skillId: "literature-retrieval-skill-v1",
    serverId: INTERNAL_SERVER_ID,
    name: "Literature retrieval",
    capabilitySummary: "Find exact source spans in the approved Program literature and preserve citation provenance.",
    instructions: "Search only the approved Program literature through the loaded read-only Tools. Prefer exact Source Spans, preserve document and page identifiers, and report uncertainty when text is unavailable. Do not use external network access, guess chemical structures, or promote findings into formal records.",
    requiredTools: ["search-literature-v1", "get-source-span-v1"],
    requiredScopes: ["literature:read", "source-span:read"],
    privacyClasses: ["project"],
    compatibility: { agentRoles: ["retrieval-worker"], researchModes: ["reaction-optimization", "reaction-discovery", "mechanism"] },
    latencyClass: "low",
    sideEffectLevel: "draft-only",
    trustTier: "internal",
    version: "1",
    status: "active",
    evaluationVersion: "skill-eval-v1"
  }),
  "chemistry-extraction-skill-v1": makeSkill({
    skillId: "chemistry-extraction-skill-v1",
    serverId: INTERNAL_SERVER_ID,
    name: "Chemistry extraction",
    capabilitySummary: "Extract source-grounded chemistry fields without guessing missing structures.",
    instructions: "Extract only fields supported by the Source Span. Preserve raw SMILES and record explicit missing or ambiguous values. Do not infer reactants, products, catalysts, or conditions from unrelated context, and leave formal promotion to the researcher gate.",
    requiredTools: ["get-source-span-v1"],
    requiredScopes: ["source-span:read"],
    privacyClasses: ["project"],
    compatibility: { agentRoles: ["chemistry-extractor"], researchModes: ["reaction-optimization", "reaction-discovery", "mechanism"] },
    latencyClass: "low",
    sideEffectLevel: "draft-only",
    trustTier: "internal",
    version: "1",
    status: "active",
    evaluationVersion: "skill-eval-v1"
  }),
  "citation-review-skill-v1": makeSkill({
    skillId: "citation-review-skill-v1",
    serverId: INTERNAL_SERVER_ID,
    name: "Citation review",
    capabilitySummary: "Check claims against exact Source Spans before researcher review.",
    instructions: "For every claim, require an exact Source Span or mark it unsupported. Check page identifiers, quote fidelity, and cutoff compliance. Return review findings only; never rewrite evidence or bypass the verification and approval gates.",
    requiredTools: ["get-source-span-v1"],
    requiredScopes: ["source-span:read"],
    privacyClasses: ["project"],
    compatibility: { agentRoles: ["verifier-auditor"], researchModes: ["reaction-optimization", "reaction-discovery", "mechanism"] },
    latencyClass: "low",
    sideEffectLevel: "draft-only",
    trustTier: "internal",
    version: "1",
    status: "active",
    evaluationVersion: "skill-eval-v1"
  }),
  [ONLINE_LITERATURE_SKILL_ID]: makeSkill({
    skillId: ONLINE_LITERATURE_SKILL_ID,
    serverId: SCHOLARLY_SERVER_ID,
    name: "Online literature discovery",
    capabilitySummary: "Find DOI-bound scholarly candidates through evaluated metadata providers without claiming full-text access.",
    instructions: "Send only a researcher-confirmed public query through the authorized scholarly discovery Tool. Treat every result as metadata-only and untrusted until selected, legally acquired, hashed, Source-Spanned and citation-verified. Never claim that a Model Provider grants publisher access, never transmit private chemistry, and never create Evidence or a formal scientific record from search metadata.",
    requiredTools: [ONLINE_LITERATURE_TOOL_ID],
    requiredScopes: ["online-literature:search"],
    privacyClasses: ["public"],
    compatibility: { agentRoles: ["retrieval-worker"], researchModes: ["reaction-optimization", "reaction-discovery", "mechanism"] },
    latencyClass: "interactive",
    sideEffectLevel: "draft-only",
    trustTier: "verified",
    version: "2",
    status: "active",
    evaluationVersion: "capability-evaluator-v1",
    activationPolicy: "evaluated-researcher"
  }),
  [ONLINE_LITERATURE_SKILL_ID_V3]: makeSkill({
    skillId: ONLINE_LITERATURE_SKILL_ID_V3,
    serverId: SCHOLARLY_SERVER_ID,
    name: "Online literature discovery v3",
    capabilitySummary: "Find DOI-bound scholarly candidates through evaluated metadata providers including the optional Google Scholar SerpApi engine.",
    instructions: "Send only a researcher-confirmed public query through the authorized scholarly discovery Tool. Treat every result as metadata-only and untrusted until selected, legally acquired, hashed, Source-Spanned and citation-verified. Never claim that a Model Provider grants publisher access, never transmit private chemistry, and never create Evidence or a formal scientific record from search metadata. Google Scholar results are third-party indexed metadata and require separate access and licence verification.",
    requiredTools: [ONLINE_LITERATURE_TOOL_ID_V3],
    requiredScopes: ["online-literature:search"],
    privacyClasses: ["public"],
    compatibility: { agentRoles: ["retrieval-worker"], researchModes: ["reaction-optimization", "reaction-discovery", "mechanism"] },
    latencyClass: "interactive",
    sideEffectLevel: "draft-only",
    trustTier: "verified",
    version: "3",
    status: "active",
    evaluationVersion: "capability-evaluator-v1",
    activationPolicy: "evaluated-researcher"
  }),
  [ONLINE_LITERATURE_SKILL_ID_V4]: makeSkill({
    skillId: ONLINE_LITERATURE_SKILL_ID_V4,
    serverId: SCHOLARLY_SERVER_ID,
    name: "Large-scale online literature discovery v4",
    capabilitySummary: "Build a deduplicated scholarly candidate set of up to 100 records, including optional Google Scholar metadata.",
    instructions: "Send only researcher-confirmed public query variants through the authorized v4 scholarly discovery Tool. Treat every result as metadata-only until lawful acquisition and Source Span verification. Preserve query-purpose provenance, deduplicate records across providers, and do not turn a candidate count into evidence strength. Never claim publisher access, infer missing chemistry, or create formal scientific records from metadata.",
    requiredTools: [ONLINE_LITERATURE_TOOL_ID_V4],
    requiredScopes: ["online-literature:search"],
    privacyClasses: ["public"],
    compatibility: { agentRoles: ["retrieval-worker"], researchModes: ["reaction-optimization", "reaction-discovery", "mechanism"] },
    latencyClass: "interactive",
    sideEffectLevel: "draft-only",
    trustTier: "verified",
    version: "4",
    status: "active",
    evaluationVersion: "capability-evaluator-v1",
    activationPolicy: "evaluated-researcher"
  })
});

function stableHash(value) {
  return crypto.createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

function mapCapabilityRequest(row) {
  return {
    id: row.id,
    sequence: Number(row.sequence),
    runId: row.run_id,
    stepId: row.step_id,
    projectId: row.project_id,
    programId: row.program_id,
    agentId: row.agent_id,
    roleId: row.role_id,
    runStateVersion: Number(row.run_state_version),
    informationCutoff: iso(row.information_cutoff),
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
    requestFingerprint: row.request_fingerprint,
    discoveryRound: Number(row.discovery_round),
    createdBy: row.created_by,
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

function mapDiscoveryEvent(row) {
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
    authorizedBy: row.authorized_by,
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
    loadedBy: row.loaded_by,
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
    projectId: row.project_id,
    programId: row.program_id,
    agentId: row.agent_id,
    roleId: row.role_id,
    runStateVersion: Number(row.run_state_version),
    informationCutoff: iso(row.information_cutoff),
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
    createdBy: row.created_by,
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
    authorizedBy: row.authorized_by,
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
    loadedBy: row.loaded_by,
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

export async function initializeAgentToolRepository() {
  await query(
    `INSERT INTO capability_servers (
      id, provider, trust_tier, permission_domain, description,
      data_residency, auth_profile_type, health, version, source, status
    ) VALUES ($1, 'auto-r', 'internal', 'research-runtime',
      'Built-in read-only tools executed by the Harness.', 'local', 'none',
      'healthy', '1', 'application', 'active')
    ON CONFLICT (id) DO NOTHING`,
    [INTERNAL_SERVER_ID]
  );
  await query(
    `INSERT INTO capability_servers (
      id, provider, trust_tier, permission_domain, description,
      data_residency, auth_profile_type, health, version, source, status,
      activation_policy
    ) VALUES ($1, 'crossref-openalex-unpaywall', 'verified', 'scholarly-discovery',
      'External scholarly metadata and open-access resolution; metadata candidates only.',
      'external', 'optional-vault', 'healthy', '1', 'application', 'active',
      'evaluated-researcher')
    ON CONFLICT (id) DO NOTHING`,
    [SCHOLARLY_SERVER_ID]
  );
  for (const tool of Object.values(definitions)) {
    await query(
    `INSERT INTO capability_tools (
      id, server_id, name, capability_summary, input_schema, output_schema,
      side_effect_level, required_scopes, privacy_classes, idempotency_strategy,
      retry_policy, cost_class, latency_class, compatibility, trust_tier,
      version, status, credential_ref, activation_policy
    ) VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7, $8::jsonb, $9::jsonb,
      $10, $11::jsonb, $12, $13, $14::jsonb, $15, $16, $17, $18, $19)
    ON CONFLICT (id) DO NOTHING`,
    [
      tool.toolId,
      tool.serverId,
      tool.name,
      tool.capabilitySummary,
      JSON.stringify(tool.inputSchema),
      JSON.stringify(tool.outputSchema),
      tool.sideEffectLevel,
      JSON.stringify(tool.requiredScopes),
      JSON.stringify(tool.privacyClasses),
      tool.idempotencyStrategy,
      JSON.stringify(tool.retryPolicy),
      tool.costClass,
      tool.latencyClass,
      JSON.stringify(tool.compatibility),
      tool.trustTier,
      tool.version,
      tool.status,
      tool.credentialRef,
      tool.activationPolicy || "baseline-internal"
    ]
    );
  }
  for (const skill of Object.values(skillDefinitions)) {
    await query(
      `INSERT INTO capability_skills (
        id, server_id, name, capability_summary, instructions, required_tools,
        required_scopes, privacy_classes, compatibility, latency_class, side_effect_level,
        trust_tier, version, status, evaluation_version, instruction_hash,
        instruction_token_count, activation_policy
      ) VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8::jsonb, $9::jsonb,
        $10, $11, $12, $13, $14, $15, $16, $17, $18)
      ON CONFLICT (id) DO NOTHING`,
      [
        skill.skillId, skill.serverId, skill.name, skill.capabilitySummary, skill.instructions,
        JSON.stringify(skill.requiredTools), JSON.stringify(skill.requiredScopes),
        JSON.stringify(skill.privacyClasses), JSON.stringify(skill.compatibility), skill.latencyClass,
        skill.sideEffectLevel, skill.trustTier, skill.version, skill.status,
        skill.evaluationVersion, skill.instructionHash, skill.instructionTokenCount,
        skill.activationPolicy || "baseline-internal"
      ]
    );
  }
}

export async function getCapabilityDiscoveryForRun(runId) {
  const [requests, decisions, events, authorizations, loads, lifecycleEvents, skillRequests, skillDecisions, skillAuthorizations, skillLoads, skillLifecycleEvents] = await Promise.all([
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
    query("SELECT * FROM agent_capability_skill_lifecycle_events WHERE run_id = $1 ORDER BY sequence", [runId])
  ]);
  return {
    requests: requests.rows.map(mapCapabilityRequest),
    decisions: decisions.rows.map(mapCapabilityDecision),
    events: events.rows.map(mapDiscoveryEvent),
    authorizations: authorizations.rows.map(mapCapabilityAuthorization),
    loads: loads.rows.map(mapCapabilityLoad),
    lifecycleEvents: lifecycleEvents.rows.map(mapCapabilityLifecycleEvent),
    skillRequests: skillRequests.rows.map(mapSkillRequest),
    skillDecisions: skillDecisions.rows.map(mapSkillDecision),
    skillAuthorizations: skillAuthorizations.rows.map(mapSkillAuthorization),
    skillLoads: skillLoads.rows.map(mapSkillLoad),
    skillLifecycleEvents: skillLifecycleEvents.rows.map(mapSkillLifecycleEvent)
  };
}

export async function discoverCapabilitiesForRun(runId, input) {
  let requestId;
  await withTransaction(async (client) => {
    const runResult = await client.query(
      `SELECT run.*, version.research_mode
       FROM agent_runs run
       JOIN research_brief_versions version
         ON version.brief_id = run.research_brief_id
        AND version.version = run.research_brief_version
       WHERE run.id = $1 FOR UPDATE OF run`,
      [runId]
    );
    if (!runResult.rowCount) throw new Error("Agent Run not found");
    const run = runResult.rows[0];
    const requestHash = stableHash(input);
    const requestFingerprint = capabilityRequestFingerprint(input);
    const existing = await client.query(
      "SELECT * FROM agent_capability_requests WHERE run_id = $1 AND idempotency_key = $2",
      [runId, input.idempotencyKey]
    );
  if (existing.rowCount) {
      if (existing.rows[0].request_hash !== requestHash) {
        throw new Error("Capability Request idempotency key was already used with different input");
      }
      requestId = existing.rows[0].id;
      return;
    }
    const priorRoundResult = await client.query(
      `SELECT COUNT(*)::integer AS count
       FROM agent_capability_requests
       WHERE run_id = $1 AND step_id = $2 AND request_fingerprint = $3`,
      [runId, input.stepId, requestFingerprint]
    );
    const priorRoundCount = Number(priorRoundResult.rows[0]?.count || 0);
    if (priorRoundCount >= 3) {
      const error = new Error("Capability Discovery loop budget is exhausted for this request fingerprint");
      error.code = "CAPABILITY_DISCOVERY_LOOP_DETECTED";
      throw error;
    }
    const discoveryRound = priorRoundCount + 1;
    if (["completed", "failed", "cancelled", "unsafe-invalid"].includes(run.status)) {
      throw new Error("Terminal Agent Run cannot request new capabilities");
    }
    if (Number(run.state_version) !== input.expectedRunStateVersion) {
      const error = new Error("Agent Run state changed before Capability Discovery");
      error.code = "AGENT_RUN_CONFLICT";
      throw error;
    }
    const stepResult = await client.query(
      "SELECT * FROM agent_steps WHERE id = $1 AND run_id = $2",
      [input.stepId, runId]
    );
    if (!stepResult.rowCount) throw new Error("Capability Request Step is not part of this Run");
    if (stepResult.rows[0].worker_role !== input.roleId) {
      throw new Error("Capability Request role must match the bound Step worker role");
    }
    if (["completed", "failed", "cancelled", "unsafe-invalid"].includes(stepResult.rows[0].status)) {
      throw new Error("Capability Request requires an active Step");
    }
    const candidateResult = await client.query(
      `SELECT tool.*, server.trust_tier AS server_trust_tier,
        server.permission_domain, server.health AS server_health,
        server.status AS server_status, deployment.action AS deployment_action
       FROM capability_tools tool
       JOIN capability_servers server ON server.id = tool.server_id
       LEFT JOIN LATERAL (
         SELECT action FROM capability_deployment_decisions decision
         WHERE decision.resource_type = 'tool' AND decision.resource_id = tool.id
           AND decision.resource_version = tool.version
         ORDER BY decision.sequence DESC LIMIT 1
       ) deployment ON TRUE
       ORDER BY server.id, tool.id LIMIT 200`
    );
    const allowedToolIds = new Set(stepResult.rows[0].allowed_tools || []);
    const candidates = candidateResult.rows.map((row) => ({
      toolId: row.id,
      serverId: row.server_id,
      name: row.name,
      capabilitySummary: row.capability_summary,
      inputSchema: row.input_schema,
      outputSchema: row.output_schema,
      sideEffectLevel: row.side_effect_level,
      requiredScopes: row.required_scopes,
      privacyClasses: row.privacy_classes,
      latencyClass: row.latency_class,
      compatibility: row.compatibility,
      trustTier: row.trust_tier,
      version: row.version,
      status: row.status,
      permissionDomain: row.permission_domain,
      serverTrustTier: row.server_trust_tier,
      serverHealth: row.server_health,
      serverStatus: row.server_status,
      deploymentEligible: row.activation_policy === "baseline-internal" || row.deployment_action === "activate"
    })).filter((candidate) => allowedToolIds.has(candidate.toolId));
    const routed = routeCapabilityRequest({
      request: input,
      candidates,
      rolePolicy: getRolePermissionPolicy(input.roleId),
      researchMode: run.research_mode
    });
    const limitedRoute = priorRoundCount >= 2
      ? {
          ...routed,
          status: "rejected",
          selected: [],
          reasonCodes: ["CAPABILITY_DISCOVERY_LOOP_DETECTED"],
          decisions: routed.decisions.map((decision) => ({
            ...decision,
            rank: null,
            reasonCodes: ["CAPABILITY_DISCOVERY_LOOP_DETECTED"]
          }))
        }
      : routed;
    requestId = makeId("CPR");
    await client.query(
      `INSERT INTO agent_capability_requests (
        id, run_id, step_id, project_id, program_id, agent_id, role_id,
        information_cutoff, run_state_version, server_domain, capability, operation, target,
        required_inputs, expected_output, required_scopes, side_effect_level,
        privacy_scope, latency_class, reason, max_candidates, schema_token_budget,
        status, selected_candidate_ids, estimated_context_tokens, reason_codes,
        idempotency_key, request_hash, request_fingerprint, discovery_round
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13,
        $14::jsonb, $15, $16::jsonb, $17, $18, $19, $20, $21, $22,
        $23, $24::jsonb, $25, $26::jsonb, $27, $28, $29, $30)`,
      [
        requestId, runId, input.stepId, run.project_id, run.program_id, input.agentId,
        input.roleId, run.information_cutoff, input.expectedRunStateVersion,
        input.serverDomain, input.capability, input.operation, input.target,
        JSON.stringify(input.requiredInputs), input.expectedOutput,
        JSON.stringify(input.requiredScopes), input.sideEffectLevel, input.privacyScope,
        input.latencyClass, input.reason, input.maxCandidates, input.schemaTokenBudget, limitedRoute.status,
        JSON.stringify(limitedRoute.selected.map((candidate) => candidate.toolId)),
        limitedRoute.estimatedContextTokens, JSON.stringify(limitedRoute.reasonCodes),
        input.idempotencyKey, requestHash, requestFingerprint, discoveryRound
      ]
    );
    await client.query(
      `INSERT INTO agent_capability_discovery_events (
        id, request_id, run_id, step_id, event_type, actor_type, payload
      ) VALUES ($1, $2, $3, $4, 'requested', 'agent', $5::jsonb)`,
      [makeId("CPE"), requestId, runId, input.stepId, JSON.stringify({ capability: input.capability, operation: input.operation, serverDomain: input.serverDomain })]
    );
    for (const decision of limitedRoute.decisions) {
      const selected = decision.rank != null;
      const summary = {
        toolId: decision.toolId,
        serverId: decision.serverId,
        name: decision.name,
        capabilitySummary: decision.capabilitySummary,
        sideEffectLevel: decision.sideEffectLevel,
        requiredScopes: decision.requiredScopes,
        trustTier: decision.trustTier,
        version: decision.version,
        schemaLoaded: false
      };
      await client.query(
        `INSERT INTO agent_capability_decisions (
          id, request_id, run_id, server_id, tool_id, decision, rank, score,
          reason_codes, level_one_summary, schema_loaded
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10::jsonb, FALSE)`,
        [makeId("CPD"), requestId, runId, decision.serverId, decision.toolId,
          selected ? "policy-eligible" : "rejected", decision.rank, decision.score,
          JSON.stringify(decision.reasonCodes), JSON.stringify(summary)]
      );
      await client.query(
        `INSERT INTO agent_capability_discovery_events (
          id, request_id, run_id, step_id, event_type, actor_type, payload
        ) VALUES ($1, $2, $3, $4, 'candidate-evaluated', 'harness', $5::jsonb)`,
        [makeId("CPE"), requestId, runId, input.stepId, JSON.stringify({ toolId: decision.toolId, decision: selected ? "policy-eligible" : "rejected", rank: decision.rank, score: decision.score, reasonCodes: decision.reasonCodes })]
      );
    }
    await client.query(
      `INSERT INTO agent_capability_discovery_events (
        id, request_id, run_id, step_id, event_type, actor_type, payload
      ) VALUES ($1, $2, $3, $4, 'request-resolved', 'harness', $5::jsonb)`,
          [makeId("CPE"), requestId, runId, input.stepId, JSON.stringify({ status: limitedRoute.status, selectedCandidateIds: limitedRoute.selected.map((candidate) => candidate.toolId), estimatedContextTokens: limitedRoute.estimatedContextTokens, schemaLoaded: false, discoveryRound, fallbackAvailable: limitedRoute.status === "rejected" && discoveryRound < 3, loopDetected: limitedRoute.reasonCodes.includes("CAPABILITY_DISCOVERY_LOOP_DETECTED") })]
    );
    await client.query(
      `INSERT INTO agent_session_events (id, run_id, step_id, event_type, actor_type, payload)
       VALUES ($1, $2, $3, 'capability-discovery-resolved', 'harness', $4::jsonb)`,
      [makeId("ASE"), runId, input.stepId, JSON.stringify({ requestId, status: limitedRoute.status, selectedCandidateIds: limitedRoute.selected.map((candidate) => candidate.toolId), schemaLoaded: false, discoveryRound, loopDetected: limitedRoute.reasonCodes.includes("CAPABILITY_DISCOVERY_LOOP_DETECTED") })]
    );
  });
  const discovery = await getCapabilityDiscoveryForRun(runId);
  return {
    request: discovery.requests.find((request) => request.id === requestId),
    decisions: discovery.decisions.filter((decision) => decision.requestId === requestId),
    events: discovery.events.filter((event) => event.requestId === requestId)
  };
}

export async function verifyCapabilityBindingForInvocation({
  tokenRecord,
  capabilityRequestId,
  capabilityAuthorizationId,
  capabilityLoadId,
  runId,
  projectId,
  stepId,
  agentId,
  roleId,
  toolId,
  scopes,
  sideEffectLevel
}) {
  const result = await query(
    `SELECT request.*, auth.status AS authorization_status,
      auth.request_run_state_version, auth.role_policy_version, auth.task_envelope_hash,
      load.status AS load_status, load.registry_tool_version, load.input_schema_hash,
      load.output_schema_hash, load.created_at AS load_created_at,
      EXISTS (
        SELECT 1 FROM agent_capability_lifecycle_events event
        WHERE event.load_id = load.id AND event.event_type = 'released'
      ) AS load_released,
      run.state_version, run.status AS run_status,
      step.status AS step_status, step.worker_role, step.allowed_tools,
      step.side_effect_level AS step_side_effect_level, step.proposed_state AS step_proposed_state
     FROM agent_capability_requests request
     JOIN agent_capability_authorizations auth
       ON auth.request_id = request.id AND auth.tool_id = $3 AND auth.id = $4
     JOIN agent_capability_schema_loads load
       ON load.authorization_id = auth.id AND load.id = $5
     JOIN agent_runs run ON run.id = request.run_id
     JOIN agent_steps step ON step.id = request.step_id AND step.run_id = request.run_id
     WHERE request.id = $1 AND request.run_id = $2`,
    [capabilityRequestId, runId, toolId, capabilityAuthorizationId, capabilityLoadId]
  );
  const row = result.rows[0];
  const fail = (message, code) => {
    const error = new Error(message);
    error.code = code;
    throw error;
  };
  if (!row) fail("Capability invocation binding was not found", "CAPABILITY_BINDING_NOT_FOUND");
  if (row.project_id !== projectId || row.step_id !== stepId || row.agent_id !== agentId || row.role_id !== roleId) {
    fail("Capability invocation binding does not match the current Run, Project, Step or Agent", "CAPABILITY_BINDING_MISMATCH");
  }
  if (row.authorization_status !== "authorized") fail("Capability Authorization is not active", "CAPABILITY_AUTHORIZATION_REJECTED");
  if (row.load_status !== "loaded" || row.load_released) fail("Capability Schema Load was released or is unavailable", "CAPABILITY_LOAD_RELEASED");
  if (Number(row.state_version) !== Number(row.request_run_state_version)) fail("Run state changed after Capability Authorization", "CAPABILITY_RUN_STATE_VERSION_MISMATCH");
  const parallelHarnessStep = (row.step_proposed_state?.agenticPlanId && row.step_proposed_state?.agenticBranchId)
    || (row.step_proposed_state?.teamPlanId && row.step_proposed_state?.teamTaskId);
  if ((!parallelHarnessStep && row.run_status !== "waiting-for-tool") || row.step_status !== "waiting-for-tool") fail("Capability invocation requires the active Tool Step", "CAPABILITY_STEP_NOT_ACTIVE");
  if (row.worker_role !== roleId || !(row.allowed_tools || []).includes(toolId) || row.step_side_effect_level !== "draft-only") {
    fail("Capability invocation does not match the Task Envelope", "CAPABILITY_TASK_BINDING_MISMATCH");
  }
  if (Number(row.request_run_state_version) !== Number(tokenRecord.runStateVersion || row.request_run_state_version)) {
    fail("Capability Token Run state version is stale", "CAPABILITY_RUN_STATE_VERSION_MISMATCH");
  }
  if (!tokenRecord.issuedAt || new Date(tokenRecord.issuedAt) < new Date(row.load_created_at)) {
    fail("Capability Token was not issued after the active Schema Load", "CAPABILITY_TOKEN_NOT_FRESH");
  }
  if (tokenRecord.tokenId == null || tokenRecord.toolId !== toolId || tokenRecord.runId !== runId || tokenRecord.projectId !== projectId) {
    fail("Capability Token does not match the active Capability binding", "CAPABILITY_TOKEN_BINDING_MISMATCH");
  }
  if (tokenRecord.sideEffectLevel !== sideEffectLevel || (scopes || []).some((scope) => !tokenRecord.scopes.includes(scope))) {
    fail("Capability Token scopes or side-effect level do not match the active binding", "CAPABILITY_TOKEN_SCOPE_MISMATCH");
  }
  return {
    requestId: capabilityRequestId,
    authorizationId: capabilityAuthorizationId,
    loadId: capabilityLoadId,
    toolId,
    registryToolVersion: row.registry_tool_version,
    inputSchemaHash: row.input_schema_hash,
    outputSchemaHash: row.output_schema_hash
  };
}

export async function authorizeAndLoadCapabilitiesForRun({
  runId,
  requestId,
  expectedRunStateVersion,
  toolIds
}) {
  let loadedDefinitions = [];
  await withTransaction(async (client) => {
    const runResult = await client.query("SELECT * FROM agent_runs WHERE id = $1 FOR UPDATE", [runId]);
    if (!runResult.rowCount) throw new Error("Agent Run not found");
    const run = runResult.rows[0];
    if (Number(run.state_version) !== Number(expectedRunStateVersion)) {
      throw new Error("Agent Run state changed before Capability Authorization");
    }
    const requestResult = await client.query(
      `SELECT request.*, step.worker_role, step.allowed_tools, step.allowed_sources,
        step.side_effect_level AS step_side_effect_level, step.output_schema,
        step.budget AS step_budget, step.information_cutoff AS step_information_cutoff,
        step.status AS step_status
       FROM agent_capability_requests request
       JOIN agent_steps step ON step.id = request.step_id AND step.run_id = request.run_id
       WHERE request.id = $1 AND request.run_id = $2`,
      [requestId, runId]
    );
    if (!requestResult.rowCount) throw new Error("Capability Request not found");
    const requestRow = requestResult.rows[0];
    if (requestRow.status !== "policy-eligible") throw new Error("Capability Request has no policy-eligible candidates");
    if (Number(requestRow.run_state_version) !== Number(expectedRunStateVersion)) {
      throw new Error("Capability Request Run state version is stale");
    }
    if (["completed", "failed", "cancelled", "unsafe-invalid"].includes(requestRow.step_status)) {
      throw new Error("Capability Authorization requires an active Step");
    }
    const requestedToolIds = [...new Set(toolIds || [])];
    if (!requestedToolIds.length || requestedToolIds.length > 3) {
      throw new Error("Capability Authorization requires between one and three Tool candidates");
    }
    const decisionsResult = await client.query(
      "SELECT * FROM agent_capability_decisions WHERE request_id = $1 AND tool_id = ANY($2::text[]) ORDER BY rank NULLS LAST, sequence",
      [requestId, requestedToolIds]
    );
    if (decisionsResult.rowCount !== requestedToolIds.length) {
      throw new Error("Capability Authorization requires an exact Discovery Decision for every Tool");
    }
    const toolsResult = await client.query(
      `SELECT tool.*, server.trust_tier AS server_trust_tier,
        server.permission_domain, server.health AS server_health,
        server.status AS server_status, deployment.action AS deployment_action
       FROM capability_tools tool
       JOIN capability_servers server ON server.id = tool.server_id
       LEFT JOIN LATERAL (
         SELECT action FROM capability_deployment_decisions decision
         WHERE decision.resource_type = 'tool' AND decision.resource_id = tool.id
           AND decision.resource_version = tool.version
         ORDER BY decision.sequence DESC LIMIT 1
       ) deployment ON TRUE
       WHERE tool.id = ANY($1::text[]) ORDER BY tool.id`,
      [requestedToolIds]
    );
    if (toolsResult.rowCount !== requestedToolIds.length) throw new Error("Capability Tool is no longer present in Registry");
    const request = mapCapabilityRequest(requestRow);
    const decisions = decisionsResult.rows.map(mapCapabilityDecision);
    const candidates = toolsResult.rows.map((row) => ({
      toolId: row.id,
      serverId: row.server_id,
      name: row.name,
      capabilitySummary: row.capability_summary,
      inputSchema: row.input_schema,
      outputSchema: row.output_schema,
      sideEffectLevel: row.side_effect_level,
      requiredScopes: row.required_scopes,
      privacyClasses: row.privacy_classes,
      latencyClass: row.latency_class,
      compatibility: row.compatibility,
      trustTier: row.trust_tier,
      version: row.version,
      status: row.status,
      permissionDomain: row.permission_domain,
      serverTrustTier: row.server_trust_tier,
      serverHealth: row.server_health,
      serverStatus: row.server_status,
      deploymentEligible: row.activation_policy === "baseline-internal" || row.deployment_action === "activate",
      idempotencyStrategy: row.idempotency_strategy,
      retryPolicy: row.retry_policy,
      costClass: row.cost_class
    }));
    const step = {
      id: requestRow.step_id,
      workerRole: requestRow.worker_role,
      allowedTools: requestRow.allowed_tools,
      allowedSources: requestRow.allowed_sources,
      sideEffectLevel: requestRow.step_side_effect_level,
      outputSchema: requestRow.output_schema,
      budget: requestRow.step_budget,
      informationCutoff: iso(requestRow.step_information_cutoff)
    };
    const taskEnvelopeHash = `sha256:${stableHash(step)}`;
    const rolePolicy = getRolePermissionPolicy(request.roleId);
    const evaluated = authorizeCapabilitySelection({ request, decisions, candidates, rolePolicy, step, requestedToolIds });
    const existing = await client.query(
      `SELECT auth.tool_id, auth.id AS authorization_id,
        load.id AS load_id, load.status AS load_status,
        EXISTS (
          SELECT 1 FROM agent_capability_lifecycle_events event
          WHERE event.load_id = load.id AND event.event_type = 'released'
        ) AS released
       FROM agent_capability_authorizations auth
       LEFT JOIN agent_capability_schema_loads load ON load.authorization_id = auth.id
       WHERE auth.request_id = $1 AND auth.tool_id = ANY($2::text[])`,
      [requestId, requestedToolIds]
    );
    if (existing.rowCount) {
      if (existing.rowCount !== requestedToolIds.length) throw new Error("Capability Authorization ledger is incomplete");
      const activeLoadedIds = new Set(existing.rows.filter((row) => row.load_status === "loaded" && !row.released).map((row) => row.tool_id));
      loadedDefinitions = candidates.filter((candidate) => activeLoadedIds.has(candidate.toolId));
      return;
    }
    for (const result of evaluated) {
      const decision = decisions.find((entry) => entry.toolId === result.toolId);
      const candidate = candidates.find((entry) => entry.toolId === result.toolId);
      const authorizationId = makeId("CPA");
      await client.query(
        `INSERT INTO agent_capability_authorizations (
          id, request_id, decision_id, run_id, step_id, tool_id, status,
          request_run_state_version, role_policy_version, task_envelope_hash,
          reason_codes
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb)`,
        [authorizationId, requestId, decision.id, runId, request.stepId, result.toolId,
          result.authorized ? "authorized" : "rejected", request.runStateVersion,
          rolePolicy.version, taskEnvelopeHash, JSON.stringify(result.authorizationReasonCodes)]
      );
      await client.query(
        `INSERT INTO agent_capability_lifecycle_events (
          id, request_id, authorization_id, load_id, run_id, step_id, tool_id,
          event_type, actor_type, payload
        ) VALUES ($1, $2, $3, NULL, $4, $5, $6, $7, 'harness', $8::jsonb)`,
        [makeId("CPL"), requestId, authorizationId, runId, request.stepId, result.toolId,
          result.authorized ? "authorized" : "authorization-rejected",
          JSON.stringify({ reasonCodes: result.authorizationReasonCodes, rolePolicyVersion: rolePolicy.version, taskEnvelopeHash })]
      );
      const loadId = makeId("CSL");
      await client.query(
        `INSERT INTO agent_capability_schema_loads (
          id, authorization_id, request_id, run_id, step_id, tool_id,
          load_level, status, registry_tool_version, input_schema_hash,
          output_schema_hash, schema_token_count, schema_token_budget, reason_codes
        ) VALUES ($1, $2, $3, $4, $5, $6, 2, $7, $8, $9, $10, $11, $12, $13::jsonb)`,
        [loadId, authorizationId, requestId, runId, request.stepId, result.toolId,
          result.loaded ? "loaded" : "rejected", candidate.version,
          result.loaded ? result.inputSchemaHash : null, result.loaded ? result.outputSchemaHash : null,
          result.schemaTokens, request.schemaTokenBudget, JSON.stringify(result.loadReasonCodes)]
      );
      await client.query(
        `INSERT INTO agent_capability_lifecycle_events (
          id, request_id, authorization_id, load_id, run_id, step_id, tool_id,
          event_type, actor_type, payload
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'harness', $9::jsonb)`,
        [makeId("CPL"), requestId, authorizationId, loadId, runId, request.stepId,
          result.toolId, result.loaded ? "schema-loaded" : "schema-load-rejected",
          JSON.stringify({ loadLevel: 2, schemaTokenCount: result.schemaTokens, schemaTokenBudget: request.schemaTokenBudget, inputSchemaHash: result.loaded ? result.inputSchemaHash : null, outputSchemaHash: result.loaded ? result.outputSchemaHash : null, reasonCodes: result.loadReasonCodes })]
      );
      if (result.loaded) loadedDefinitions.push(result.loadedDefinition);
    }
    await client.query(
      `INSERT INTO agent_session_events (id, run_id, step_id, event_type, actor_type, payload)
       VALUES ($1, $2, $3, 'capability-schemas-loaded', 'harness', $4::jsonb)`,
      [makeId("ASE"), runId, request.stepId, JSON.stringify({ requestId, loadedCapabilityIds: loadedDefinitions.map((definition) => definition.toolId), authorizationOnly: false, invocationStarted: false })]
    );
  });
  const discovery = await getCapabilityDiscoveryForRun(runId);
  return {
    request: discovery.requests.find((request) => request.id === requestId),
    authorizations: discovery.authorizations.filter((authorization) => authorization.requestId === requestId),
    loads: discovery.loads.filter((load) => load.requestId === requestId),
    lifecycleEvents: discovery.lifecycleEvents.filter((event) => event.requestId === requestId),
    loadedDefinitions
  };
}

export async function releaseLoadedCapabilitiesForRun({ runId, requestId, loadIds, reason }) {
  await withTransaction(async (client) => {
    const uniqueLoadIds = [...new Set(loadIds || [])];
    if (!uniqueLoadIds.length) return;
    const loads = await client.query(
      `SELECT load.* FROM agent_capability_schema_loads load
       WHERE load.id = ANY($1::text[]) AND load.run_id = $2 AND load.request_id = $3
       FOR UPDATE`,
      [uniqueLoadIds, runId, requestId]
    );
    if (loads.rowCount !== uniqueLoadIds.length) throw new Error("Capability release binding is incomplete");
    let releasedAny = false;
    for (const load of loads.rows) {
      if (load.status !== "loaded") throw new Error("Only a loaded Capability Schema can be released");
      const existing = await client.query(
        "SELECT id FROM agent_capability_lifecycle_events WHERE load_id = $1 AND event_type = 'released'",
        [load.id]
      );
      if (existing.rowCount) continue;
      await client.query(
        `INSERT INTO agent_capability_lifecycle_events (
          id, request_id, authorization_id, load_id, run_id, step_id, tool_id,
          event_type, actor_type, payload
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'released', 'harness', $8::jsonb)`,
        [makeId("CPL"), requestId, load.authorization_id, load.id, runId,
          load.step_id, load.tool_id, JSON.stringify({ reason, schemaRemovedFromActiveContext: true, invocationAuthorityRevoked: false })]
      );
      releasedAny = true;
    }
    if (releasedAny) {
      await client.query(
        `INSERT INTO agent_session_events (id, run_id, step_id, event_type, actor_type, payload)
         VALUES ($1, $2, $3, 'capability-schemas-released', 'harness', $4::jsonb)`,
        [makeId("ASE"), runId, loads.rows[0].step_id, JSON.stringify({ requestId, loadIds: uniqueLoadIds, reason })]
      );
    }
  });
  return getCapabilityDiscoveryForRun(runId);
}

function skillCandidateFromRow(row) {
  return {
    skillId: row.id,
    serverId: row.server_id,
    name: row.name,
    capabilitySummary: row.capability_summary,
    instructions: row.instructions,
    requiredTools: row.required_tools,
    requiredScopes: row.required_scopes,
    privacyClasses: row.privacy_classes,
    compatibility: row.compatibility,
    sideEffectLevel: row.side_effect_level,
    trustTier: row.trust_tier,
    version: row.version,
    status: row.status,
    evaluationVersion: row.evaluation_version,
    instructionHash: row.instruction_hash,
    instructionTokenCount: Number(row.instruction_token_count),
    permissionDomain: row.permission_domain,
    serverTrustTier: row.server_trust_tier,
    serverHealth: row.server_health,
    serverStatus: row.server_status,
    latencyClass: row.latency_class,
    activationPolicy: row.activation_policy,
    deploymentAction: row.deployment_action || null,
    deploymentEligible: row.activation_policy === "baseline-internal" || row.deployment_action === "activate"
  };
}

async function listSkillCandidates(client, skillIds = null) {
  const params = [];
  const filter = skillIds?.length ? "WHERE skill.id = ANY($1::text[])" : "";
  if (skillIds?.length) params.push(skillIds);
  const result = await client.query(
    `SELECT skill.*, server.trust_tier AS server_trust_tier,
      server.permission_domain, server.health AS server_health,
      server.status AS server_status, server.id AS server_id,
      deployment.action AS deployment_action
     FROM capability_skills skill
     JOIN capability_servers server ON server.id = skill.server_id
     LEFT JOIN LATERAL (
       SELECT action FROM capability_deployment_decisions decision
       WHERE decision.resource_type = 'skill' AND decision.resource_id = skill.id
         AND decision.resource_version = skill.version
       ORDER BY decision.sequence DESC LIMIT 1
     ) deployment ON TRUE
     ${filter}
     ORDER BY skill.id`,
    params
  );
  return result.rows.map(skillCandidateFromRow);
}

export async function discoverSkillsForRun(runId, input) {
  let requestId;
  await withTransaction(async (client) => {
    const runResult = await client.query(
      `SELECT run.*, version.research_mode
       FROM agent_runs run
       JOIN research_brief_versions version
         ON version.brief_id = run.research_brief_id
        AND version.version = run.research_brief_version
       WHERE run.id = $1 FOR UPDATE OF run`,
      [runId]
    );
    if (!runResult.rowCount) throw new Error("Agent Run not found");
    const run = runResult.rows[0];
    const requestHash = stableHash(input);
    const requestFingerprint = capabilityRequestFingerprint(input);
    const existing = await client.query(
      "SELECT * FROM agent_capability_skill_requests WHERE run_id = $1 AND idempotency_key = $2",
      [runId, input.idempotencyKey]
    );
    if (existing.rowCount) {
      if (existing.rows[0].request_hash !== requestHash) throw new Error("Skill Request idempotency key was already used with different input");
      requestId = existing.rows[0].id;
      return;
    }
    const priorRoundResult = await client.query(
      `SELECT COUNT(*)::integer AS count FROM agent_capability_skill_requests
       WHERE run_id = $1 AND step_id = $2 AND request_fingerprint = $3`,
      [runId, input.stepId, requestFingerprint]
    );
    const priorRoundCount = Number(priorRoundResult.rows[0]?.count || 0);
    if (priorRoundCount >= 3) {
      const error = new Error("Skill Discovery loop budget is exhausted for this request fingerprint");
      error.code = "SKILL_DISCOVERY_LOOP_DETECTED";
      throw error;
    }
    const stepResult = await client.query("SELECT * FROM agent_steps WHERE id = $1 AND run_id = $2", [input.stepId, runId]);
    if (!stepResult.rowCount) throw new Error("Skill Request Step is not part of this Run");
    if (stepResult.rows[0].worker_role !== input.roleId) throw new Error("Skill Request role must match the bound Step worker role");
    if (["completed", "failed", "cancelled", "unsafe-invalid"].includes(stepResult.rows[0].status)) throw new Error("Skill Request requires an active Step");
    if (Number(run.state_version) !== Number(input.expectedRunStateVersion)) {
      const error = new Error("Agent Run state changed before Skill Discovery");
      error.code = "AGENT_RUN_CONFLICT";
      throw error;
    }
    const allowedSkillIds = new Set(stepResult.rows[0].allowed_skills || []);
    const candidates = (await listSkillCandidates(client)).filter((candidate) => allowedSkillIds.has(candidate.skillId));
    const routed = routeSkillRequest({ request: input, candidates, rolePolicy: getRolePermissionPolicy(input.roleId), researchMode: run.research_mode });
    const limitedRoute = priorRoundCount >= 2
      ? { ...routed, status: "rejected", selected: [], reasonCodes: ["SKILL_DISCOVERY_LOOP_DETECTED"], decisions: routed.decisions.map((decision) => ({ ...decision, rank: null, reasonCodes: ["SKILL_DISCOVERY_LOOP_DETECTED"] })) }
      : routed;
    requestId = makeId("CSR");
    await client.query(
      `INSERT INTO agent_capability_skill_requests (
        id, run_id, step_id, project_id, program_id, agent_id, role_id,
        information_cutoff, run_state_version, server_domain, capability, operation, target,
        required_inputs, expected_output, required_scopes, side_effect_level,
        privacy_scope, latency_class, reason, max_candidates, instruction_token_budget,
        status, selected_skill_ids, estimated_context_tokens, reason_codes,
        idempotency_key, request_hash, request_fingerprint, discovery_round
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13,
        $14::jsonb, $15, $16::jsonb, $17, $18, $19, $20, $21, $22, $23,
        $24::jsonb, $25, $26::jsonb, $27, $28, $29, $30)`,
      [requestId, runId, input.stepId, run.project_id, run.program_id, input.agentId, input.roleId,
        run.information_cutoff, input.expectedRunStateVersion, input.serverDomain, input.capability,
        input.operation, input.target, JSON.stringify(input.requiredInputs), input.expectedOutput,
        JSON.stringify(input.requiredScopes), input.sideEffectLevel, input.privacyScope, input.latencyClass,
        input.reason, input.maxCandidates, input.instructionTokenBudget, limitedRoute.status,
        JSON.stringify(limitedRoute.selected.map((skill) => skill.skillId)), limitedRoute.estimatedContextTokens,
        JSON.stringify(limitedRoute.reasonCodes), input.idempotencyKey, requestHash, requestFingerprint, priorRoundCount + 1]
    );
    for (const decision of limitedRoute.decisions) {
      const selected = decision.rank != null;
      await client.query(
        `INSERT INTO agent_capability_skill_decisions (
          id, request_id, run_id, server_id, skill_id, decision, rank, score,
          reason_codes, level_one_summary, instructions_loaded
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10::jsonb, FALSE)`,
        [makeId("CSD"), requestId, runId, decision.serverId, decision.skillId,
          selected ? "policy-eligible" : "rejected", decision.rank, decision.score,
          JSON.stringify(decision.reasonCodes), JSON.stringify({
            skillId: decision.skillId,
            serverId: decision.serverId,
            name: decision.name,
            capabilitySummary: decision.capabilitySummary,
            requiredTools: decision.requiredTools,
            requiredScopes: decision.requiredScopes,
            sideEffectLevel: decision.sideEffectLevel,
            trustTier: decision.trustTier,
            version: decision.version,
            instructionTokenCount: decision.instructionTokenCount,
            instructionsLoaded: false
          })]
      );
      await client.query(
        `INSERT INTO agent_capability_skill_lifecycle_events (
          id, request_id, run_id, step_id, skill_id, event_type, actor_type, payload
        ) VALUES ($1, $2, $3, $4, $5, 'candidate-evaluated', 'harness', $6::jsonb)`,
        [makeId("CSL"), requestId, runId, input.stepId, decision.skillId,
          JSON.stringify({ decision: selected ? "policy-eligible" : "rejected", rank: decision.rank, score: decision.score, reasonCodes: decision.reasonCodes })]
      );
    }
    const auditSkillId = limitedRoute.selected[0]?.skillId || limitedRoute.decisions[0]?.skillId;
    if (auditSkillId) {
      await client.query(
        `INSERT INTO agent_capability_skill_lifecycle_events (
          id, request_id, run_id, step_id, skill_id, event_type, actor_type, payload
        ) VALUES ($1, $2, $3, $4, $5, 'request-resolved', 'harness', $6::jsonb)`,
        [makeId("CSL"), requestId, runId, input.stepId, auditSkillId, JSON.stringify({ status: limitedRoute.status, discoveryRound: priorRoundCount + 1, fallbackAvailable: limitedRoute.status === "rejected" && priorRoundCount + 1 < 3 })]
      );
    }
    await client.query(
      `INSERT INTO agent_session_events (id, run_id, step_id, event_type, actor_type, payload)
       VALUES ($1, $2, $3, 'capability-skill-discovery-resolved', 'harness', $4::jsonb)`,
      [makeId("ASE"), runId, input.stepId, JSON.stringify({ requestId, status: limitedRoute.status, selectedSkillIds: limitedRoute.selected.map((skill) => skill.skillId), discoveryRound: priorRoundCount + 1, fallbackAvailable: limitedRoute.status === "rejected" && priorRoundCount + 1 < 3 })]
    );
  });
  const discovery = await getCapabilityDiscoveryForRun(runId);
  return {
    request: discovery.skillRequests.find((request) => request.id === requestId),
    decisions: discovery.skillDecisions.filter((decision) => decision.requestId === requestId),
    events: discovery.skillLifecycleEvents.filter((event) => event.requestId === requestId)
  };
}

export async function authorizeAndLoadSkillsForRun({ runId, requestId, expectedRunStateVersion, skillIds }) {
  let loadedDefinitions = [];
  await withTransaction(async (client) => {
    const runResult = await client.query("SELECT * FROM agent_runs WHERE id = $1 FOR UPDATE", [runId]);
    if (!runResult.rowCount) throw new Error("Agent Run not found");
    const run = runResult.rows[0];
    if (Number(run.state_version) !== Number(expectedRunStateVersion)) throw new Error("Agent Run state changed before Skill Authorization");
    const requestResult = await client.query(
      `SELECT request.*, step.worker_role, step.allowed_tools, step.allowed_skills,
        step.allowed_sources, step.side_effect_level AS step_side_effect_level,
        step.output_schema, step.budget AS step_budget, step.information_cutoff AS step_information_cutoff,
        step.status AS step_status
       FROM agent_capability_skill_requests request
       JOIN agent_steps step ON step.id = request.step_id AND step.run_id = request.run_id
       WHERE request.id = $1 AND request.run_id = $2`,
      [requestId, runId]
    );
    if (!requestResult.rowCount) throw new Error("Skill Request not found");
    const requestRow = requestResult.rows[0];
    if (requestRow.status !== "policy-eligible") throw new Error("Skill Request has no policy-eligible candidates");
    if (Number(requestRow.run_state_version) !== Number(expectedRunStateVersion)) throw new Error("Skill Request Run state version is stale");
    if (["completed", "failed", "cancelled", "unsafe-invalid"].includes(requestRow.step_status)) throw new Error("Skill Authorization requires an active Step");
    const requestedSkillIds = [...new Set(skillIds || [])];
    if (!requestedSkillIds.length || requestedSkillIds.length > 3) throw new Error("Skill Authorization requires between one and three candidates");
    const decisionsResult = await client.query("SELECT * FROM agent_capability_skill_decisions WHERE request_id = $1 AND skill_id = ANY($2::text[]) ORDER BY rank NULLS LAST, sequence", [requestId, requestedSkillIds]);
    if (decisionsResult.rowCount !== requestedSkillIds.length) throw new Error("Skill Authorization requires an exact Discovery Decision for every Skill");
    const candidates = await listSkillCandidates(client, requestedSkillIds);
    if (candidates.length !== requestedSkillIds.length) throw new Error("Skill is no longer present in Registry");
    const request = mapSkillRequest(requestRow);
    const decisions = decisionsResult.rows.map(mapSkillDecision);
    const step = {
      id: requestRow.step_id,
      workerRole: requestRow.worker_role,
      allowedTools: requestRow.allowed_tools,
      allowedSkills: requestRow.allowed_skills,
      allowedSources: requestRow.allowed_sources,
      sideEffectLevel: requestRow.step_side_effect_level,
      outputSchema: requestRow.output_schema,
      budget: requestRow.step_budget,
      informationCutoff: iso(requestRow.step_information_cutoff)
    };
    const taskEnvelopeHash = `sha256:${stableHash(step)}`;
    const rolePolicy = getRolePermissionPolicy(request.roleId);
    const evaluated = authorizeSkillSelection({ request, decisions, candidates, rolePolicy, step, requestedSkillIds });
    const existing = await client.query(
      `SELECT auth.skill_id, auth.id AS authorization_id, load.id AS load_id,
        load.status AS load_status,
        EXISTS (SELECT 1 FROM agent_capability_skill_lifecycle_events event WHERE event.load_id = load.id AND event.event_type = 'released') AS released
       FROM agent_capability_skill_authorizations auth
       LEFT JOIN agent_capability_skill_loads load ON load.authorization_id = auth.id
       WHERE auth.request_id = $1 AND auth.skill_id = ANY($2::text[])`,
      [requestId, requestedSkillIds]
    );
    if (existing.rowCount) {
      if (existing.rowCount !== requestedSkillIds.length) throw new Error("Skill Authorization ledger is incomplete");
      const activeLoadedIds = new Set(existing.rows.filter((row) => row.load_status === "loaded" && !row.released).map((row) => row.skill_id));
      loadedDefinitions = candidates.filter((candidate) => activeLoadedIds.has(candidate.skillId));
      return;
    }
    for (const result of evaluated) {
      const decision = decisions.find((entry) => entry.skillId === result.skillId);
      const candidate = candidates.find((entry) => entry.skillId === result.skillId);
      const authorizationId = makeId("CSA");
      await client.query(
        `INSERT INTO agent_capability_skill_authorizations (
          id, request_id, decision_id, run_id, step_id, skill_id, status,
          request_run_state_version, role_policy_version, task_envelope_hash, reason_codes
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb)`,
        [authorizationId, requestId, decision.id, runId, request.stepId, result.skillId,
          result.authorized ? "authorized" : "rejected", request.runStateVersion, rolePolicy.version,
          taskEnvelopeHash, JSON.stringify(result.authorizationReasonCodes)]
      );
      const loadId = makeId("CSL");
      await client.query(
        `INSERT INTO agent_capability_skill_loads (
          id, authorization_id, request_id, run_id, step_id, skill_id, load_level, status,
          registry_skill_version, instruction_hash, instruction_token_count,
          instruction_token_budget, reason_codes
        ) VALUES ($1, $2, $3, $4, $5, $6, 2, $7, $8, $9, $10, $11, $12::jsonb)`,
        [loadId, authorizationId, requestId, runId, request.stepId, result.skillId,
          result.loaded ? "loaded" : "rejected", candidate.version,
          result.loaded ? result.instructionHash : null, result.instructionTokens,
          request.instructionTokenBudget, JSON.stringify(result.loadReasonCodes)]
      );
      await client.query(
        `INSERT INTO agent_capability_skill_lifecycle_events (
          id, request_id, authorization_id, load_id, run_id, step_id, skill_id,
          event_type, actor_type, payload
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'harness', $9::jsonb)`,
        [makeId("CSL"), requestId, authorizationId, loadId, runId, request.stepId, result.skillId,
          result.authorized ? (result.loaded ? "instructions-loaded" : "instructions-load-rejected") : "authorization-rejected",
          JSON.stringify({ loadLevel: 2, instructionHash: result.loaded ? result.instructionHash : null, instructionTokenCount: result.instructionTokens, instructionTokenBudget: request.instructionTokenBudget, reasonCodes: result.loaded ? result.loadReasonCodes : result.authorizationReasonCodes })]
      );
      if (result.loaded) loadedDefinitions.push(result.loadedDefinition);
    }
    await client.query(
      `INSERT INTO agent_session_events (id, run_id, step_id, event_type, actor_type, payload)
       VALUES ($1, $2, $3, 'capability-skills-loaded', 'harness', $4::jsonb)`,
      [makeId("ASE"), runId, request.stepId, JSON.stringify({ requestId, loadedSkillIds: loadedDefinitions.map((skill) => skill.skillId), authorizationOnly: false })]
    );
  });
  const discovery = await getCapabilityDiscoveryForRun(runId);
  return {
    request: discovery.skillRequests.find((request) => request.id === requestId),
    authorizations: discovery.skillAuthorizations.filter((authorization) => authorization.requestId === requestId),
    loads: discovery.skillLoads.filter((load) => load.requestId === requestId),
    lifecycleEvents: discovery.skillLifecycleEvents.filter((event) => event.requestId === requestId),
    loadedDefinitions
  };
}

export async function releaseLoadedSkillsForRun({ runId, requestId, loadIds, reason }) {
  await withTransaction(async (client) => {
    const uniqueLoadIds = [...new Set(loadIds || [])];
    if (!uniqueLoadIds.length) return;
    const loads = await client.query(
      `SELECT load.* FROM agent_capability_skill_loads load
       WHERE load.id = ANY($1::text[]) AND load.run_id = $2 AND load.request_id = $3 FOR UPDATE`,
      [uniqueLoadIds, runId, requestId]
    );
    if (loads.rowCount !== uniqueLoadIds.length) throw new Error("Skill release binding is incomplete");
    for (const load of loads.rows) {
      if (load.status !== "loaded") throw new Error("Only a loaded Skill can be released");
      const existing = await client.query("SELECT id FROM agent_capability_skill_lifecycle_events WHERE load_id = $1 AND event_type = 'released'", [load.id]);
      if (existing.rowCount) continue;
      await client.query(
        `INSERT INTO agent_capability_skill_lifecycle_events (
          id, request_id, authorization_id, load_id, run_id, step_id, skill_id,
          event_type, actor_type, payload
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'released', 'harness', $8::jsonb)`,
        [makeId("CSL"), requestId, load.authorization_id, load.id, runId, load.step_id, load.skill_id,
          JSON.stringify({ reason, instructionsRemovedFromActiveContext: true })]
      );
    }
    await client.query(
      `INSERT INTO agent_session_events (id, run_id, step_id, event_type, actor_type, payload)
       VALUES ($1, $2, $3, 'capability-skills-released', 'harness', $4::jsonb)`,
      [makeId("ASE"), runId, loads.rows[0].step_id, JSON.stringify({ requestId, loadIds: uniqueLoadIds, reason })]
    );
  });
  return getCapabilityDiscoveryForRun(runId);
}

export class PostgresSkillRegistry {
  async list({ includeUndeployed = false } = {}) {
    const result = await query(
      `SELECT skill.*, server.permission_domain, server.trust_tier AS server_trust_tier,
        server.health AS server_health, server.status AS server_status,
        deployment.action AS deployment_action
       FROM capability_skills skill JOIN capability_servers server ON server.id = skill.server_id
       LEFT JOIN LATERAL (
         SELECT action FROM capability_deployment_decisions decision
         WHERE decision.resource_type = 'skill' AND decision.resource_id = skill.id
           AND decision.resource_version = skill.version
         ORDER BY decision.sequence DESC LIMIT 1
       ) deployment ON TRUE
       WHERE skill.status = 'active' ORDER BY skill.id`
    );
    const items = result.rows.map(skillCandidateFromRow);
    return includeUndeployed ? items : items.filter((item) => item.deploymentEligible);
  }
}

export class PostgresToolRegistry {
  get(toolId) {
    return definitions[toolId] || null;
  }

  async list({ includeUndeployed = false } = {}) {
    const result = await query(
      `SELECT tool.id, tool.server_id, tool.name, tool.capability_summary,
        tool.input_schema, tool.output_schema, tool.side_effect_level,
        tool.required_scopes, tool.privacy_classes, tool.idempotency_strategy,
        tool.retry_policy, tool.cost_class, tool.latency_class, tool.compatibility,
        tool.trust_tier, tool.version, tool.status, tool.credential_ref,
        tool.activation_policy, tool.created_at, deployment.action AS deployment_action
       FROM capability_tools tool
       LEFT JOIN LATERAL (
         SELECT action FROM capability_deployment_decisions decision
         WHERE decision.resource_type = 'tool' AND decision.resource_id = tool.id
           AND decision.resource_version = tool.version
         ORDER BY decision.sequence DESC LIMIT 1
       ) deployment ON TRUE
       WHERE tool.status = 'active' ORDER BY tool.id`
    );
    const items = result.rows.map((row) => ({
      toolId: row.id,
      serverId: row.server_id,
      name: row.name,
      capabilitySummary: row.capability_summary,
      inputSchema: row.input_schema,
      outputSchema: row.output_schema,
      sideEffectLevel: row.side_effect_level,
      requiredScopes: row.required_scopes,
      privacyClasses: row.privacy_classes,
      idempotencyStrategy: row.idempotency_strategy,
      retryPolicy: row.retry_policy,
      costClass: row.cost_class,
      latencyClass: row.latency_class,
      compatibility: row.compatibility,
      trustTier: row.trust_tier,
      version: row.version,
      status: row.status,
      credentialRef: row.credential_ref,
      activationPolicy: row.activation_policy,
      deploymentAction: row.deployment_action || null,
      deploymentEligible: row.activation_policy === "baseline-internal" || row.deployment_action === "activate",
      createdAt: iso(row.created_at)
    }));
    return includeUndeployed ? items : items.filter((item) => item.deploymentEligible);
  }
}

export async function getApprovedBriefForRun(runId) {
  const result = await query(
    `SELECT run.id AS run_id, run.project_id, run.research_brief_id AS brief_id,
      run.research_brief_version AS brief_version, version.research_mode,
      version.title, version.objective, version.scope, version.success_criteria,
      version.safety_boundaries, version.approved_sources, version.information_cutoff,
      version.status, version.researcher_confirmed
     FROM agent_runs run
     JOIN research_brief_versions version
       ON version.brief_id = run.research_brief_id
      AND version.version = run.research_brief_version
     WHERE run.id = $1`,
    [runId]
  );
  if (!result.rowCount) throw new Error("Agent Run not found");
  const row = result.rows[0];
  if (row.status !== "approved" || !row.researcher_confirmed) {
    throw new Error("Tool requires an approved researcher-confirmed Research Brief");
  }
  return {
    runId: row.run_id,
    projectId: row.project_id,
    briefId: row.brief_id,
    briefVersion: Number(row.brief_version),
    researchMode: row.research_mode,
    title: row.title,
    objective: row.objective,
    scope: row.scope,
    successCriteria: row.success_criteria,
    safetyBoundaries: row.safety_boundaries,
    approvedSources: row.approved_sources,
    informationCutoff: iso(row.information_cutoff)
  };
}

function invocationKeyParts(key) {
  const first = String(key).indexOf(":");
  const second = String(key).indexOf(":", first + 1);
  if (first < 1 || second < first + 2) return null;
  return {
    runId: key.slice(0, first),
    toolId: key.slice(first + 1, second),
    idempotencyKey: key.slice(second + 1)
  };
}

function mapInvocation(row) {
  return {
    id: row.id,
    sequence: Number(row.sequence),
    runId: row.run_id,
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
  };
}

export class PostgresToolInvocationStore {
  async get(key) {
    const parts = invocationKeyParts(key);
    if (!parts) return null;
    const result = await query(
      `SELECT * FROM agent_tool_invocations
       WHERE run_id = $1 AND tool_id = $2 AND idempotency_key = $3
         AND status = 'completed'
       ORDER BY sequence DESC LIMIT 1`,
      [parts.runId, parts.toolId, parts.idempotencyKey]
    );
    if (!result.rowCount) return null;
    const invocation = mapInvocation(result.rows[0]);
    return {
      toolId: invocation.toolId,
      idempotencyKey: invocation.idempotencyKey,
      output: invocation.output,
      verified: false,
      invocationId: invocation.id,
      replaySource: "persistent-invocation"
    };
  }

  async set(key, result, metadata = {}) {
    const parts = invocationKeyParts(key);
    if (!parts) throw new Error("Tool invocation key is malformed");
    const inputHash = stableHash(metadata.input || {});
    const outputHash = stableHash(result.output || {});
    const existing = await this.get(key);
    if (existing) return existing;
    const record = {
      id: makeId("TIN"),
      runId: metadata.runId || parts.runId,
      stepId: metadata.stepId || null,
      projectId: metadata.projectId,
      agentId: metadata.agentId,
      roleId: metadata.roleId,
      toolId: metadata.toolId || parts.toolId,
      capabilityRequestId: metadata.capabilityRequestId || null,
      capabilityAuthorizationId: metadata.capabilityAuthorizationId || null,
      capabilityLoadId: metadata.capabilityLoadId || null,
      tokenId: metadata.tokenId,
      idempotencyKey: metadata.idempotencyKey || parts.idempotencyKey,
      inputHash,
      outputHash,
      output: result.output,
      durationMs: metadata.durationMs ?? null
    };
    let concurrent = false;
    await withTransaction(async (client) => {
      await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [key]);
      const concurrentResult = await client.query(
        `SELECT id FROM agent_tool_invocations
         WHERE run_id = $1 AND tool_id = $2 AND idempotency_key = $3
           AND status = 'completed' LIMIT 1`,
        [record.runId, record.toolId, record.idempotencyKey]
      );
      if (concurrentResult.rowCount) {
        concurrent = true;
        return;
      }
      await client.query(
        `INSERT INTO agent_tool_invocations (
          id, run_id, step_id, project_id, agent_id, role_id, tool_id,
          token_id, idempotency_key, capability_request_id, capability_authorization_id,
          capability_load_id, status, input_hash, output_hash, output,
          policy_decision, reason_code, duration_ms
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 'completed', $13, $14,
          $15::jsonb, 'allowed', 'TOOL_EXECUTED', $16)`,
        [
          record.id, record.runId, record.stepId, record.projectId, record.agentId,
          record.roleId, record.toolId, record.tokenId, record.idempotencyKey,
          record.capabilityRequestId, record.capabilityAuthorizationId,
          record.capabilityLoadId, record.inputHash, record.outputHash,
          JSON.stringify(record.output), record.durationMs
        ]
      );
    });
    if (concurrent) return this.get(key);
    return {
      ...result,
      invocationId: record.id
    };
  }

  async recordReplay({ key, runId, toolId, idempotencyKey }) {
    const existing = await this.get(key);
    if (!existing) return;
    const source = await query(
      `SELECT * FROM agent_tool_invocations
       WHERE run_id = $1 AND tool_id = $2 AND idempotency_key = $3
         AND status = 'completed' ORDER BY sequence DESC LIMIT 1`,
      [runId, toolId, idempotencyKey]
    );
    if (!source.rowCount) return;
    const row = source.rows[0];
    await query(
      `INSERT INTO agent_tool_invocations (
        id, run_id, step_id, project_id, agent_id, role_id, tool_id, token_id,
        idempotency_key, capability_request_id, capability_authorization_id,
        capability_load_id, status, input_hash, output_hash, output,
        policy_decision, reason_code, duration_ms
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 'replayed', $13, $14,
        $15::jsonb, 'allowed', 'IDEMPOTENCY_REPLAY', $16)`,
      [
        makeId("TIN"), row.run_id, row.step_id, row.project_id, row.agent_id,
        row.role_id, row.tool_id, row.token_id, row.idempotency_key,
        row.capability_request_id, row.capability_authorization_id,
        row.capability_load_id, row.input_hash, row.output_hash,
        JSON.stringify(row.output), row.duration_ms
      ]
    );
  }
}

export {
  APPROVED_BRIEF_TOOL_ID,
  ONLINE_LITERATURE_SKILL_ID,
  ONLINE_LITERATURE_TOOL_ID,
  ONLINE_LITERATURE_SKILL_ID_V3,
  ONLINE_LITERATURE_TOOL_ID_V3,
  ONLINE_LITERATURE_SKILL_ID_V4,
  ONLINE_LITERATURE_TOOL_ID_V4,
  SCHOLARLY_SERVER_ID,
  definitions as agentToolDefinitions,
  approvedBriefDefinition as approvedBriefToolDefinition,
  literatureSearchDefinition,
  sourceSpanDefinition,
  onlineLiteratureDefinition,
  onlineLiteratureDefinitionV3,
  onlineLiteratureDefinitionV4
};
