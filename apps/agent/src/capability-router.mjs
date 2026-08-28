const TRUSTED_TIERS = new Set(["internal", "verified"]);
const GENERIC_TERMS = new Set([
  "a", "an", "and", "capability", "chemistry", "data", "for", "i", "need",
  "operation", "research", "something", "the", "tool", "with"
]);

function tokens(value) {
  return [...new Set(String(value || "").toLowerCase().match(/[a-z0-9][a-z0-9_-]+/g) || [])];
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
