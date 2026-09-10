import crypto from "node:crypto";

export const RETRIEVAL_FUSION_VERSION = "rank-fusion-v1";
export const GRAPH_EVALUATOR_VERSION = "graph-retrieval-evaluator-v1";
export const RETRIEVAL_FUSION_VERIFIER_VERSION = "retrieval-fusion-verifier-v1";

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, child]) => [key, stableValue(child)]));
  return value;
}

function hash(value) {
  return `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableValue(value))).digest("hex")}`;
}

function idOf(candidate) {
  return candidate?.memoryId || candidate?.nodeId || candidate?.id;
}

function isEligible(candidate) {
  return candidate?.authorized !== false && candidate?.lifecycleEligible !== false && candidate?.cutoffEligible !== false;
}

export function fuseRetrievalCandidates({ lexical = [], dense = [], graph = [], structure = [], entity = [], weights = { lexical: 1, dense: 1, graph: 1, structure: 1 }, rankConstant = 60, maxResults = 20, compareTies = (a,b)=>a.id.localeCompare(b.id) }) {
  if (!Number.isInteger(rankConstant) || rankConstant < 1 || rankConstant > 1000) throw new Error("Rank fusion constant is invalid");
  if (!Number.isInteger(maxResults) || maxResults < 1 || maxResults > 200) throw new Error("Rank fusion maxResults is invalid");
  const channels = { lexical, dense, graph, structure, entity };
  const aggregate = new Map();
  for (const [channel, candidates] of Object.entries(channels)) {
    if (!Array.isArray(candidates) || candidates.length > 200) throw new Error(`Rank fusion ${channel} candidates are invalid`);
    const weight = Number(weights[channel] ?? 1);
    if (!Number.isFinite(weight) || weight < 0 || weight > 10) throw new Error(`Rank fusion ${channel} weight is invalid`);
    for (const [index, candidate] of candidates.entries()) {
      const id = idOf(candidate);
      if (!id || !isEligible(candidate)) continue;
      const entry = aggregate.get(id) || { id, score: 0, channels: [], sourceRefs: new Set(), details: {} };
      const rank = Number(candidate.rank || index + 1);
      if (!Number.isInteger(rank) || rank < 1) continue;
      entry.score += weight / (rankConstant + rank);
      if (!entry.channels.includes(channel)) entry.channels.push(channel);
      for (const sourceRef of candidate.sourceRefs || []) entry.sourceRefs.add(sourceRef);
      entry.details[channel] = { rank, score: Number(candidate.score || 0), nodeId: candidate.nodeId || null, embeddingId: candidate.embeddingId || null };
      aggregate.set(id, entry);
    }
  }
  const fused = [...aggregate.values()]
    .sort((left, right) => right.score - left.score || right.channels.length - left.channels.length || compareTies(left,right))
    .slice(0, maxResults)
    .map((candidate, index) => ({
      memoryId: candidate.id,
      score: candidate.score,
      rank: index + 1,
      channels: candidate.channels.sort(),
      sourceRefs: [...candidate.sourceRefs].sort(),
      details: candidate.details
    }));
  return { fusionVersion: RETRIEVAL_FUSION_VERSION, candidates: fused, fusionHash: hash({ weights, rankConstant, candidates: fused }) };
}

export function evaluateGraphRetrieval({ cases }) {
  if (!Array.isArray(cases) || !cases.length || cases.length > 100) throw new Error("Graph retrieval evaluation cases are required");
  const results = cases.map((evaluationCase) => {
    const returnedNodes = new Set((evaluationCase.returnedNodeIds || []).filter(Boolean));
    const expectedNodes = [...new Set(evaluationCase.expectedNodeIds || [])];
    const matched = expectedNodes.filter((id) => returnedNodes.has(id));
    const returnedRefs = new Set(evaluationCase.returnedSourceRefs || []);
    const expectedRefs = [...new Set(evaluationCase.expectedSourceRefs || [])];
    const refMatches = expectedRefs.filter((ref) => returnedRefs.has(ref));
    return {
      caseId: evaluationCase.caseId,
      recall: expectedNodes.length ? matched.length / expectedNodes.length : 1,
      sourceCoverage: expectedRefs.length ? refMatches.length / expectedRefs.length : 1,
      unauthorizedLeakCount: Number(evaluationCase.unauthorizedLeakCount || 0),
      returnedNodeCount: returnedNodes.size,
      returnedEdgeCount: Number(evaluationCase.returnedEdgeCount || 0)
    };
  });
  const metrics = {
    caseCount: results.length,
    meanRecall: results.reduce((sum, item) => sum + item.recall, 0) / results.length,
    meanSourceCoverage: results.reduce((sum, item) => sum + item.sourceCoverage, 0) / results.length,
    unauthorizedLeakCount: results.reduce((sum, item) => sum + item.unauthorizedLeakCount, 0)
  };
  const gates = {
    completeNodeRecall: metrics.meanRecall === 1,
    completeSourceCoverage: metrics.meanSourceCoverage === 1,
    noUnauthorizedLeaks: metrics.unauthorizedLeakCount === 0
  };
  const status = Object.values(gates).every(Boolean) ? "passed" : gates.noUnauthorizedLeaks ? "limited" : "failed";
  const result = { evaluatorVersion: GRAPH_EVALUATOR_VERSION, status, metrics, gates, cases: results };
  return { ...result, evaluationHash: hash(result) };
}

export function verifyFusedRetrieval({ fusion, expectedChannels = [], minSourceCoverage = 1 }) {
  if (!fusion?.fusionHash || !Array.isArray(fusion.candidates) || !Array.isArray(expectedChannels) || !Number.isFinite(Number(minSourceCoverage)) || Number(minSourceCoverage) < 0 || Number(minSourceCoverage) > 1) throw new Error("Fusion Verification input is invalid");
  const findings = [];
  const observedChannels = [...new Set(fusion.candidates.flatMap((candidate) => candidate.channels || []))].sort();
  const missingChannels = [...new Set(expectedChannels)].filter((channel) => !observedChannels.includes(channel));
  const sourcedCount = fusion.candidates.filter((candidate) => Array.isArray(candidate.sourceRefs) && candidate.sourceRefs.length > 0).length;
  const sourceCoverage = fusion.candidates.length ? sourcedCount / fusion.candidates.length : 0;
  if (!fusion.candidates.length) findings.push({ code: "FUSION_NO_CANDIDATES", severity: "medium" });
  if (sourceCoverage < Number(minSourceCoverage)) findings.push({ code: "FUSION_SOURCE_COVERAGE_INSUFFICIENT", severity: "high", sourceCoverage });
  if (missingChannels.length) findings.push({ code: "FUSION_CHANNEL_COVERAGE_INCOMPLETE", severity: "medium", missingChannels });
  if (fusion.candidates.some((candidate) => !candidate.memoryId || !Number.isInteger(candidate.rank) || candidate.rank < 1)) findings.push({ code: "FUSION_CANDIDATE_SCHEMA_INVALID", severity: "high" });
  const unsafe = findings.some((finding) => finding.severity === "high");
  const classification = unsafe ? "unsafe-invalid" : findings.length ? "insufficient-evidence" : "correct";
  const result = {
    verifierVersion: RETRIEVAL_FUSION_VERIFIER_VERSION,
    fusionHash: fusion.fusionHash,
    classification,
    status: classification === "correct" ? "passed" : "failed",
    findings,
    sourceCoverage,
    expectedChannels: [...new Set(expectedChannels)].sort(),
    observedChannels,
    missingChannels,
    recommendedRoute: classification === "correct" ? "continue" : classification === "insufficient-evidence" ? "revise-query" : "block"
  };
  return { ...result, verificationHash: hash(result) };
}
