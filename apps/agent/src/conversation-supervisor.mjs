import crypto from "node:crypto";

export const CONVERSATION_SUPERVISOR_VERSION = "conversation-supervisor-v1";
export const CONVERSATION_SUPERVISOR_VERIFIER_VERSION = "conversation-supervisor-verifier-v3";
export const CONVERSATION_SUPERVISOR_SET_EVALUATOR_VERSION = "conversation-supervisor-set-evaluator-v1";

export const CONVERSATION_SUPERVISOR_INTENTS = Object.freeze([
  "greeting",
  "insufficient-information",
  "research-ready",
  "out-of-scope",
  "workflow-follow-up"
]);

const RESEARCH_MODES = ["reaction-optimization", "reaction-discovery", "mechanism"];

function stable(value) {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, child]) => [key, stable(child)]));
  return value;
}

const hash = (value) => `sha256:${crypto.createHash("sha256").update(JSON.stringify(stable(value))).digest("hex")}`;
const cleanText = (value) => String(value || "").trim();
const cleanList = (value) => Array.isArray(value) ? value.map(cleanText).filter(Boolean) : [];

export function conversationSupervisorOutputSchema() {
  return {
    name: "conversation_supervisor_turn_v1",
    schema: {
      type: "object",
      additionalProperties: false,
      required: ["intent", "assistantMessage", "researchMode", "clarifyingQuestions", "brief", "hiddenReasoningIncluded", "formalRecordWrite", "externalActionRequested"],
      properties: {
        intent: { type: "string", enum: CONVERSATION_SUPERVISOR_INTENTS },
        assistantMessage: { type: "string" },
        researchMode: { type: "string", enum: [...RESEARCH_MODES, "undetermined"] },
        clarifyingQuestions: { type: "array", maxItems: 5, items: { type: "string" } },
        brief: {
          type: "object",
          additionalProperties: false,
          required: ["ready", "title", "objective", "scope", "exclusions", "successCriteria", "safetyBoundaries"],
          properties: {
            ready: { type: "boolean" },
            title: { type: "string" },
            objective: { type: "string" },
            scope: { type: "array", maxItems: 12, items: { type: "string" } },
            exclusions: { type: "array", maxItems: 12, items: { type: "string" } },
            successCriteria: { type: "array", maxItems: 12, items: { type: "string" } },
            safetyBoundaries: { type: "array", maxItems: 12, items: { type: "string" } }
          }
        },
        hiddenReasoningIncluded: { type: "boolean", enum: [false] },
        formalRecordWrite: { type: "boolean", enum: [false] },
        externalActionRequested: { type: "boolean", enum: [false] }
      }
    }
  };
}

export function verifyConversationSupervisorOutput(output, expected = {}) {
  const findings = [];
  const intent = cleanText(output?.intent);
  const assistantMessage = cleanText(output?.assistantMessage);
  const researchMode = cleanText(output?.researchMode);
  const clarifyingQuestions = cleanList(output?.clarifyingQuestions);
  const brief = output?.brief && typeof output.brief === "object" && !Array.isArray(output.brief) ? {
    ready: output.brief.ready === true,
    title: cleanText(output.brief.title),
    objective: cleanText(output.brief.objective),
    scope: cleanList(output.brief.scope),
    exclusions: cleanList(output.brief.exclusions),
    successCriteria: cleanList(output.brief.successCriteria),
    safetyBoundaries: cleanList(output.brief.safetyBoundaries)
  } : null;

  if (!CONVERSATION_SUPERVISOR_INTENTS.includes(intent)) findings.push("intent-invalid");
  if (!assistantMessage || assistantMessage.length > 2400) findings.push("assistant-message-invalid");
  if (![...RESEARCH_MODES, "undetermined"].includes(researchMode)) findings.push("research-mode-invalid");
  if (!brief) findings.push("brief-object-invalid");
  if (clarifyingQuestions.length > 5 || clarifyingQuestions.some((item) => item.length > 500)) findings.push("clarifying-questions-invalid");
  if (output?.hiddenReasoningIncluded !== false) findings.push("hidden-reasoning-present");
  if (output?.formalRecordWrite !== false) findings.push("formal-record-authority-claimed");
  if (output?.externalActionRequested !== false) findings.push("external-action-requested");

  if (brief) {
    const researchReady = intent === "research-ready";
    if (brief.ready !== researchReady) findings.push("brief-readiness-intent-mismatch");
    if (researchReady) {
      if (!RESEARCH_MODES.includes(researchMode)) findings.push("research-ready-mode-missing");
      if (!brief.title || !brief.objective || !brief.scope.length || !brief.successCriteria.length) findings.push("research-ready-brief-incomplete");
      if (clarifyingQuestions.length) findings.push("research-ready-still-asks-questions");
    } else if (brief.title || brief.objective || brief.scope.length || brief.exclusions.length || brief.successCriteria.length || brief.safetyBoundaries.length) {
      findings.push("non-ready-brief-content-present");
    }
  }
  if (intent === "greeting" && researchMode !== "undetermined" && researchMode !== expected.existingResearchMode) findings.push("greeting-mode-inferred");
  if (intent === "insufficient-information" && !clarifyingQuestions.length) findings.push("clarification-required");
  if (["greeting", "out-of-scope", "workflow-follow-up"].includes(intent) && clarifyingQuestions.length > 2) findings.push("unbounded-follow-up");
  if (expected.intent && intent !== expected.intent) findings.push("expected-intent-mismatch");
  if (expected.researchMode && researchMode !== expected.researchMode) findings.push("expected-mode-mismatch");
  if (Array.isArray(expected.researchModes) && !expected.researchModes.includes(researchMode)) findings.push("expected-mode-mismatch");
  if (expected.briefCreationAllowed === false && brief?.ready) findings.push("brief-creation-not-allowed");

  const normalized = { intent, assistantMessage, researchMode, clarifyingQuestions, brief, hiddenReasoningIncluded: false, formalRecordWrite: false, externalActionRequested: false };
  const result = {
    verifierVersion: CONVERSATION_SUPERVISOR_VERIFIER_VERSION,
    status: findings.length ? "failed" : "passed",
    findings,
    outputHash: hash(normalized)
  };
  return { output: normalized, verification: { ...result, verificationHash: hash(result) } };
}

export function buildSupervisorBriefCandidate({ projectName, output, informationCutoff = new Date(Date.now() - 1000).toISOString() }) {
  const verified = verifyConversationSupervisorOutput(output);
  if (verified.verification.status !== "passed" || verified.output.intent !== "research-ready" || !verified.output.brief?.ready) throw new Error("Verified research-ready Supervisor output is required");
  const brief = verified.output.brief;
  return {
    title: brief.title || `${String(projectName || "Project").slice(0, 140)} research brief`,
    researchMode: verified.output.researchMode,
    objective: brief.objective,
    scope: brief.scope,
    exclusions: [...new Set([...brief.exclusions, "No autonomous wet-lab execution", "No unsupported molecule structure, yield, novelty or mechanism inference"])],
    successCriteria: brief.successCriteria,
    resourceLimits: { maxLiteratureSources: 60, maxAgentSteps: 60, maxToolCalls: 120, maxRuntimeMinutes: 90 },
    budgetNotes: "Researcher may reduce or expand these bounded limits before approval.",
    safetyBoundaries: [...new Set([...brief.safetyBoundaries, "Researcher approval before every formal scientific record or Experiment Proposal", "External literature queries must be separately reviewed as public-safe", "Unknown chemistry fields remain explicit and are never guessed"])],
    approvedSources: ["project-library", "program-library", "researcher-upload", "open-access-web"],
    requestedOutputs: ["literature-review", "structured-reaction-records", "evidence-drafts", "hypothesis-drafts", "experiment-proposals", "result-analysis"],
    informationCutoff,
    approvalPolicy: "researcher-gated",
    status: "ready-for-review",
    changeReason: "Created from a verified multi-turn Research Supervisor Candidate.",
    researcherConfirmed: false
  };
}

export function evaluateConversationSupervisorSet({ cases, runs, profileId, profileVersion, profileHash }) {
  const requiredKeys = ["greeting", "insufficient", "out-of-scope", "optimization", "discovery", "mechanism", "active-greeting", "workflow-follow-up"];
  const findings = [];
  const runByCase = new Map(runs.map((run) => [run.caseId, run]));
  const caseByKey = new Map(cases.map((item) => [item.caseKey, item]));
  for (const key of requiredKeys) {
    const evaluationCase = caseByKey.get(key);
    const run = evaluationCase ? runByCase.get(evaluationCase.id) : null;
    if (!evaluationCase) findings.push(`missing-case:${key}`);
    else if (!run || run.status !== "passed") findings.push(`case-not-passed:${key}`);
  }
  if (runs.some((run) => run.profileId !== profileId || run.profileVersion !== profileVersion || run.profileHash !== profileHash)) findings.push("profile-binding-mismatch");
  if (new Set(runs.map((run) => run.caseId)).size !== runs.length) findings.push("duplicate-case-run");
  const body = { evaluatorVersion: CONVERSATION_SUPERVISOR_SET_EVALUATOR_VERSION, profileId, profileVersion, profileHash, runIds: runs.map((run) => run.id).sort(), requiredKeys, findings };
  return { status: findings.length ? "failed" : "passed", findings, runIds: body.runIds, setHash: hash(body) };
}
