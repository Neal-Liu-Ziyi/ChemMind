import crypto from "node:crypto";
import { rankLexicalMemoryCandidates } from "./embedding-runtime.mjs";
import { fuseRetrievalCandidates } from "./retrieval-fusion.mjs";

export const MEMORY_RETRIEVAL_SELECTION_VERSION = "memory-retrieval-selection-v1";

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

export function buildMemoryRetrievalSelection({ queryText = "", candidates = [], denseCandidates = null, denseProfile = null, denseFallbackReason = null, rankConstant = 60, maxResults = 100 }) {
  const baseCandidates = candidates.filter((memory) => memory.relationOnly !== true);
  const eligibleIds = new Set(baseCandidates.map((memory) => memory.id));
  const query = String(queryText || "").trim();
  if (!query) {
    const result = { selectionVersion: MEMORY_RETRIEVAL_SELECTION_VERSION, mode: "deterministic", queryHash: null, denseFallbackReason: "query-not-provided", profile: null, ranking: [], orderedCandidateIds: orderedCandidates(baseCandidates).map((memory) => memory.id), fusionHash: null };
    return { ...result, retrievalSelectionHash: hash(result) };
  }
  const lexical = rankLexicalMemoryCandidates({
    query,
    candidates: baseCandidates.map((memory) => ({ memoryId: memory.id, text: `${JSON.stringify(memory.content)} ${(memory.sourceRefs || []).join(" ")}`, importance: memory.importance, sourceRefs: memory.sourceRefs || [], authorized: true, lifecycleEligible: ["active", "verified"].includes(memory.effectiveStatus || memory.status), cutoffEligible: true })),
    maxResults: Math.min(100, Math.max(1, baseCandidates.length))
  });
  const dense = denseCandidates == null ? [] : denseCandidates.map((candidate) => {
    if (!eligibleIds.has(candidate.memoryId)) throw new Error("Dense Memory selection contains an unauthorized candidate");
    return { ...candidate, authorized: true, lifecycleEligible: true, cutoffEligible: true };
  });
  if (new Set(dense.map((candidate) => candidate.memoryId)).size !== dense.length) throw new Error("Dense Memory selection contains duplicate candidates");
  if (denseCandidates != null && (!denseProfile?.profileId || !denseProfile?.profileVersion || !denseProfile?.approvalId || !denseProfile?.modelDigest)) throw new Error("Dense Memory selection Profile binding is incomplete");
  const fusion = fuseRetrievalCandidates({ lexical, dense, weights: { lexical: 1, dense: 1, graph: 0, structure: 0 }, rankConstant, maxResults: Math.min(maxResults, Math.max(1, baseCandidates.length)) });
  const ranking = fusion.candidates.map((candidate) => ({ memoryId: candidate.memoryId, rank: candidate.rank, score: candidate.score, channels: candidate.channels, sourceRefs: candidate.sourceRefs, details: candidate.details }));
  const rankedIds = ranking.map((candidate) => candidate.memoryId);
  const orderedCandidateIds = [...rankedIds, ...orderedCandidates(baseCandidates).map((memory) => memory.id).filter((memoryId) => !rankedIds.includes(memoryId))];
  const result = {
    selectionVersion: MEMORY_RETRIEVAL_SELECTION_VERSION,
    mode: denseCandidates == null ? "lexical" : "dense-hybrid",
    queryHash: hash(query),
    denseFallbackReason: denseCandidates == null ? String(denseFallbackReason || "dense-not-eligible") : null,
    profile: denseCandidates == null ? null : denseProfile,
    ranking,
    orderedCandidateIds,
    fusionHash: fusion.fusionHash
  };
  return { ...result, retrievalSelectionHash: hash(result) };
}

export function verifyMemoryRetrievalSelection(selection, candidates) {
  const candidateIds = new Set((candidates || []).filter((memory) => memory.relationOnly !== true).map((memory) => memory.id));
  const findings = [];
  const descriptor = Object.fromEntries(Object.entries(selection || {}).filter(([key]) => key !== "retrievalSelectionHash"));
  if (!selection || selection.selectionVersion !== MEMORY_RETRIEVAL_SELECTION_VERSION || selection.retrievalSelectionHash !== hash(descriptor)) findings.push("MEMORY_RETRIEVAL_SELECTION_HASH_INVALID");
  if (!["deterministic", "lexical", "dense-hybrid"].includes(selection?.mode)) findings.push("MEMORY_RETRIEVAL_SELECTION_MODE_INVALID");
  if ((selection?.orderedCandidateIds || []).some((memoryId) => !candidateIds.has(memoryId)) || new Set(selection?.orderedCandidateIds || []).size !== (selection?.orderedCandidateIds || []).length) findings.push("MEMORY_RETRIEVAL_SELECTION_SCOPE_INVALID");
  if ((selection?.ranking || []).some((item, index) => !candidateIds.has(item.memoryId) || item.rank !== index + 1 || !Array.isArray(item.channels) || !item.channels.length)) findings.push("MEMORY_RETRIEVAL_SELECTION_RANKING_INVALID");
  if ((selection?.ranking || []).some((item) => item.channels.includes("dense") && !item.details?.dense?.embeddingId)) findings.push("MEMORY_RETRIEVAL_SELECTION_EMBEDDING_INVALID");
  if (selection?.mode === "dense-hybrid" && (!selection.profile?.profileId || !selection.profile?.approvalId || !selection.profile?.evaluationSetId || !selection.profile?.modelDigest || selection.denseFallbackReason != null)) findings.push("MEMORY_RETRIEVAL_SELECTION_PROFILE_INVALID");
  if (selection?.mode !== "dense-hybrid" && selection?.profile != null) findings.push("MEMORY_RETRIEVAL_SELECTION_PROFILE_INVALID");
  return { status: findings.length ? "failed" : "passed", findings };
}

export function estimateMemoryTokens(memory) {
  return Math.max(1, Math.ceil(JSON.stringify({
    id: memory.id,
    scopeType: memory.scopeType,
    memoryType: memory.memoryType,
    content: memory.content,
    sourceRefs: memory.sourceRefs || [],
    trustLevel: memory.trustLevel,
    informationCutoff: memory.informationCutoff
  }).length / 4));
}

function orderedCandidates(candidates) {
  return [...candidates].sort((left, right) =>
    Number(left.retrievalRank ?? Number.MAX_SAFE_INTEGER) - Number(right.retrievalRank ?? Number.MAX_SAFE_INTEGER)
    || Number(right.importance || 0) - Number(left.importance || 0)
    || Number(right.confidence || 0) - Number(left.confidence || 0)
    || String(right.createdAt || "").localeCompare(String(left.createdAt || ""))
    || left.id.localeCompare(right.id));
}

function orderedRelationships(relationships = []) {
  return [...relationships]
    .map((relationship) => ({
      id: relationship.id || null,
      sourceMemoryId: relationship.sourceMemoryId,
      targetMemoryId: relationship.targetMemoryId,
      relationshipType: relationship.relationshipType,
      rationale: relationship.rationale || null,
      sourceRefs: relationship.sourceRefs || [],
      researcherConfirmed: relationship.researcherConfirmed === true
    }))
    .sort((left, right) =>
      left.relationshipType.localeCompare(right.relationshipType)
      || left.sourceMemoryId.localeCompare(right.sourceMemoryId)
      || left.targetMemoryId.localeCompare(right.targetMemoryId)
      || String(left.id || "").localeCompare(String(right.id || "")));
}

function requiredRelatedMemoryId(relationship, selectedMemoryId) {
  if (["contradicts", "supersedes"].includes(relationship.relationshipType)) {
    if (relationship.sourceMemoryId === selectedMemoryId) return relationship.targetMemoryId;
    if (relationship.targetMemoryId === selectedMemoryId) return relationship.sourceMemoryId;
  }
  if (relationship.relationshipType === "derived-from" && relationship.sourceMemoryId === selectedMemoryId) {
    return relationship.targetMemoryId;
  }
  return null;
}

function expandRequiredSelection(selectedIds, candidateIds, relationships) {
  const eligible = new Set(candidateIds);
  const expandedIds = [...new Set(selectedIds)];
  const selected = new Set(expandedIds);
  const required = new Set();
  const queue = [...expandedIds];
  while (queue.length) {
    const memoryId = queue.shift();
    for (const relationship of relationships || []) {
      const relatedId = requiredRelatedMemoryId(relationship, memoryId);
      if (!relatedId || relatedId === memoryId) continue;
      required.add(relatedId);
      if (!eligible.has(relatedId)) {
        const error = new Error("Required Memory relationship target is not an authorized Manifest candidate");
        error.code = "MEMORY_RELATIONSHIP_REQUIRED";
        error.details = { missingRequiredIds: [relatedId] };
        throw error;
      }
      if (!selected.has(relatedId)) {
        selected.add(relatedId);
        expandedIds.push(relatedId);
        queue.push(relatedId);
      }
    }
  }
  return { selectedIds: expandedIds, requiredRelatedIds: [...required] };
}

export function planMemorySelection({
  candidates,
  relationships = [],
  softTokenBudget,
  hardTokenLimit,
  maxItems = 20,
  relationshipTokenBudget = null
}) {
  if (!Number.isInteger(softTokenBudget) || !Number.isInteger(hardTokenLimit)
      || softTokenBudget < 128 || hardTokenLimit < softTokenBudget) {
    throw new Error("Memory token budgets are invalid");
  }
  if (!Number.isInteger(maxItems) || maxItems < 1 || maxItems > 100) throw new Error("Memory maxItems is invalid");
  const effectiveRelationshipTokenBudget = relationshipTokenBudget == null
    ? Math.min(600, hardTokenLimit)
    : relationshipTokenBudget;
  if (!Number.isInteger(effectiveRelationshipTokenBudget) || effectiveRelationshipTokenBudget < 64 || effectiveRelationshipTokenBudget > hardTokenLimit) {
    throw new Error("Memory relationship token budget is invalid");
  }
  const ordered = orderedCandidates(candidates);
  const baseCandidates = ordered.filter((memory) => memory.relationOnly !== true);
  const normalizedRelationships = orderedRelationships(relationships);
  const candidateById = new Map(ordered.map((memory) => [memory.id, memory]));
  const tokenEstimates = Object.fromEntries(ordered.map((memory) => [memory.id, estimateMemoryTokens(memory)]));
  const selectedIds = [];
  const overflowIds = [];
  const excluded = [];
  let selectedTokens = 0;
  for (const memory of baseCandidates) {
    const tokens = tokenEstimates[memory.id];
    if (tokens > hardTokenLimit) {
      excluded.push({ memoryId: memory.id, reasonCode: "MEMORY_ITEM_EXCEEDS_HARD_LIMIT", estimatedTokens: tokens });
      continue;
    }
    if (selectedIds.length >= maxItems) {
      overflowIds.push(memory.id);
      excluded.push({ memoryId: memory.id, reasonCode: "MEMORY_ITEM_LIMIT_EXCEEDED", estimatedTokens: tokens });
      continue;
    }
    if (selectedTokens + tokens > softTokenBudget) {
      overflowIds.push(memory.id);
      excluded.push({ memoryId: memory.id, reasonCode: "MEMORY_SOFT_BUDGET_EXCEEDED", estimatedTokens: tokens });
      continue;
    }
    selectedIds.push(memory.id);
    selectedTokens += tokens;
  }
  const initiallySelectedIds = new Set(selectedIds);
  const requiredRelatedIds = new Set();
  const relationshipOverflowIds = [];
  const relationshipExcluded = [];
  const expansionQueue = [...selectedIds];
  const expanded = new Set();
  while (expansionQueue.length) {
    const memoryId = expansionQueue.shift();
    if (expanded.has(memoryId)) continue;
    expanded.add(memoryId);
    for (const relationship of normalizedRelationships) {
      const relatedId = requiredRelatedMemoryId(relationship, memoryId);
      if (!relatedId || requiredRelatedIds.has(relatedId) || relatedId === memoryId) continue;
      requiredRelatedIds.add(relatedId);
      const relatedMemory = candidateById.get(relatedId);
      if (!relatedMemory) {
        relationshipOverflowIds.push(relatedId);
        relationshipExcluded.push({
          memoryId: relatedId,
          relationshipId: relationship.id,
          relationshipType: relationship.relationshipType,
          reasonCode: "MEMORY_RELATION_TARGET_UNAVAILABLE",
          estimatedTokens: null
        });
        continue;
      }
      const tokens = tokenEstimates[relatedId];
      if (!selectedIds.includes(relatedId)) {
        if (selectedIds.length >= maxItems) {
          relationshipOverflowIds.push(relatedId);
          relationshipExcluded.push({
            memoryId: relatedId,
            relationshipId: relationship.id,
            relationshipType: relationship.relationshipType,
            reasonCode: "MEMORY_RELATIONSHIP_ITEM_LIMIT_EXCEEDED",
            estimatedTokens: tokens
          });
          continue;
        }
        if (selectedTokens + tokens > hardTokenLimit) {
          relationshipOverflowIds.push(relatedId);
          relationshipExcluded.push({
            memoryId: relatedId,
            relationshipId: relationship.id,
            relationshipType: relationship.relationshipType,
            reasonCode: "MEMORY_RELATIONSHIP_EXCEEDS_HARD_LIMIT",
            estimatedTokens: tokens
          });
          continue;
        }
        selectedIds.push(relatedId);
        selectedTokens += tokens;
        const overflowIndex = overflowIds.indexOf(relatedId);
        if (overflowIndex >= 0) overflowIds.splice(overflowIndex, 1);
        for (let index = excluded.length - 1; index >= 0; index -= 1) {
          if (excluded[index].memoryId === relatedId) excluded.splice(index, 1);
        }
      }
      expansionQueue.push(relatedId);
    }
  }
  const relationshipExpansionTokens = [...requiredRelatedIds]
    .filter((memoryId) => !initiallySelectedIds.has(memoryId))
    .reduce((sum, memoryId) => sum + Number(tokenEstimates[memoryId] || 0), 0);
  const relationshipBlocked = relationshipExcluded.some((item) => [
    "MEMORY_RELATION_TARGET_UNAVAILABLE",
    "MEMORY_RELATIONSHIP_ITEM_LIMIT_EXCEEDED",
    "MEMORY_RELATIONSHIP_EXCEEDS_HARD_LIMIT"
  ].includes(item.reasonCode));
  const relationshipReviewReasons = [];
  if (relationshipExpansionTokens > effectiveRelationshipTokenBudget) {
    relationshipReviewReasons.push({
      reasonCode: "MEMORY_RELATIONSHIP_SOFT_BUDGET_EXCEEDED",
      estimatedTokens: relationshipExpansionTokens,
      relationshipTokenBudget: effectiveRelationshipTokenBudget
    });
  }
  relationshipReviewReasons.push(...relationshipExcluded);
  const result = {
    status: overflowIds.length || relationshipReviewReasons.length ? "awaiting-researcher" : "ready",
    candidateIds: ordered.map((memory) => memory.id),
    baseCandidateIds: baseCandidates.map((memory) => memory.id),
    selectedIds,
    overflowIds,
    excluded,
    tokenEstimates,
    selectedTokens,
    softTokenBudget,
    hardTokenLimit,
    maxItems,
    relationshipEdges: normalizedRelationships,
    requiredRelatedIds: [...requiredRelatedIds].sort(),
    relationshipOverflowIds: [...new Set(relationshipOverflowIds)].sort(),
    relationshipExcluded,
    relationshipTokenBudget: effectiveRelationshipTokenBudget,
    relationshipExpansionTokens,
    relationshipReviewReasons,
    relationshipBlocked,
    relationshipHash: hash(normalizedRelationships)
  };
  return { ...result, selectionHash: hash(result) };
}

export function decideMemorySelection({ manifest, action, requestedMemoryIds = [], requestedSoftTokenBudget = null }) {
  if (manifest.status !== "awaiting-researcher") throw new Error("Memory Manifest does not require a decision");
  if (action === "cancel") {
    const result = { action, finalSelectedIds: [], finalSelectedTokens: 0, finalSoftTokenBudget: manifest.softTokenBudget, status: "cancelled" };
    return { ...result, decisionHash: hash(result) };
  }
  let finalSoftTokenBudget = manifest.softTokenBudget;
  let finalSelectedIds = [...manifest.selectedIds];
  if (manifest.relationshipBlocked) {
    const error = new Error("Required Memory relationship context cannot fit within the hard Context limits; cancel and create a smaller Context request");
    error.code = "MEMORY_RELATIONSHIP_HARD_LIMIT";
    throw error;
  }
  if (action === "increase-budget") {
    finalSoftTokenBudget = Number(requestedSoftTokenBudget);
    if (!Number.isInteger(finalSoftTokenBudget) || finalSoftTokenBudget <= manifest.softTokenBudget || finalSoftTokenBudget > manifest.hardTokenLimit) {
      throw new Error("Requested Memory budget must increase within the hard limit");
    }
    for (const memoryId of manifest.baseCandidateIds || manifest.candidateIds) {
      if (finalSelectedIds.includes(memoryId)) continue;
      const tokens = Number(manifest.tokenEstimates[memoryId] || 0);
      const currentTokens = finalSelectedIds.reduce((sum, id) => sum + Number(manifest.tokenEstimates[id] || 0), 0);
      if (finalSelectedIds.length < manifest.maxItems && currentTokens + tokens <= finalSoftTokenBudget) finalSelectedIds.push(memoryId);
    }
  } else if (action === "include-selected") {
    const eligible = new Set(manifest.candidateIds);
    for (const memoryId of [...new Set(requestedMemoryIds)]) {
      if (!eligible.has(memoryId)) throw new Error("Requested Memory is not a Manifest candidate");
      if (!finalSelectedIds.includes(memoryId)) finalSelectedIds.push(memoryId);
    }
  } else if (action !== "use-bounded") {
    throw new Error("Unsupported Memory Manifest decision");
  }
  const expanded = expandRequiredSelection(finalSelectedIds, manifest.candidateIds, manifest.relationshipEdges || []);
  finalSelectedIds = expanded.selectedIds;
  const requiredRelatedIds = expanded.requiredRelatedIds;
  if (finalSelectedIds.length > manifest.maxItems) throw new Error("Final Memory selection exceeds the item limit");
  const finalSelectedTokens = finalSelectedIds.reduce((sum, id) => sum + Number(manifest.tokenEstimates[id] || 0), 0);
  if (finalSelectedTokens > manifest.hardTokenLimit) throw new Error("Final Memory selection exceeds the hard Context limit");
  const relationshipReviewApproved = action === "use-bounded" && requiredRelatedIds.length > 0;
  if (action !== "include-selected" && !relationshipReviewApproved && finalSelectedTokens > finalSoftTokenBudget) {
    throw new Error("Final Memory selection exceeds the approved soft budget");
  }
  const result = { action, finalSelectedIds, finalSelectedTokens, finalSoftTokenBudget, status: "approved" };
  return { ...result, decisionHash: hash(result) };
}
