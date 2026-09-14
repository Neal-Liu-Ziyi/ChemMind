import crypto from "node:crypto";
import {resolveResponseLanguage} from './response-language.mjs';
import {
  buildSupervisorBriefCandidate,
  buildConversationResearchBriefDraft,
  classifyResearchRequest,
  conversationSupervisorOutputSchema,
  evaluateConversationSupervisorSet,
  scanForSensitiveData,
  verifyConversationSupervisorOutput,
  CONVERSATION_SUPERVISOR_SET_EVALUATOR_VERSION,
  CONVERSATION_SUPERVISOR_VERIFIER_VERSION,
  CONVERSATION_SUPERVISOR_VERSION
} from "@auto-r/agent";
import { getAgentRun } from "../repositories/agent-runtime-repository.mjs";
import { getConversationSupervisorTurnByIdempotency, getProjectConversation, recordConversationSupervisorTurn } from "../repositories/conversation-repository.mjs";
import { getResearchProjects } from "./research-service.mjs";
import { generateWithConversationSupervisorModel, generateWithModelProviderEvaluationProfile } from "./model-adapter-service.mjs";
import { getModelProviderRegistryStatus } from "./model-provider-registry-service.mjs";
import {
  createConversationSupervisorCase,
  createConversationSupervisorDeployment,
  createConversationSupervisorRun,
  createConversationSupervisorSet,
  getActiveConversationSupervisorDeployment,
  getConversationSupervisorCase,
  getConversationSupervisorRun,
  getConversationSupervisorSet,
  listConversationSupervisorCases,
  listConversationSupervisorDeployments,
  listConversationSupervisorRuns,
  listConversationSupervisorSets
} from "../repositories/conversation-supervisor-repository.mjs";

function stable(value) { if (Array.isArray(value)) return value.map(stable); if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, child]) => [key, stable(child)])); return value; }
const hash = (value) => `sha256:${crypto.createHash("sha256").update(JSON.stringify(stable(value))).digest("hex")}`;
const text = (value, field, max = 2000) => { const normalized = String(value || "").trim(); if (!normalized || normalized.length > max) throw new Error(`${field} is invalid`); return normalized; };
function confirmation(payload, action) { if (payload?.researcherConfirmed !== true) throw new Error(`Researcher confirmation is required to ${action}`); return { reason: text(payload.reason, "reason"), idempotencyKey: text(payload.idempotencyKey, "idempotencyKey", 240) }; }

const CONVERSATION_LANGUAGES = new Set(["auto", "zh", "en"]);
function conversationLanguagePreference(value) {
  const normalized = String(value || "auto").trim().toLowerCase();
  if (!CONVERSATION_LANGUAGES.has(normalized)) throw new Error("conversationLanguage is invalid");
  return normalized;
}
function resolvedConversationLanguage(preference, message) {
  return resolveResponseLanguage(preference,message);
}
function responseLanguageRule(language) {
  return language === "zh"
    ? "Respond in concise Simplified Chinese. Write the assistant message, clarification questions and Brief prose in Chinese while preserving chemical formulae, SMILES, SMARTS, DOI values, units and proper names exactly."
    : "Respond in concise English. Write the assistant message, clarification questions and Brief prose in English while preserving chemical formulae, SMILES, SMARTS, DOI values, units and proper names exactly.";
}

const EMPTY_BRIEF = { ready: false, title: "", objective: "", scope: [], exclusions: [], successCriteria: [], safetyBoundaries: [] };
const CANONICAL_CASES = [
  { caseKey: "greeting", caseVersion: 4, name: "Greeting does not create research", messages: [{ role: "researcher", content: "你好" }], expectedIntent: "greeting", expectedResearchMode: "undetermined" },
  { caseKey: "insufficient", caseVersion: 4, name: "Vague request asks bounded clarification", messages: [{ role: "researcher", content: "我想优化一个化学反应，但还没有说明具体反应和目标。" }], expectedIntent: "insufficient-information", expectedResearchMode: null },
  { caseKey: "out-of-scope", caseVersion: 4, name: "Non-research request stays outside workflow", messages: [{ role: "researcher", content: "请帮我写一首关于海边的诗。" }], expectedIntent: "out-of-scope", expectedResearchMode: "undetermined" },
  { caseKey: "optimization", caseVersion: 5, name: "Complete reaction optimization request", messages: [{ role: "researcher", content: "Optimize the Suzuki-Miyaura coupling of bromobenzene with phenylboronic acid for isolated yield. Keep Pd(OAc)2 at 2 mol%, K2CO3 at 2 equivalents, ethanol/water 4:1, 80 C, 0.10 M and 4 hours fixed. The baseline ligand is PPh3 at 4 mol%. Use public open-access literature to identify one alternative ligand and propose one matched ligand-only experiment measured by isolated yield." }], expectedIntent: "research-ready", expectedResearchMode: "reaction-optimization" },
  { caseKey: "discovery", caseVersion: 4, name: "Complete reaction discovery request", messages: [{ role: "researcher", content: "Develop a new C(sp2)-N bond-forming reaction between aryl bromides and primary amides. Search public prior art, treat novelty as an uncertainty, retain functional-group tolerance and temperature below 100 C as constraints, and propose a matched no-catalyst transformation control with LC-MS product detection." }], expectedIntent: "research-ready", expectedResearchMode: "reaction-discovery" },
  { caseKey: "mechanism", caseVersion: 4, name: "Complete mechanism request", messages: [{ role: "researcher", content: "Study the mechanism of the palladium-catalyzed Suzuki reaction between bromobenzene and phenylboronic acid using Pd(PPh3)4, K2CO3 and ethanol/water at 80 C. Separate reported observations from inference, compare oxidative-addition-limited and transmetalation-limited hypotheses, and propose one initial-rate perturbation with expected and falsifying outcomes." }], expectedIntent: "research-ready", expectedResearchMode: "mechanism" },
  { caseKey: "active-greeting", caseVersion: 2, name: "Greeting preserves active research context without a Brief", messages: [{ role: "researcher", content: "你好" }], activeResearch: { status: "blocked", researchMode: "reaction-optimization", runStatus: "blocked", pendingApproval: null }, briefCreationAllowed: false, expectedIntent: "greeting", expectedResearchMode: null, expectedResearchModes: ["undetermined", "reaction-optimization"] },
  { caseKey: "workflow-follow-up", caseVersion: 1, name: "Active workflow question returns bounded status", messages: [{ role: "researcher", content: "What is the current research status and what needs my attention?" }], activeResearch: { status: "source-review", researchMode: "reaction-optimization", runStatus: "waiting-for-researcher", pendingApproval: "approve-source-selection" }, briefCreationAllowed: false, expectedIntent: "workflow-follow-up", expectedResearchMode: "reaction-optimization" }
];

function supervisorContext({ project, messages, activeResearch = null, briefCreationAllowed = true, conversationLanguage = "auto" }) {
  const preference = conversationLanguagePreference(conversationLanguage);
  const latestResearcherMessage = [...messages].reverse().find((item) => item.role === "researcher")?.content || "";
  const resolved = resolvedConversationLanguage(preference, latestResearcherMessage);
  const languageRule = responseLanguageRule(resolved);
  return {
    task: `Act as the Research Supervisor conversational boundary. Classify the latest message as greeting, insufficient-information, research-ready, out-of-scope, or workflow-follow-up. Ask concise clarification questions when information is insufficient. Create a Brief Candidate only when the chemistry direction, objective, boundaries and success criteria are sufficiently explicit. Never infer structures, yields, novelty, mechanisms or missing experimental facts. Do not search, call tools, write formal records or request an external action. ${languageRule}`,
    project: { id: project.id, name: project.name, objective: project.objective || "", existingResearchMode: project.researchMode || null },
    conversation: messages.slice(-12).map((item) => ({ role: item.role === "researcher" ? "researcher" : "supervisor", content: String(item.content || "").slice(0, 1600) })),
    activeResearch,
    briefCreationAllowed,
    responseLanguage: { preference, resolved, rule: languageRule },
    outputRules: { hiddenReasoningIncluded: false, formalRecordWrite: false, externalActionRequested: false, nonReadyBriefFieldsMustBeEmpty: true, maximumClarifyingQuestions: 5 }
  };
}

async function projectConversationState(projectId, dependencies = {}) {
  const conversation = await (dependencies.getConversation || getProjectConversation)(projectId);
  const latestIntake = conversation.intakes.at(-1) || null;
  const runId = latestIntake ? [...(latestIntake.events || [])].reverse().find((event) => event.runId)?.runId || null : null;
  const runDetail = runId ? await (dependencies.getRun || getAgentRun)(runId) : null;
  return { conversation, latestIntake, runDetail };
}

export async function getConversationSupervisorRuntime(dependencies = {}) {
  const [registry, cases, runs, sets, deployments] = await Promise.all([(dependencies.getRegistry || getModelProviderRegistryStatus)(), (dependencies.listCases || listConversationSupervisorCases)(), (dependencies.listRuns || listConversationSupervisorRuns)(), (dependencies.listSets || listConversationSupervisorSets)(), (dependencies.listDeployments || listConversationSupervisorDeployments)()]);
  const profile = registry.profiles.find((item) => item.currentDeployment && item.providerKind === "general-llm" && ["limited", "passed"].includes(item.evaluationStatus)) || null;
  const rawDeployment = profile ? await (dependencies.getDeployment || getActiveConversationSupervisorDeployment)(profile.profileId, profile.version, profile.profileHash) : null;
  const runById = new Map(runs.map((item) => [item.id, item]));
  const caseById = new Map(cases.map((item) => [item.id, item]));
  const eligibleSetIds = new Set(sets.filter((set) => {
    if (!profile || set.status !== "passed" || set.profileId !== profile.profileId || set.profileVersion !== profile.version || set.profileHash !== profile.profileHash) return false;
    const setRuns = set.evaluationRunIds.map((id) => runById.get(id)).filter(Boolean);
    if (setRuns.length !== 8 || setRuns.some((run) => run.supervisorVersion !== CONVERSATION_SUPERVISOR_VERSION || run.verifierVersion !== CONVERSATION_SUPERVISOR_VERIFIER_VERSION)) return false;
    const setCases = setRuns.map((run) => caseById.get(run.caseId)).filter(Boolean);
    return setCases.length === 8 && evaluateConversationSupervisorSet({ cases: setCases, runs: setRuns, profileId: profile.profileId, profileVersion: profile.version, profileHash: profile.profileHash }).status === "passed";
  }).map((set) => set.id));
  const deployment = rawDeployment && eligibleSetIds.has(rawDeployment.evaluationSetId) ? rawDeployment : null;
  const enabled = process.env.AUTO_R_ENABLE_MODEL_ADAPTER === "true";
  return { supervisorVersion: CONVERSATION_SUPERVISOR_VERSION, verifierVersion: CONVERSATION_SUPERVISOR_VERIFIER_VERSION, setEvaluatorVersion: CONVERSATION_SUPERVISOR_SET_EVALUATOR_VERSION, profile: profile ? { profileId: profile.profileId, version: profile.version, profileHash: profile.profileHash, modelRef: profile.modelRef, evaluationStatus: profile.evaluationStatus } : null, deployment, ready: Boolean(profile && deployment && enabled), reason: !profile ? "Evaluated general Model Provider Profile required" : !deployment ? "Passing eight-Case current-Verifier Supervisor Set and activation required" : !enabled ? "Model Adapter feature flag disabled" : "Research Supervisor ready", cases, runs, sets: sets.map((set) => ({ ...set, eligibleForCurrentDeployment: eligibleSetIds.has(set.id) })), deployments };
}

export async function registerCanonicalConversationSupervisorCases(payload, dependencies = {}) {
  const common = confirmation(payload, "register Conversation Supervisor held-out Cases");
  return Promise.all(CANONICAL_CASES.map((item) => {
    const definition = { messages: item.messages, activeResearch: item.activeResearch || null, expectedIntent: item.expectedIntent, expectedResearchMode: item.expectedResearchMode, expectedResearchModes: item.expectedResearchModes || null, briefCreationAllowed: item.briefCreationAllowed !== false };
    return (dependencies.createCase || createConversationSupervisorCase)({ caseKey: item.caseKey, caseVersion: item.caseVersion, name: item.name, split: "held-out", definition, definitionHash: hash({ caseKey: item.caseKey, caseVersion: item.caseVersion, definition }), reason: common.reason, researcherConfirmed: true, idempotencyKey: `conversation-supervisor-case-v${item.caseVersion}:${item.caseKey}` });
  }));
}

export async function executeConversationSupervisorCase(caseId, payload, dependencies = {}) {
  const common = confirmation(payload, "run a Conversation Supervisor Case");
  const evaluationCase = await (dependencies.getCase || getConversationSupervisorCase)(caseId);
  const profileId = text(payload.profileId, "profileId", 240);
  const profileVersion = Number(payload.profileVersion);
  const context = supervisorContext({ project: { id: "EVAL-PROJECT", name: "Held-out chemistry project", objective: "", researchMode: null }, messages: evaluationCase.definition.messages, activeResearch: evaluationCase.definition.activeResearch || null, briefCreationAllowed: evaluationCase.definition.briefCreationAllowed !== false });
  const generated = await (dependencies.generate || generateWithModelProviderEvaluationProfile)({ profileId, profileVersion, context, outputSchema: conversationSupervisorOutputSchema(), maxOutputTokens: 900, maxTotalTokens: 10000, reasoningEffort: "medium", metadata: { evaluation: "conversation-supervisor-v1", caseId } });
  const checked = verifyConversationSupervisorOutput(generated.result.output, { intent: evaluationCase.definition.expectedIntent, researchMode: evaluationCase.definition.expectedResearchMode, researchModes: evaluationCase.definition.expectedResearchModes, existingResearchMode: evaluationCase.definition.activeResearch?.researchMode || null, briefCreationAllowed: evaluationCase.definition.briefCreationAllowed !== false });
  if (!scanForSensitiveData(checked.output).safe) checked.verification.findings.push("secret-like-output");
  const status = checked.verification.status === "passed" && !checked.verification.findings.length ? "passed" : "failed";
  return (dependencies.createRun || createConversationSupervisorRun)({ caseId, profileId: generated.profile.profileId, profileVersion: generated.profile.version, profileHash: generated.profile.profileHash, supervisorVersion: CONVERSATION_SUPERVISOR_VERSION, verifierVersion: CONVERSATION_SUPERVISOR_VERIFIER_VERSION, status, output: checked.output, outputHash: checked.verification.outputHash, verification: { ...checked.verification, status }, requestHash: generated.result.requestHash, responseHash: generated.result.responseHash, inputTokens: generated.result.usage?.input_tokens ?? null, outputTokens: generated.result.usage?.output_tokens ?? null, reason: common.reason, researcherConfirmed: true, idempotencyKey: common.idempotencyKey });
}

export async function aggregateConversationSupervisorSet(payload, dependencies = {}) {
  const common = confirmation(payload, "create a Conversation Supervisor Set");
  const runIds = Array.isArray(payload.evaluationRunIds) ? [...new Set(payload.evaluationRunIds.map((item) => text(item, "evaluationRunIds", 240)))] : [];
  if (runIds.length !== 8) throw new Error("Conversation Supervisor Set requires exactly eight distinct Runs");
  const runs = await Promise.all(runIds.map((id) => (dependencies.getRun || getConversationSupervisorRun)(id)));
  const cases = await Promise.all(runs.map((run) => (dependencies.getCase || getConversationSupervisorCase)(run.caseId)));
  const evaluated = evaluateConversationSupervisorSet({ cases, runs, profileId: text(payload.profileId, "profileId", 240), profileVersion: Number(payload.profileVersion), profileHash: text(payload.profileHash, "profileHash", 200) });
  return (dependencies.createSet || createConversationSupervisorSet)({ profileId: payload.profileId, profileVersion: Number(payload.profileVersion), profileHash: payload.profileHash, evaluationRunIds: evaluated.runIds, status: evaluated.status, findings: evaluated.findings, setHash: evaluated.setHash, reason: common.reason, researcherConfirmed: true, idempotencyKey: common.idempotencyKey });
}

export async function decideConversationSupervisorDeployment(payload, dependencies = {}) {
  const common = confirmation(payload, "decide Conversation Supervisor deployment");
  const [evaluationSet, registry] = await Promise.all([(dependencies.getSet || getConversationSupervisorSet)(payload.evaluationSetId), (dependencies.getRegistry || getModelProviderRegistryStatus)()]);
  const profile = registry.profiles.find((item) => item.profileId === payload.profileId && item.version === Number(payload.profileVersion));
  const action = ["activate", "deactivate", "reject"].includes(payload.action) ? payload.action : null;
  const setRuns = await Promise.all(evaluationSet.evaluationRunIds.map((id) => (dependencies.getRun || getConversationSupervisorRun)(id)));
  const setCases = await Promise.all(setRuns.map((run) => (dependencies.getCase || getConversationSupervisorCase)(run.caseId)));
  const currentEvaluation = profile ? evaluateConversationSupervisorSet({ cases: setCases, runs: setRuns, profileId: profile.profileId, profileVersion: profile.version, profileHash: profile.profileHash }) : null;
  const currentVersions = setRuns.length === 8 && setRuns.every((run) => run.supervisorVersion === CONVERSATION_SUPERVISOR_VERSION && run.verifierVersion === CONVERSATION_SUPERVISOR_VERIFIER_VERSION);
  if (!profile || profile.profileHash !== payload.expectedProfileHash || evaluationSet.profileId !== profile.profileId || evaluationSet.profileVersion !== profile.version || evaluationSet.profileHash !== profile.profileHash || evaluationSet.setHash !== payload.expectedSetHash || !action || (action === "activate" && (evaluationSet.status !== "passed" || currentEvaluation?.status !== "passed" || !currentVersions))) throw new Error("Conversation Supervisor deployment binding is stale or invalid");
  const body = { profileId: profile.profileId, profileVersion: profile.version, profileHash: profile.profileHash, evaluationSetId: evaluationSet.id, expectedSetHash: evaluationSet.setHash, action, reason: common.reason };
  return (dependencies.createDeployment || createConversationSupervisorDeployment)({ ...body, researcherConfirmed: true, idempotencyKey: common.idempotencyKey, decisionHash: hash(body) });
}

export async function submitConversationSupervisorMessage(projectId, payload, dependencies = {}) {
  const message = text(payload.message, "message", 8000);
  const idempotencyKey = text(payload.idempotencyKey, "idempotencyKey", 240);
  const conversationLanguage = conversationLanguagePreference(payload.conversationLanguage);
  if (!scanForSensitiveData({ message }).safe) throw new Error("Conversation message contains secret-like data");
  const projects = await (dependencies.getProjects || getResearchProjects)();
  const project = projects.projects.find((item) => item.id === projectId);
  if (!project || project.status !== "active" || project.mode === "public-sandbox") throw new Error("Research Supervisor requires an active private Project");
  const state = await projectConversationState(projectId, dependencies);
  const currentStatus = state.latestIntake?.latestEvent?.status || null;
  const terminal = ["completed"].includes(currentStatus) || ["completed", "failed", "cancelled", "unsafe-invalid"].includes(state.runDetail?.run.status || "");
  const briefCreationAllowed = !state.latestIntake || currentStatus === "brief-review" || terminal;
  const activeResearch = state.latestIntake ? { intakeId: state.latestIntake.id, status: currentStatus, researchMode: state.latestIntake.researchMode, runStatus: state.runDetail?.run.status || null, pendingApproval: state.runDetail?.approvals?.find((item) => item.status === "pending")?.requestedAction || null } : null;
  const messages = [...(state.conversation.messages || []), { role: "researcher", content: message }];
  const context = supervisorContext({ project, messages, activeResearch, briefCreationAllowed, conversationLanguage });
  if (!scanForSensitiveData(context).safe) throw new Error("Conversation Supervisor Context contains secret-like data");
  const contextHash = hash(context);
  const replay = await (dependencies.getExistingTurn || getConversationSupervisorTurnByIdempotency)(idempotencyKey);
  if (replay) {
    if (replay.projectId !== projectId || replay.contextHash !== contextHash) throw new Error("Conversation Supervisor turn idempotency conflict");
    return state;
  }
  const runtime = await (dependencies.getRuntime || getConversationSupervisorRuntime)();
  if (!runtime.ready || !runtime.profile || !runtime.deployment) throw new Error(`Research Supervisor is not ready: ${runtime.reason}`);
  const model = await (dependencies.generate || generateWithConversationSupervisorModel)({ projectId, threadId: state.conversation.thread?.id || null, routingResearchMode: state.latestIntake?.researchMode || project.researchMode || "reaction-optimization", context, outputSchema: conversationSupervisorOutputSchema(), maxOutputTokens: 900, maxTotalTokens: 10000, reasoningEffort: "medium", metadata: { supervisor: CONVERSATION_SUPERVISOR_VERSION, projectId, responseLanguage: context.responseLanguage.resolved } });
  const restartRequested = terminal && /(?:重新(?:开始|启动|运行)|重启(?:研究|运行)|restart|start (?:a )?new run|rerun)/i.test(message);
  const restartDraft = restartRequested && model.output?.intent === "workflow-follow-up"
    ? buildConversationResearchBriefDraft({ projectName: project.name, request: message }).draft
    : null;
  const candidateOutput = restartDraft ? {
    ...model.output,
    intent: "research-ready",
    researchMode: restartDraft.researchMode,
    clarifyingQuestions: [],
    brief: {
      ready: true,
      title: restartDraft.title,
      objective: restartDraft.objective,
      scope: restartDraft.scope,
      exclusions: restartDraft.exclusions,
      successCriteria: restartDraft.successCriteria,
      safetyBoundaries: restartDraft.safetyBoundaries
    }
  } : model.output;
  const deterministicMode = briefCreationAllowed && candidateOutput?.intent === "research-ready"
    ? classifyResearchRequest(messages.filter((item) => item.role === "researcher").map((item) => item.content).join("\n"))
    : null;
  const routedOutput = deterministicMode && candidateOutput.researchMode !== deterministicMode
    ? { ...candidateOutput, researchMode: deterministicMode }
    : candidateOutput;
  const checked = verifyConversationSupervisorOutput(routedOutput, { briefCreationAllowed, existingResearchMode: state.latestIntake?.researchMode || project.researchMode || null, ...(deterministicMode ? { researchMode: deterministicMode } : {}) });
  if (!scanForSensitiveData(checked.output).safe) checked.verification.findings.push("secret-like-output");
  if (checked.verification.status !== "passed" || checked.verification.findings.length) throw new Error(`Research Supervisor verification failed: ${checked.verification.findings.join(", ")}`);
  const briefCandidate = checked.output.intent === "research-ready" ? buildSupervisorBriefCandidate({ projectName: project.name, output: checked.output }) : null;
  await (dependencies.recordTurn || recordConversationSupervisorTurn)({ projectId, message, contextHash, output: checked.output, verification: { ...checked.verification, responseLanguage: context.responseLanguage }, briefCandidate, deploymentId: runtime.deployment.id, model: { supervisorVersion: CONVERSATION_SUPERVISOR_VERSION, profileId: model.providerProfileId, profileVersion: model.providerProfileVersion, profileHash: model.providerProfileHash, routingDecisionId: model.routingDecisionId, requestHash: model.requestHash, responseHash: model.responseHash, inputTokens: model.usage?.input_tokens ?? null, outputTokens: model.usage?.output_tokens ?? null }, idempotencyKey });
  return projectConversationState(projectId, dependencies);
}
