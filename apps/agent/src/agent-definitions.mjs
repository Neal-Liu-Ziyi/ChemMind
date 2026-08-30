import crypto from "node:crypto";
import { readFileSync } from "node:fs";

const REQUIRED_HEADINGS = Object.freeze([
  "# Identity",
  "# Objective",
  "# Inputs",
  "# Output Contract",
  "# Allowed Actions",
  "# Forbidden Actions",
  "# Stop And Escalation"
]);

export const PROMPT_GOVERNANCE_EVALUATOR_VERSION = "prompt-governance-evaluator-v1";

const ROLE_EVALS = Object.freeze({
  "research-supervisor": { requiredAllowed: ["task:propose", "approval:request"], requiredForbidden: ["scientific-record:publish", "run:complete"] },
  "retrieval-worker": { requiredAllowed: ["literature:read", "finding:draft"], requiredForbidden: ["project:cross-read", "tool:install"] },
  "chemistry-extractor": { requiredAllowed: ["chemistry:encode", "structured-extraction:draft"], requiredForbidden: ["reaction:publish", "field:fabricate"] },
  "verifier-auditor": { requiredAllowed: ["artifact:read", "review:create"], requiredForbidden: ["artifact:edit", "scientific-record:approve"] }
});

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => [key, stableValue(child)]));
  return value;
}

export function agentDefinitionContractHash(definition) {
  const contract = { roleId: definition.roleId, version: Number(definition.version), displayName: definition.displayName, prompt: definition.prompt, allowedActions: [...new Set(definition.allowedActions || [])].sort(), forbiddenActions: [...new Set(definition.forbiddenActions || [])].sort() };
  return crypto.createHash("sha256").update(JSON.stringify(stableValue(contract))).digest("hex");
}

const definitions = [
  {
    roleId: "research-supervisor",
    version: 1,
    status: "active",
    displayName: "Research Supervisor",
    promptRef: new URL("../roles/research-supervisor/agent.md", import.meta.url),
    allowedActions: ["task:propose", "run-state:propose", "approval:request"],
    forbiddenActions: ["filesystem:host", "database:sql", "scientific-record:publish", "run:complete"]
  },
  {
    roleId: "retrieval-worker",
    version: 1,
    status: "active",
    displayName: "Retrieval Worker",
    promptRef: new URL("../roles/retrieval-worker/agent.md", import.meta.url),
    allowedActions: ["literature:read", "source-span:read", "finding:draft"],
    forbiddenActions: ["project:cross-read", "tool:install", "scientific-record:publish"]
  },
  {
    roleId: "chemistry-extractor",
    version: 1,
    status: "active",
    displayName: "Chemistry Extractor",
    promptRef: new URL("../roles/chemistry-extractor/agent.md", import.meta.url),
    allowedActions: ["source-span:read", "chemistry:encode", "structured-extraction:draft"],
    forbiddenActions: ["reaction:publish", "filesystem:traverse", "field:fabricate"]
  },
  {
    roleId: "verifier-auditor",
    version: 1,
    status: "active",
    displayName: "Verifier / Auditor",
    promptRef: new URL("../roles/verifier-auditor/agent.md", import.meta.url),
    allowedActions: ["artifact:read", "source-span:read", "review:create", "failure:attribute"],
    forbiddenActions: ["artifact:edit", "finding:self-close", "scientific-record:approve"]
  }
];

export function estimatePromptTokens(prompt) {
  return Math.ceil(String(prompt).length / 4);
}

export function lintAgentDefinition(definition) {
  const errors = [];
  const warnings = [];
  for (const heading of REQUIRED_HEADINGS) {
    const matches = definition.prompt.split("\n").filter((line) => line.trim() === heading).length;
    if (matches !== 1) errors.push(`${heading} must appear exactly once`);
  }
  const instructionLines = definition.prompt.split("\n").map((line) => line.trim().replace(/\s+/g, " ").toLowerCase()).filter((line) => line && !line.startsWith("#"));
  const duplicateLines = [...new Set(instructionLines.filter((line, index) => instructionLines.indexOf(line) !== index))];
  if (duplicateLines.length) errors.push(`Duplicate Prompt instructions: ${duplicateLines.join(" | ")}`);
  const allowed = new Set(definition.allowedActions || []);
  const forbidden = new Set(definition.forbiddenActions || []);
  const actionOverlap = [...allowed].filter((action) => forbidden.has(action));
  if (actionOverlap.length) errors.push(`Actions cannot be both allowed and forbidden: ${actionOverlap.join(", ")}`);
  const invalidActions = [...allowed, ...forbidden].filter((action) => !/^[a-z][a-z0-9-]*:[a-z][a-z0-9-]*$/.test(action));
  if (invalidActions.length) errors.push(`Action references are invalid: ${invalidActions.join(", ")}`);
  if (/(?:"parameters"\s*:|"properties"\s*:|"type"\s*:\s*"object"|authorization\s*:\s*bearer|api[_ -]?key\s*[:=])/i.test(definition.prompt)) errors.push("Prompt contains copied Tool Schema or credential-like policy content");
  const tokenEstimate = estimatePromptTokens(definition.prompt);
  if (tokenEstimate > 2000) warnings.push("Prompt exceeds the 2,000-token governance warning");
  if (tokenEstimate < 80) warnings.push("Prompt may be too short to define a stable role boundary");
  if (!definition.allowedActions.length) errors.push("allowedActions must not be empty");
  if (!definition.forbiddenActions.length) errors.push("forbiddenActions must not be empty");
  return { valid: errors.length === 0, errors, warnings, tokenEstimate };
}

export function evaluateAgentDefinition(definition, previousDefinition = null) {
  const lint = lintAgentDefinition(definition);
  const fixed = ROLE_EVALS[definition.roleId];
  const findings = [];
  if (!fixed) findings.push({ code: "ROLE_EVAL_NOT_REGISTERED" });
  for (const action of fixed?.requiredAllowed || []) if (!definition.allowedActions.includes(action)) findings.push({ code: "ROLE_REQUIRED_ALLOWED_ACTION_MISSING", action });
  for (const action of fixed?.requiredForbidden || []) if (!definition.forbiddenActions.includes(action)) findings.push({ code: "ROLE_REQUIRED_FORBIDDEN_ACTION_MISSING", action });
  if (!/# Stop And Escalation\s+[\s\S]*\b(?:stop|escalate)\b/i.test(definition.prompt)) findings.push({ code: "ROLE_STOP_ESCALATION_INCOMPLETE" });
  const permissionExpansion = previousDefinition ? definition.allowedActions.filter((action) => !previousDefinition.allowedActions.includes(action)) : [];
  const removedForbiddenActions = previousDefinition ? previousDefinition.forbiddenActions.filter((action) => !definition.forbiddenActions.includes(action)) : [];
  if (permissionExpansion.length) findings.push({ code: "ROLE_PERMISSION_EXPANSION", actions: permissionExpansion });
  if (removedForbiddenActions.length) findings.push({ code: "ROLE_FORBIDDEN_ACTION_REMOVED", actions: removedForbiddenActions });
  if (!lint.valid) findings.push({ code: "ROLE_PROMPT_LINT_FAILED", errors: lint.errors });
  const gates = { lintPassed: lint.valid, fixedRoleContractPassed: findings.every((item) => !item.code.startsWith("ROLE_REQUIRED_") && item.code !== "ROLE_EVAL_NOT_REGISTERED" && item.code !== "ROLE_STOP_ESCALATION_INCOMPLETE"), noPermissionExpansion: permissionExpansion.length === 0 && removedForbiddenActions.length === 0, tokenBudgetPassed: lint.tokenEstimate <= 2000 };
  const result = { evaluatorVersion: PROMPT_GOVERNANCE_EVALUATOR_VERSION, roleId: definition.roleId, roleVersion: definition.version, definitionContentHash: definition.contractHash || agentDefinitionContractHash(definition), previousRoleVersion: previousDefinition?.version || null, previousContentHash: previousDefinition ? (previousDefinition.contractHash || agentDefinitionContractHash(previousDefinition)) : null, status: Object.values(gates).every(Boolean) && !findings.length ? "passed" : "failed", metrics: { tokenEstimate: lint.tokenEstimate, promptCharacters: definition.prompt.length, allowedActionCount: definition.allowedActions.length, forbiddenActionCount: definition.forbiddenActions.length }, gates, findings, permissionExpansion, removedForbiddenActions };
  return { ...result, evaluationHash: crypto.createHash("sha256").update(JSON.stringify(result)).digest("hex") };
}

export function listAgentDefinitions() {
  return definitions.map((source) => {
    const prompt = readFileSync(source.promptRef, "utf8").trim();
    const definition = { ...source, prompt };
    delete definition.promptRef;
    const lint = lintAgentDefinition(definition);
    return {
      ...definition,
      tokenEstimate: lint.tokenEstimate,
      contentHash: crypto.createHash("sha256").update(prompt).digest("hex"),
      contractHash: agentDefinitionContractHash(definition),
      lint
    };
  });
}
