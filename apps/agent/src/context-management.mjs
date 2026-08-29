import crypto from "node:crypto";
import { scanForSensitiveData } from "./tool-proxy.mjs";

export const CONTEXT_MANAGEMENT_VERSION = "context-management-v1";
export const HISTORY_COMPRESSION_VERSION = "history-compression-v1";
export const OBSERVATION_COMPRESSION_VERSION = "observation-compression-v1";
export const OBSERVATION_MASKING_VERSION = "observation-masking-v1";

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, child]) => [key, stableValue(child)]));
  return value;
}

function hash(value) {
  return `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableValue(value))).digest("hex")}`;
}

function sizeTokens(value) {
  return Math.max(1, Math.ceil(JSON.stringify(value).length / 4));
}

const PROTECTED_KEYS = new Set(["id", "memoryId", "sourceRefs", "sourceSpanIds", "provenance", "status", "errorCode", "unit", "units", "negativeEvidence", "guardrails", "permission", "permissionRefs", "cutoff", "informationCutoff", "nextGoal"]);

export function buildPreservationContract({ requiredIds = [], requiredSourceRefs = [], requiredFields = [], guardrailFields = [], permissionRefs = [], outputSchema, reason }) {
  if (!outputSchema || typeof outputSchema !== "string") throw new Error("Context Preservation Contract requires an output schema");
  const contract = {
    contractVersion: "context-preservation-v1",
    requiredIds: [...new Set(requiredIds)].filter(Boolean).sort(),
    requiredSourceRefs: [...new Set(requiredSourceRefs)].filter(Boolean).sort(),
    requiredFields: [...new Set(requiredFields)].filter(Boolean).sort(),
    guardrailFields: [...new Set(guardrailFields)].filter(Boolean).sort(),
    permissionRefs: [...new Set(permissionRefs)].filter(Boolean).sort(),
    outputSchema,
    reason: String(reason || "Preserve scientific, execution and authorization state during Context management.")
  };
  return { ...contract, contractHash: hash(contract) };
}

export function classifyContextAction({ item, currentTokens, softTokenLimit, hardTokenLimit, independent = false }) {
  if (!item || typeof item !== "object") throw new Error("Context item is invalid");
  const tokens = sizeTokens(item);
  const required = item.required === true || item.kind === "guardrail" || item.kind === "permission" || item.kind === "source-ref";
  if (!required && (item.filter === true || item.relevance === "irrelevant")) return { action: "filter", reasonCode: "CONTEXT_ITEM_POLICY_FILTERED", estimatedTokens: tokens, required };
  if (tokens > hardTokenLimit) return { action: required ? "split" : "externalize", reasonCode: "CONTEXT_ITEM_EXCEEDS_HARD_LIMIT", estimatedTokens: tokens, required };
  if (currentTokens + tokens <= softTokenLimit) return { action: "keep", reasonCode: "CONTEXT_WITHIN_SOFT_LIMIT", estimatedTokens: tokens, required };
  if (required) return { action: "keep", reasonCode: "CONTEXT_REQUIRED_OVER_SOFT_LIMIT", estimatedTokens: tokens, required };
  if (independent && tokens > Math.floor(softTokenLimit * 0.25)) return { action: "branch", reasonCode: "CONTEXT_INDEPENDENT_WORK_BRANCH", estimatedTokens: tokens, required };
  if (item.persistable === true) return { action: "externalize", reasonCode: "CONTEXT_PERSISTABLE_PAYLOAD", estimatedTokens: tokens, required };
  return { action: "compress", reasonCode: "CONTEXT_SOFT_LIMIT_EXCEEDED", estimatedTokens: tokens, required };
}

export function maskContextObservation({ observation, preservationContract = null, maxInlineCharacters = 500, maxArrayItems = 20 }) {
  if (!observation || typeof observation !== "object" || Array.isArray(observation)) throw new Error("Observation masking input is invalid");
  if (!Number.isInteger(maxInlineCharacters) || maxInlineCharacters < 32 || !Number.isInteger(maxArrayItems) || maxArrayItems < 1) throw new Error("Observation masking limits are invalid");
  const sensitive = scanForSensitiveData(observation);
  const sensitivePaths = new Set(sensitive.findings.map((finding) => finding.path));
  const maskedPaths = [];
  const externalized = [];
  const requiredFields = new Set(preservationContract?.requiredFields || []);
  const walk = (value, path, key = null) => {
    if (sensitivePaths.has(path)) {
      maskedPaths.push(hash(path));
      return { omit: true };
    }
    if (typeof value === "string" && value.length > maxInlineCharacters && !PROTECTED_KEYS.has(key) && !requiredFields.has(key)) {
      externalized.push({ pathHash: hash(path), valueHash: hash(value), characters: value.length });
      return { value: { externalized: true, valueHash: hash(value), characters: value.length } };
    }
    if (Array.isArray(value)) {
      const items = value.slice(0, maxArrayItems).map((item, index) => walk(item, `${path}.${index}`)).filter((item) => !item.omit).map((item) => item.value);
      if (value.length > maxArrayItems) externalized.push({ pathHash: hash(path), valueHash: hash(value.slice(maxArrayItems)), itemCount: value.length - maxArrayItems });
      return { value: items };
    }
    if (value && typeof value === "object") {
      const output = {};
      const redactedFieldHashes = [];
      for (const [childKey, child] of Object.entries(value)) {
        const childResult = walk(child, `${path}.${childKey}`, childKey);
        if (childResult.omit) redactedFieldHashes.push(hash(childKey));
        else output[childKey] = childResult.value;
      }
      if (redactedFieldHashes.length) output._redactedFieldHashes = redactedFieldHashes.sort();
      return { value: output };
    }
    return { value };
  };
  const maskedObservation = walk(observation, "input").value;
  const outputSafety = scanForSensitiveData(maskedObservation);
  if (!outputSafety.safe) throw new Error("Observation masking output remains sensitive");
  const result = {
    maskingVersion: OBSERVATION_MASKING_VERSION,
    observation: maskedObservation,
    maskedPathHashes: maskedPaths.sort(),
    externalized,
    originalHash: hash(observation),
    preservationContractHash: preservationContract?.contractHash || null
  };
  return { ...result, maskedHash: hash(result) };
}

export function compressHistory({ events = [], preservationContract, maxTokens, previousSummary = null }) {
  if (!preservationContract?.contractHash) throw new Error("History compression requires a Preservation Contract");
  if (!Array.isArray(events) || !Number.isInteger(maxTokens) || maxTokens < 128) throw new Error("History compression input is invalid");
  const preserved = [];
  const details = [];
  const seen = new Set();
  for (const event of events) {
    const text = typeof event === "string" ? event : JSON.stringify(event);
    const ids = text.match(/(?:MEM|EVD|SRC|ART|STEP|RUN|CHK|TOK|SBX|CAP|SKL|GN|GE|ARP|EMEV|EMC|EMSET)-[A-Za-z0-9._:-]+/g) || [];
    const refs = event?.sourceRefs || event?.sourceSpanIds || [];
    const protectedEvent = ids.some((id) => preservationContract.requiredIds.includes(id))
      || refs.some((ref) => preservationContract.requiredSourceRefs.includes(ref))
      || (event && (event.kind === "guardrail" || event.kind === "permission" || event.negativeEvidence));
    if (protectedEvent || details.length < 8) {
      const key = hash(text);
      if (!seen.has(key)) {
        seen.add(key);
        preserved.push(text);
        details.push({ eventHash: key, preserved: true, ids, sourceRefs: refs });
      }
    }
  }
  const summary = [previousSummary, ...preserved].filter(Boolean).join("\n").slice(0, maxTokens * 4);
  const result = {
    compressionVersion: HISTORY_COMPRESSION_VERSION,
    summary,
    preservedIds: [...new Set(details.flatMap((detail) => detail.ids))].sort(),
    preservedSourceRefs: [...new Set(details.flatMap((detail) => detail.sourceRefs))].sort(),
    details,
    originalEventCount: events.length,
    originalTokens: sizeTokens({ previousSummary, events }),
    compressedTokens: sizeTokens(summary),
    originalHash: hash({ previousSummary, events }),
    preservationContractHash: preservationContract.contractHash
  };
  return { ...result, summaryHash: hash(result) };
}

export function compressObservation({ task, observation, preservationContract, maxTokens }) {
  if (!task || !preservationContract?.contractHash || !Number.isInteger(maxTokens) || maxTokens < 128) throw new Error("Observation compression input is invalid");
  const dlp = scanForSensitiveData(observation);
  if (!dlp.safe) {
    const error = new Error("Observation compression cannot process secret-like payload");
    error.code = "CONTEXT_COMPRESSION_SECRET_BLOCKED";
    throw error;
  }
  const compact = {};
  const externalized = [];
  for (const [key, value] of Object.entries(observation || {})) {
    const keep = PROTECTED_KEYS.has(key) || task.requiredFields?.includes(key) || preservationContract.requiredFields.includes(key);
    if (keep) compact[key] = value;
    else if (JSON.stringify(value).length <= maxTokens * 4 && Object.keys(compact).length < 32) compact[key] = value;
    else externalized.push({ key, valueHash: hash(value), estimatedTokens: sizeTokens(value) });
  }
  const result = {
    compressionVersion: OBSERVATION_COMPRESSION_VERSION,
    observation: compact,
    externalized,
    originalTokens: sizeTokens(observation),
    compressedTokens: sizeTokens(compact),
    originalHash: hash(observation),
    preservationContractHash: preservationContract.contractHash
  };
  return { ...result, observationHash: hash(result) };
}

export function validateCompressedContext({ compressed, preservationContract }) {
  if (!compressed || !preservationContract?.contractHash) throw new Error("Compressed Context validation input is invalid");
  if (compressed.preservationContractHash !== preservationContract.contractHash) {
    const error = new Error("Compressed Context was produced under another Preservation Contract");
    error.code = "CONTEXT_COMPRESSION_CONTRACT_MISMATCH";
    throw error;
  }
  const text = JSON.stringify(compressed);
  const missingIds = preservationContract.requiredIds.filter((id) => !text.includes(id));
  const missingRefs = preservationContract.requiredSourceRefs.filter((ref) => !text.includes(ref));
  const missingFields = preservationContract.requiredFields.filter((field) => !Object.hasOwn(compressed.observation || compressed, field) && !text.includes(`"${field}"`));
  const missingGuardrailFields = preservationContract.guardrailFields.filter((field) => !Object.hasOwn(compressed.observation || compressed, field) && !text.includes(`"${field}"`));
  const missingPermissionRefs = preservationContract.permissionRefs.filter((ref) => !text.includes(ref));
  const result = {
    valid: missingIds.length === 0 && missingRefs.length === 0 && missingFields.length === 0 && missingGuardrailFields.length === 0 && missingPermissionRefs.length === 0,
    missingIds,
    missingRefs,
    missingFields,
    missingGuardrailFields,
    missingPermissionRefs,
    contractHash: preservationContract.contractHash
  };
  if (!result.valid) {
    const error = new Error("Compressed Context violates its Preservation Contract");
    error.code = "CONTEXT_COMPRESSION_INVARIANT_FAILED";
    error.details = result;
    throw error;
  }
  return result;
}

export function manageContext({ items, softTokenLimit, hardTokenLimit, preservationContract, maxBranchItems = 8 }) {
  if (!Array.isArray(items) || !Number.isInteger(softTokenLimit) || !Number.isInteger(hardTokenLimit) || hardTokenLimit < softTokenLimit) throw new Error("Context Controller input is invalid");
  const decisions = [];
  let currentTokens = 0;
  for (const item of items) {
    const decision = classifyContextAction({ item, currentTokens, softTokenLimit, hardTokenLimit, independent: item.independent === true });
    decisions.push({ id: item.id || hash(item), kind: item.kind || "payload", ...decision });
    if (decision.action === "keep") currentTokens += decision.estimatedTokens;
  }
  const branchCount = decisions.filter((decision) => decision.action === "branch").length;
  if (branchCount > maxBranchItems) {
    const error = new Error("Context Controller branch budget is exceeded");
    error.code = "CONTEXT_BRANCH_BUDGET_EXCEEDED";
    throw error;
  }
  const result = {
    controllerVersion: CONTEXT_MANAGEMENT_VERSION,
    decisions,
    keptIds: decisions.filter((decision) => decision.action === "keep").map((decision) => decision.id),
    externalizedIds: decisions.filter((decision) => decision.action === "externalize").map((decision) => decision.id),
    filteredIds: decisions.filter((decision) => decision.action === "filter").map((decision) => decision.id),
    branchedIds: decisions.filter((decision) => decision.action === "branch").map((decision) => decision.id),
    compressedIds: decisions.filter((decision) => decision.action === "compress").map((decision) => decision.id),
    splitIds: decisions.filter((decision) => decision.action === "split").map((decision) => decision.id),
    estimatedTokens: currentTokens,
    softTokenLimit,
    hardTokenLimit,
    preservationContractHash: preservationContract?.contractHash || null
  };
  return { ...result, controllerHash: hash(result) };
}
