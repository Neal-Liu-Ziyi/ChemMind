import crypto from "node:crypto";

export const CONVERSATION_INTAKE_VERSION = "conversation-intake-v1";

const MODE_RULES = Object.freeze([
  {
    mode: "mechanism",
    patterns: [/\bmechanis(?:m|tic)\b/i, /\bcatalytic cycle\b/i, /\btransition state\b/i, /\bintermediate\b/i, /机理/u, /机制/u, /过渡态/u, /中间体/u]
  },
  {
    mode: "reaction-optimization",
    patterns: [/\breaction[- ]optimi[sz]ation\b/i, /\boptimi[sz](?:e|ing|ation)\b/i, /\bligand[- ]only\b/i, /反应优化/u, /优化(?:反应|条件|配体)/u]
  },
  {
    mode: "reaction-discovery",
    patterns: [/\bnew reaction\b/i, /\bnovel reaction\b/i, /\bnew transformation\b/i, /\breaction discovery\b/i, /\bmethod development\b/i, /新反应/u, /反应发现/u, /新转化/u, /方法开发/u]
  }
]);

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => [key, stableValue(child)]));
  return value;
}

const hash = (value) => `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableValue(value))).digest("hex")}`;

export function classifyResearchRequest(request) {
  const text = String(request || "").trim();
  if (!text) throw new Error("Research request is required");
  return MODE_RULES.find((rule) => rule.patterns.some((pattern) => pattern.test(text)))?.mode || "reaction-optimization";
}

function modeDefaults(mode) {
  if (mode === "mechanism") return {
    title: "Mechanism study",
    successCriteria: [
      "Separate reported observations from inferred mechanistic claims with exact Source Span provenance",
      "Produce at least one discriminating Experiment Proposal with expected and falsifying outcomes"
    ]
  };
  if (mode === "reaction-discovery") return {
    title: "Reaction discovery",
    successCriteria: [
      "Identify source-grounded precedent, explicit gaps and known constraints without claiming novelty as fact",
      "Produce a bounded new-reaction Hypothesis and researcher-executed Experiment Proposal"
    ]
  };
  return {
    title: "Reaction optimization",
    successCriteria: [
      "Identify source-grounded variables and conditions relevant to the requested reaction outcome",
      "Produce a bounded single-variable Experiment Proposal with rationale and falsifying outcome"
    ]
  };
}

export function buildConversationResearchBriefDraft({ projectName, request, informationCutoff = new Date(Date.now() - 1000).toISOString() }) {
  const objective = String(request || "").trim();
  if (!objective || objective.length > 8000) throw new Error("Research request must contain 1-8000 characters");
  const researchMode = classifyResearchRequest(objective);
  const defaults = modeDefaults(researchMode);
  const draft = {
    title: `${String(projectName || "Project").trim().slice(0, 140)} · ${defaults.title}`,
    researchMode,
    objective,
    scope: [objective],
    exclusions: [
      "No autonomous wet-lab execution",
      "No unsupported molecule structure, yield, novelty or mechanism inference"
    ],
    successCriteria: defaults.successCriteria,
    resourceLimits: { maxLiteratureSources: 60, maxAgentSteps: 60, maxToolCalls: 120, maxRuntimeMinutes: 90 },
    budgetNotes: "Researcher may reduce or expand these bounded limits before approval.",
    safetyBoundaries: [
      "Researcher approval before every formal scientific record or Experiment Proposal",
      "External literature queries must be separately reviewed as public-safe",
      "Unknown chemistry fields remain explicit and are never guessed"
    ],
    approvedSources: ["project-library", "program-library", "researcher-upload", "open-access-web"],
    requestedOutputs: ["literature-review", "structured-reaction-records", "evidence-drafts", "hypothesis-drafts", "experiment-proposals", "result-analysis"],
    informationCutoff,
    approvalPolicy: "researcher-gated",
    status: "ready-for-review",
    changeReason: "Created from the researcher Conversation request for explicit review.",
    researcherConfirmed: false
  };
  const descriptor = { intakeVersion: CONVERSATION_INTAKE_VERSION, draft, hiddenReasoningIncluded: false, modelExecutionUsed: false, externalNetworkUsed: false, scientificAuthority: false };
  return { ...descriptor, draftHash: hash(descriptor) };
}
