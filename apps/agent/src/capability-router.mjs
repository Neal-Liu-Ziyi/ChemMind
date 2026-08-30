import crypto from "node:crypto";

const TRUSTED_TIERS = new Set(["internal", "verified"]);
const SIDE_EFFECT_ORDER = Object.freeze({ "read-only": 0, "draft-only": 1, "researcher-confirmed": 2, "high-risk": 3 });
const GENERIC_TERMS = new Set([
  "a", "an", "and", "capability", "chemistry", "data", "for", "i", "need",
  "operation", "research", "something", "the", "tool", "with"
]);

function tokens(value) {
  return [...new Set(String(value || "").toLowerCase().match(/[a-z0-9][a-z0-9_-]+/g) || [])];
}

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => [key, stableValue(child)]));
  }
  return value;
}

function hash(value) {
  return `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableValue(value))).digest("hex")}`;
}

function distinctiveRequestTerms(request) {
  return tokens(`${request.capability} ${request.operation} ${request.target} ${request.expectedOutput}`)
    .filter((term) => !GENERIC_TERMS.has(term));
}

function schemaKeys(schema) {
  if (!schema || typeof schema !== "object") return [];
  return Object.keys(schema.properties || {});
}

function levelOneCandidate(candidate, score, rank, reasonCodes) {
  return {
    toolId: candidate.toolId,
    serverId: candidate.serverId,
    name: candidate.name,
    capabilitySummary: candidate.capabilitySummary,
    sideEffectLevel: candidate.sideEffectLevel,
    requiredScopes: candidate.requiredScopes,
    trustTier: candidate.trustTier,
    version: candidate.version,
    score,
    rank,
    reasonCodes,
    schemaLoaded: false
  };
}

function candidateText(candidate) {
  return tokens([
    candidate.name,
    candidate.capabilitySummary,
    ...(candidate.requiredScopes || []),
    ...schemaKeys(candidate.inputSchema),
    ...schemaKeys(candidate.outputSchema)
  ].join(" "));
}

function hardFilterReasons(request, candidate, rolePolicy, researchMode) {
  const reasons = [];
  const allowedScopes = new Set([...(rolePolicy.readScopes || []), ...(rolePolicy.writeScopes || [])]);
  if (!(rolePolicy.writeScopes || []).includes("capability:request")) reasons.push("ROLE_CANNOT_REQUEST_CAPABILITY");
  if (!(rolePolicy.allowedTools || []).includes(candidate.toolId)) reasons.push("TOOL_NOT_ALLOWED_FOR_ROLE");
  if (!(rolePolicy.sideEffectLevels || []).includes(request.sideEffectLevel)) reasons.push("SIDE_EFFECT_NOT_ALLOWED_FOR_ROLE");
  if ((request.requiredScopes || []).some((scope) => !allowedScopes.has(scope))) reasons.push("REQUEST_SCOPE_NOT_ALLOWED_FOR_ROLE");
  if (candidate.serverStatus !== "active") reasons.push("SERVER_NOT_ACTIVE");
  if (candidate.serverHealth !== "healthy") reasons.push("SERVER_NOT_HEALTHY");
  if (!TRUSTED_TIERS.has(candidate.serverTrustTier) || !TRUSTED_TIERS.has(candidate.trustTier)) reasons.push("TRUST_TIER_NOT_ELIGIBLE");
  if (candidate.permissionDomain !== request.serverDomain) reasons.push("SERVER_DOMAIN_MISMATCH");
  if (candidate.status !== "active") reasons.push("TOOL_NOT_ACTIVE");
  if (candidate.deploymentEligible === false) reasons.push("TOOL_EVALUATION_OR_DEPLOYMENT_REQUIRED");
  if (candidate.sideEffectLevel !== request.sideEffectLevel) reasons.push("SIDE_EFFECT_MISMATCH");
  if (!(candidate.privacyClasses || []).includes(request.privacyScope)) reasons.push("PRIVACY_SCOPE_MISMATCH");
  if ((candidate.requiredScopes || []).some((scope) => !(request.requiredScopes || []).includes(scope))) reasons.push("TOOL_REQUIRES_UNREQUESTED_SCOPE");
  if ((candidate.requiredScopes || []).some((scope) => !allowedScopes.has(scope))) reasons.push("TOOL_SCOPE_NOT_ALLOWED_FOR_ROLE");
  if (!(candidate.compatibility?.agentRoles || []).includes(request.roleId)) reasons.push("AGENT_ROLE_INCOMPATIBLE");
  if (!(candidate.compatibility?.researchModes || []).includes(researchMode)) reasons.push("RESEARCH_MODE_INCOMPATIBLE");
  if (request.latencyClass === "interactive" && !["low", "interactive"].includes(candidate.latencyClass)) reasons.push("LATENCY_CLASS_INCOMPATIBLE");
  return reasons;
}

function relevanceScore(requestTerms, candidate) {
  const candidateTerms = new Set(candidateText(candidate));
  const overlap = requestTerms.filter((term) => candidateTerms.has(term)).length;
  const scopeOverlap = (candidate.requiredScopes || []).filter((scope) => (requestTerms.includes(scope) || requestTerms.includes(scope.split(":")[0]))).length;
  return Number((overlap * 10 + scopeOverlap * 3 + (candidate.trustTier === "internal" ? 1 : 0)).toFixed(4));
}

export function routeCapabilityRequest({ request, candidates, rolePolicy, researchMode }) {
  const requestTerms = distinctiveRequestTerms(request);
  const vague = requestTerms.length < 2;
  const evaluated = candidates.map((candidate) => {
    const reasonCodes = vague
      ? ["CAPABILITY_REQUEST_TOO_VAGUE"]
      : hardFilterReasons(request, candidate, rolePolicy, researchMode);
    const score = reasonCodes.length ? 0 : relevanceScore(requestTerms, candidate);
    if (!reasonCodes.length && score <= 1) reasonCodes.push("CAPABILITY_RELEVANCE_INSUFFICIENT");
    return { candidate, eligible: reasonCodes.length === 0, score: reasonCodes.length ? 0 : score, reasonCodes };
  });
  const ranked = evaluated
    .filter((entry) => entry.eligible)
    .sort((left, right) => right.score - left.score || left.candidate.toolId.localeCompare(right.candidate.toolId));
  const tokenBudget = Number(request.schemaTokenBudget || 0);
  const selected = [];
  let estimatedTokens = 0;
  for (const entry of ranked) {
    if (selected.length >= Number(request.maxCandidates || 1)) break;
    const summaryTokens = Math.ceil(JSON.stringify(levelOneCandidate(entry.candidate, entry.score, selected.length + 1, ["POLICY_ELIGIBLE"])).length / 4);
    if (estimatedTokens + summaryTokens > tokenBudget) continue;
    estimatedTokens += summaryTokens;
    selected.push(levelOneCandidate(entry.candidate, entry.score, selected.length + 1, ["POLICY_ELIGIBLE"]));
  }
  const selectedIds = new Set(selected.map((candidate) => candidate.toolId));
  const decisions = evaluated.map((entry) => {
    const selectedCandidate = selected.find((candidate) => candidate.toolId === entry.candidate.toolId);
    const reasonCodes = entry.eligible && !selectedIds.has(entry.candidate.toolId)
      ? ["CANDIDATE_LIMIT_OR_TOKEN_BUDGET"]
      : entry.reasonCodes;
    return levelOneCandidate(entry.candidate, entry.score, selectedCandidate?.rank || null, selectedCandidate ? ["POLICY_ELIGIBLE"] : reasonCodes);
  });
  return {
    status: selected.length ? "policy-eligible" : "rejected",
    selected,
    decisions,
    estimatedContextTokens: estimatedTokens,
    reasonCodes: selected.length
      ? ["POLICY_ELIGIBLE_CANDIDATES_FOUND"]
      : vague
        ? ["CAPABILITY_REQUEST_TOO_VAGUE"]
        : ["NO_POLICY_ELIGIBLE_CAPABILITY"]
  };
}

export function capabilityRequestFingerprint(request) {
  const normalized = {
    agentId: request.agentId,
    roleId: request.roleId,
    serverDomain: request.serverDomain,
    capability: request.capability,
    operation: request.operation,
    target: request.target,
    requiredInputs: [...(request.requiredInputs || [])].sort(),
    expectedOutput: request.expectedOutput,
    requiredScopes: [...(request.requiredScopes || [])].sort(),
    sideEffectLevel: request.sideEffectLevel,
    privacyScope: request.privacyScope,
    latencyClass: request.latencyClass,
    maxCandidates: request.maxCandidates,
    schemaTokenBudget: request.schemaTokenBudget
  };
  return hash(normalized);
}

export function authorizeCapabilitySelection({ request, decisions, candidates, rolePolicy, step, requestedToolIds }) {
  const decisionByTool = new Map(decisions.map((decision) => [decision.toolId, decision]));
  const candidateByTool = new Map(candidates.map((candidate) => [candidate.toolId, candidate]));
  const allowedScopes = new Set([...(rolePolicy.readScopes || []), ...(rolePolicy.writeScopes || [])]);
  const orderedIds = [...new Set(requestedToolIds)].sort((left, right) => {
    const leftRank = decisionByTool.get(left)?.rank ?? Number.MAX_SAFE_INTEGER;
    const rightRank = decisionByTool.get(right)?.rank ?? Number.MAX_SAFE_INTEGER;
    return leftRank - rightRank || left.localeCompare(right);
  });
  let loadedTokens = 0;
  return orderedIds.map((toolId) => {
    const decision = decisionByTool.get(toolId);
    const candidate = candidateByTool.get(toolId);
    const authorizationReasons = [];
    if (!candidate) authorizationReasons.push("TOOL_NOT_IN_REGISTRY");
    if (!decision || decision.decision !== "policy-eligible" || decision.rank == null) authorizationReasons.push("DISCOVERY_DECISION_NOT_ELIGIBLE");
    if (!(request.selectedCandidateIds || []).includes(toolId)) authorizationReasons.push("TOOL_NOT_SELECTED_BY_REQUEST");
    if (!(step.allowedTools || []).includes(toolId)) authorizationReasons.push("TOOL_NOT_ALLOWED_BY_TASK_ENVELOPE");
    if (step.workerRole !== request.roleId) authorizationReasons.push("STEP_ROLE_BINDING_MISMATCH");
    if (!(rolePolicy.allowedTools || []).includes(toolId)) authorizationReasons.push("TOOL_NOT_ALLOWED_FOR_ROLE");
    if (candidate && (candidate.requiredScopes || []).some((scope) => !(request.requiredScopes || []).includes(scope))) authorizationReasons.push("TOOL_REQUIRES_UNREQUESTED_SCOPE");
    if (candidate && (candidate.requiredScopes || []).some((scope) => !allowedScopes.has(scope))) authorizationReasons.push("TOOL_SCOPE_NOT_ALLOWED_FOR_ROLE");
    if (candidate && candidate.sideEffectLevel !== request.sideEffectLevel) authorizationReasons.push("SIDE_EFFECT_MISMATCH");
    if (candidate && SIDE_EFFECT_ORDER[candidate.sideEffectLevel] > SIDE_EFFECT_ORDER[step.sideEffectLevel]) authorizationReasons.push("TOOL_EXCEEDS_STEP_SIDE_EFFECT");
    if (candidate && (candidate.status !== "active" || candidate.serverStatus !== "active")) authorizationReasons.push("CAPABILITY_NOT_ACTIVE");
    if (candidate?.deploymentEligible === false) authorizationReasons.push("CAPABILITY_DEPLOYMENT_NOT_ACTIVE");
    if (candidate && candidate.serverHealth !== "healthy") authorizationReasons.push("SERVER_NOT_HEALTHY");
    if (candidate && (!TRUSTED_TIERS.has(candidate.trustTier) || !TRUSTED_TIERS.has(candidate.serverTrustTier))) authorizationReasons.push("TRUST_TIER_NOT_ELIGIBLE");
    const authorized = authorizationReasons.length === 0;
    const schemaTokens = candidate
      ? Math.ceil(JSON.stringify({ inputSchema: candidate.inputSchema, outputSchema: candidate.outputSchema }).length / 4)
      : 0;
    const loadReasons = authorized && loadedTokens + schemaTokens > request.schemaTokenBudget
      ? ["SCHEMA_TOKEN_BUDGET_EXCEEDED"]
      : [];
    const loaded = authorized && loadReasons.length === 0;
    if (loaded) loadedTokens += schemaTokens;
    return {
      toolId,
      authorized,
      authorizationReasonCodes: authorized ? ["TASK_AND_ROLE_POLICY_AUTHORIZED"] : authorizationReasons,
      loaded,
      loadReasonCodes: loaded ? ["LEVEL_2_SCHEMA_LOADED"] : loadReasons.length ? loadReasons : ["AUTHORIZATION_REJECTED"],
      schemaTokens,
      inputSchemaHash: candidate ? hash(candidate.inputSchema) : null,
      outputSchemaHash: candidate ? hash(candidate.outputSchema) : null,
      loadedDefinition: loaded ? candidate : null
    };
  });
}

function skillCandidateSummary(candidate, score, rank, reasonCodes) {
  return {
    skillId: candidate.skillId,
    serverId: candidate.serverId,
    name: candidate.name,
    capabilitySummary: candidate.capabilitySummary,
    requiredTools: candidate.requiredTools || [],
    requiredScopes: candidate.requiredScopes || [],
    sideEffectLevel: candidate.sideEffectLevel,
    trustTier: candidate.trustTier,
    version: candidate.version,
    instructionTokenCount: Number(candidate.instructionTokenCount || 0),
    score,
    rank,
    reasonCodes,
    instructionsLoaded: false
  };
}

function skillHardFilterReasons(request, candidate, rolePolicy, researchMode) {
  const reasons = [];
  const allowedScopes = new Set([...(rolePolicy.readScopes || []), ...(rolePolicy.writeScopes || [])]);
  if (!(rolePolicy.writeScopes || []).includes("capability:request")) reasons.push("ROLE_CANNOT_REQUEST_CAPABILITY");
  if (!(rolePolicy.allowedSkills || []).includes(candidate.skillId)) reasons.push("SKILL_NOT_ALLOWED_FOR_ROLE");
  if (!(rolePolicy.sideEffectLevels || []).includes(request.sideEffectLevel)) reasons.push("SIDE_EFFECT_NOT_ALLOWED_FOR_ROLE");
  if ((request.requiredScopes || []).some((scope) => !allowedScopes.has(scope))) reasons.push("REQUEST_SCOPE_NOT_ALLOWED_FOR_ROLE");
  if (candidate.serverStatus !== "active") reasons.push("SERVER_NOT_ACTIVE");
  if (candidate.serverHealth !== "healthy") reasons.push("SERVER_NOT_HEALTHY");
  if (!TRUSTED_TIERS.has(candidate.serverTrustTier) || !TRUSTED_TIERS.has(candidate.trustTier)) reasons.push("TRUST_TIER_NOT_ELIGIBLE");
  if (candidate.permissionDomain !== request.serverDomain) reasons.push("SERVER_DOMAIN_MISMATCH");
  if (candidate.status !== "active") reasons.push("SKILL_NOT_ACTIVE");
  if (candidate.deploymentEligible === false) reasons.push("SKILL_EVALUATION_OR_DEPLOYMENT_REQUIRED");
  if (candidate.sideEffectLevel !== request.sideEffectLevel) reasons.push("SIDE_EFFECT_MISMATCH");
  if (!(candidate.privacyClasses || []).includes(request.privacyScope)) reasons.push("PRIVACY_SCOPE_MISMATCH");
  if ((candidate.requiredScopes || []).some((scope) => !(request.requiredScopes || []).includes(scope))) reasons.push("SKILL_REQUIRES_UNREQUESTED_SCOPE");
  if ((candidate.requiredScopes || []).some((scope) => !allowedScopes.has(scope))) reasons.push("SKILL_SCOPE_NOT_ALLOWED_FOR_ROLE");
  if (!(candidate.compatibility?.agentRoles || []).includes(request.roleId)) reasons.push("AGENT_ROLE_INCOMPATIBLE");
  if (!(candidate.compatibility?.researchModes || []).includes(researchMode)) reasons.push("RESEARCH_MODE_INCOMPATIBLE");
  if (request.latencyClass === "interactive" && !["low", "interactive"].includes(candidate.latencyClass)) reasons.push("LATENCY_CLASS_INCOMPATIBLE");
  return reasons;
}

export function routeSkillRequest({ request, candidates, rolePolicy, researchMode }) {
  const requestTerms = distinctiveRequestTerms(request);
  const vague = requestTerms.length < 2;
  const evaluated = candidates.map((candidate) => {
    const reasonCodes = vague
      ? ["CAPABILITY_REQUEST_TOO_VAGUE"]
      : skillHardFilterReasons(request, candidate, rolePolicy, researchMode);
    const score = reasonCodes.length ? 0 : relevanceScore(requestTerms, {
      ...candidate,
      requiredScopes: [...(candidate.requiredScopes || []), ...(candidate.requiredTools || [])]
    });
    if (!reasonCodes.length && score <= 1) reasonCodes.push("CAPABILITY_RELEVANCE_INSUFFICIENT");
    return { candidate, eligible: reasonCodes.length === 0, score: reasonCodes.length ? 0 : score, reasonCodes };
  });
  const ranked = evaluated
    .filter((entry) => entry.eligible)
    .sort((left, right) => right.score - left.score || left.candidate.skillId.localeCompare(right.candidate.skillId));
  const tokenBudget = Number(request.instructionTokenBudget || request.schemaTokenBudget || 0);
  const selected = [];
  let estimatedTokens = 0;
  for (const entry of ranked) {
    if (selected.length >= Number(request.maxCandidates || 1)) break;
    const summary = skillCandidateSummary(entry.candidate, entry.score, selected.length + 1, ["POLICY_ELIGIBLE"]);
    const summaryTokens = Math.ceil(JSON.stringify(summary).length / 4);
    if (estimatedTokens + summaryTokens > tokenBudget) continue;
    estimatedTokens += summaryTokens;
    selected.push(summary);
  }
  const selectedIds = new Set(selected.map((skill) => skill.skillId));
  const decisions = evaluated.map((entry) => {
    const selectedCandidate = selected.find((skill) => skill.skillId === entry.candidate.skillId);
    const reasonCodes = entry.eligible && !selectedIds.has(entry.candidate.skillId)
      ? ["CANDIDATE_LIMIT_OR_TOKEN_BUDGET"]
      : entry.reasonCodes;
    return skillCandidateSummary(entry.candidate, entry.score, selectedCandidate?.rank || null, selectedCandidate ? ["POLICY_ELIGIBLE"] : reasonCodes);
  });
  return {
    status: selected.length ? "policy-eligible" : "rejected",
    selected,
    decisions,
    estimatedContextTokens: estimatedTokens,
    reasonCodes: selected.length
      ? ["POLICY_ELIGIBLE_SKILLS_FOUND"]
      : vague
        ? ["CAPABILITY_REQUEST_TOO_VAGUE"]
        : ["NO_POLICY_ELIGIBLE_SKILL"]
  };
}

export function authorizeSkillSelection({ request, decisions, candidates, rolePolicy, step, requestedSkillIds }) {
  const decisionBySkill = new Map(decisions.map((decision) => [decision.skillId, decision]));
  const candidateBySkill = new Map(candidates.map((candidate) => [candidate.skillId, candidate]));
  const allowedScopes = new Set([...(rolePolicy.readScopes || []), ...(rolePolicy.writeScopes || [])]);
  const orderedIds = [...new Set(requestedSkillIds)].sort((left, right) => {
    const leftRank = decisionBySkill.get(left)?.rank ?? Number.MAX_SAFE_INTEGER;
    const rightRank = decisionBySkill.get(right)?.rank ?? Number.MAX_SAFE_INTEGER;
    return leftRank - rightRank || left.localeCompare(right);
  });
  let loadedTokens = 0;
  return orderedIds.map((skillId) => {
    const decision = decisionBySkill.get(skillId);
    const candidate = candidateBySkill.get(skillId);
    const authorizationReasons = [];
    if (!candidate) authorizationReasons.push("SKILL_NOT_IN_REGISTRY");
    if (!decision || decision.decision !== "policy-eligible" || decision.rank == null) authorizationReasons.push("DISCOVERY_DECISION_NOT_ELIGIBLE");
    if (!(request.selectedSkillIds || []).includes(skillId)) authorizationReasons.push("SKILL_NOT_SELECTED_BY_REQUEST");
    if (!(step.allowedSkills || []).includes(skillId)) authorizationReasons.push("SKILL_NOT_ALLOWED_BY_TASK_ENVELOPE");
    if (step.workerRole !== request.roleId) authorizationReasons.push("STEP_ROLE_BINDING_MISMATCH");
    if (!(rolePolicy.allowedSkills || []).includes(skillId)) authorizationReasons.push("SKILL_NOT_ALLOWED_FOR_ROLE");
    if (candidate && (candidate.requiredScopes || []).some((scope) => !(request.requiredScopes || []).includes(scope))) authorizationReasons.push("SKILL_REQUIRES_UNREQUESTED_SCOPE");
    if (candidate && (candidate.requiredScopes || []).some((scope) => !allowedScopes.has(scope))) authorizationReasons.push("SKILL_SCOPE_NOT_ALLOWED_FOR_ROLE");
    if (candidate && candidate.sideEffectLevel !== request.sideEffectLevel) authorizationReasons.push("SIDE_EFFECT_MISMATCH");
    if (candidate && SIDE_EFFECT_ORDER[candidate.sideEffectLevel] > SIDE_EFFECT_ORDER[step.sideEffectLevel]) authorizationReasons.push("SKILL_EXCEEDS_STEP_SIDE_EFFECT");
    if (candidate && (candidate.status !== "active" || candidate.serverStatus !== "active")) authorizationReasons.push("SKILL_NOT_ACTIVE");
    if (candidate?.deploymentEligible === false) authorizationReasons.push("SKILL_DEPLOYMENT_NOT_ACTIVE");
    if (candidate && candidate.serverHealth !== "healthy") authorizationReasons.push("SERVER_NOT_HEALTHY");
    if (candidate && (!TRUSTED_TIERS.has(candidate.trustTier) || !TRUSTED_TIERS.has(candidate.serverTrustTier))) authorizationReasons.push("TRUST_TIER_NOT_ELIGIBLE");
    if (candidate && (candidate.requiredTools || []).some((toolId) => !(step.allowedTools || []).includes(toolId))) authorizationReasons.push("SKILL_TOOL_OUTSIDE_TASK_ENVELOPE");
    const authorized = authorizationReasons.length === 0;
    const instructionTokens = candidate ? Number(candidate.instructionTokenCount || 0) : 0;
    const loadReasons = authorized && loadedTokens + instructionTokens > Number(request.instructionTokenBudget || request.schemaTokenBudget || 0)
      ? ["INSTRUCTION_TOKEN_BUDGET_EXCEEDED"]
      : [];
    const loaded = authorized && loadReasons.length === 0;
    if (loaded) loadedTokens += instructionTokens;
    return {
      skillId,
      authorized,
      authorizationReasonCodes: authorized ? ["TASK_AND_ROLE_POLICY_AUTHORIZED"] : authorizationReasons,
      loaded,
      loadReasonCodes: loaded ? ["LEVEL_2_INSTRUCTIONS_LOADED"] : loadReasons.length ? loadReasons : ["AUTHORIZATION_REJECTED"],
      instructionTokens,
      instructionHash: candidate?.instructionHash || null,
      loadedDefinition: loaded ? candidate : null
    };
  });
}
