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
  const tokenEstimate = estimatePromptTokens(definition.prompt);
  if (tokenEstimate > 2000) warnings.push("Prompt exceeds the 2,000-token governance warning");
  if (tokenEstimate < 80) warnings.push("Prompt may be too short to define a stable role boundary");
  if (!definition.allowedActions.length) errors.push("allowedActions must not be empty");
  if (!definition.forbiddenActions.length) errors.push("forbiddenActions must not be empty");
  return { valid: errors.length === 0, errors, warnings, tokenEstimate };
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
      lint
    };
  });
}
