import crypto from "node:crypto";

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
    Number(right.importance || 0) - Number(left.importance || 0)
    || Number(right.confidence || 0) - Number(left.confidence || 0)
    || String(right.createdAt || "").localeCompare(String(left.createdAt || ""))
    || left.id.localeCompare(right.id));
}

export function planMemorySelection({ candidates, softTokenBudget, hardTokenLimit, maxItems = 20 }) {
  if (!Number.isInteger(softTokenBudget) || !Number.isInteger(hardTokenLimit)
      || softTokenBudget < 128 || hardTokenLimit < softTokenBudget) {
    throw new Error("Memory token budgets are invalid");
  }
  if (!Number.isInteger(maxItems) || maxItems < 1 || maxItems > 100) throw new Error("Memory maxItems is invalid");
  const ordered = orderedCandidates(candidates);
  const tokenEstimates = Object.fromEntries(ordered.map((memory) => [memory.id, estimateMemoryTokens(memory)]));
  const selectedIds = [];
  const overflowIds = [];
  const excluded = [];
  let selectedTokens = 0;
  for (const memory of ordered) {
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
  const result = {
    status: overflowIds.length ? "awaiting-researcher" : "ready",
    candidateIds: ordered.map((memory) => memory.id),
    selectedIds,
    overflowIds,
    excluded,
    tokenEstimates,
    selectedTokens,
    softTokenBudget,
    hardTokenLimit,
    maxItems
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
  if (action === "increase-budget") {
    finalSoftTokenBudget = Number(requestedSoftTokenBudget);
    if (!Number.isInteger(finalSoftTokenBudget) || finalSoftTokenBudget <= manifest.softTokenBudget || finalSoftTokenBudget > manifest.hardTokenLimit) {
      throw new Error("Requested Memory budget must increase within the hard limit");
    }
    for (const memoryId of manifest.candidateIds) {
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
  if (finalSelectedIds.length > manifest.maxItems) throw new Error("Final Memory selection exceeds the item limit");
  const finalSelectedTokens = finalSelectedIds.reduce((sum, id) => sum + Number(manifest.tokenEstimates[id] || 0), 0);
  if (finalSelectedTokens > manifest.hardTokenLimit) throw new Error("Final Memory selection exceeds the hard Context limit");
  if (action !== "include-selected" && finalSelectedTokens > finalSoftTokenBudget) throw new Error("Final Memory selection exceeds the approved soft budget");
  const result = { action, finalSelectedIds, finalSelectedTokens, finalSoftTokenBudget, status: "approved" };
  return { ...result, decisionHash: hash(result) };
}
