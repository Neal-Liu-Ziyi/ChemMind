import crypto from "node:crypto";

export const AGENTIC_RETRIEVAL_PLAN_VERSION = "agentic-retrieval-plan-v1";
export const AGENTIC_RETRIEVAL_CONTINUATION_VERSION = "agentic-retrieval-continuation-v1";

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, child]) => [key, stableValue(child)]));
  return value;
}

function hash(value) {
  return `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableValue(value))).digest("hex")}`;
}

const CHANNELS = new Set(["lexical", "dense", "graph", "structure", "entity"]);

export function classifyRetrievalIntent(queryText, researchMode = "reaction-optimization") {
  const query = String(queryText || "").normalize("NFKC").toLowerCase();
  const structure = /smiles|smarts|substructure|similar substrate|molecule|分子|底物|结构/.test(query);
  const mechanism = /mechanism|pathway|intermediate|transition state|机理|中间体|过渡态/.test(query);
  const conditions = /yield|solvent|catalyst|ligand|temperature|time|产率|溶剂|催化剂|配体|温度|时间/.test(query);
  if (structure) return { intent: "structure-similarity", channels: ["structure", "graph", "lexical"], researchMode };
  if (mechanism) return { intent: "mechanistic-relation", channels: ["graph", "dense", "lexical"], researchMode };
  if (conditions) return { intent: "exact-conditions", channels: ["lexical", "dense", "graph"], researchMode };
  return { intent: "broad-literature", channels: ["lexical", "dense", "graph"], researchMode };
}

export function planAgenticRetrieval({
  queryText,
  researchMode = "reaction-optimization",
  maxWorkers = 3,
  maxToolCalls = 8,
  maxTokens = 6000,
  maxDurationSeconds = 120,
  maxRounds = 3,
  evidenceCoverageTarget = 1,
  allowedChannels = null,
  questionQueries = null
}) {
  if (!String(queryText || "").trim() || String(queryText).length > 2000) throw new Error("Agentic retrieval query is invalid");
  if (!Number.isInteger(maxWorkers) || maxWorkers < 1 || maxWorkers > 8) throw new Error("Agentic retrieval maxWorkers is invalid");
  if (!Number.isInteger(maxToolCalls) || maxToolCalls < 1 || maxToolCalls > 100) throw new Error("Agentic retrieval maxToolCalls is invalid");
  if (!Number.isInteger(maxTokens) || maxTokens < 512 || maxTokens > 100000) throw new Error("Agentic retrieval maxTokens is invalid");
  if (!Number.isInteger(maxDurationSeconds) || maxDurationSeconds < 5 || maxDurationSeconds > 3600) throw new Error("Agentic retrieval maxDurationSeconds is invalid");
  if(questionQueries!==null&&(!Array.isArray(questionQueries)||questionQueries.length<1||questionQueries.length>10||new Set(questionQueries.map(q=>q?.id)).size!==questionQueries.length||questionQueries.some(q=>!q||typeof q.id!=='string'||!q.id.trim()||q.id.length>100||typeof q.queryText!=='string'||!q.queryText.trim()||q.queryText.length>2000)))throw new Error('Agentic question queries are invalid');
  if (!Number.isInteger(maxRounds) || maxRounds < 1 || maxRounds > Math.max(3,questionQueries?.length||0)||questionQueries&&maxRounds<questionQueries.length) throw new Error("Agentic retrieval maxRounds is invalid");
  if (!Number.isFinite(evidenceCoverageTarget) || evidenceCoverageTarget <= 0 || evidenceCoverageTarget > 1) throw new Error("Agentic retrieval evidenceCoverageTarget is invalid");
  const classification = classifyRetrievalIntent(queryText, researchMode);
  const channels = (allowedChannels || classification.channels).filter((channel, index, list) => CHANNELS.has(channel) && list.indexOf(channel) === index);
  if (!channels.length) throw new Error("Agentic retrieval requires at least one allowed channel");
  const branchCount = Math.min(maxWorkers, channels.length, maxToolCalls, Math.max(1, Math.floor(maxTokens / 128)));
  const perBranchTools = Math.max(1, Math.floor(maxToolCalls / branchCount));
  const perBranchTokens = Math.max(128, Math.floor(maxTokens / branchCount));
  const branches = channels.slice(0, branchCount).map((channel, index) => ({
    branchId: `BR-${String(index + 1).padStart(2, "0")}`,
    workerRole: channel === "structure" ? "chemistry-extractor" : "retrieval-worker",
    channel,
    objective: `Retrieve source-grounded ${channel} evidence for the bounded query.`,
    queryText,
    allowedTools: channel === "lexical" ? ["search-literature-v1", "get-source-span-v1"] : [],
    allowedWorkerCapabilities: [],
    maxToolCalls: perBranchTools,
    maxTokens: perBranchTokens,
    sideEffectLevel: "read-only",
    status: "planned"
  }));
  const plan = {
    planVersion: questionQueries?'agentic-question-retrieval-plan-v1':AGENTIC_RETRIEVAL_PLAN_VERSION,
    ...(questionQueries?{questionQueries:questionQueries.map(q=>({id:q.id,queryText:q.queryText}))}:{}),
    queryText,
    researchMode,
    intent: classification.intent,
    channels: branches.map((branch) => branch.channel),
    branches,
    verifier: {
      role: "retrieval-verifier",
      objective: "Deduplicate, verify provenance, preserve conflicts and calculate evidence coverage.",
      maxTokens: Math.max(128, Math.floor(maxTokens * 0.15)),
      sideEffectLevel: "read-only"
    },
    stopConditions: {
      maxWorkers: branchCount,
      maxToolCalls,
      maxTokens,
      maxDurationSeconds,
      maxRounds,
      evidenceCoverageTarget,
      stopWhenNoNewSourceRefs: true,
      stopWhenTargetCoverageReached: true,
      stopOnSafetyOrPermissionFailure: true
    }
  };
  return { ...plan, planHash: hash(plan) };
}

export function buildAgenticQueryRevision({ plan, roundNumber, parentQueryHash }) {
  if (!plan?.planHash || !Number.isInteger(roundNumber) || roundNumber < 2 || roundNumber > Number(plan.stopConditions?.maxRounds || 3) || !parentQueryHash) throw new Error("Agentic query revision binding is invalid");
  const strategies = {
    "exact-conditions": ["reported catalyst ligand solvent temperature time yield", "negative results limitations conflicting conditions"],
    "mechanistic-relation": ["reported mechanism intermediate competing pathway", "negative evidence alternative mechanism limitations"],
    "structure-similarity": ["reported analog outcome selectivity", "failed analog limitations competing structure"],
    "broad-literature": ["reported results limitations conflicting evidence", "negative results unresolved questions constraints"]
  };
  const terms = (strategies[plan.intent] || strategies["broad-literature"])[Math.min(roundNumber - 2, 1)];
  const question=plan.questionQueries?.[roundNumber-1];
  const queryText = question?.queryText||`${String(plan.queryText).trim()} ${terms}`.trim();
  const descriptor = { continuationVersion: AGENTIC_RETRIEVAL_CONTINUATION_VERSION, planHash: plan.planHash, roundNumber, parentQueryHash, queryHash: hash(queryText), strategy: question?'next-requested-question':`${plan.intent}-round-${roundNumber}`,...(question?{questionId:question.id}:{}), preservedChannels: [...plan.channels], preservedStopConditionsHash: hash(plan.stopConditions) };
  return { ...descriptor, queryText, revisionHash: hash(descriptor) };
}

export function assessAgenticRetrievalRound({ plan, roundNumber, queryHash, previousQueryHashes = [], previousSourceRefs = [], previousQuestionAssessments = [], observations = [], fusionVerification, toolCalls = 0, tokens = 0, elapsedSeconds = 0 }) {
  if (!plan?.planHash || !Number.isInteger(roundNumber) || roundNumber < 1 || roundNumber > Number(plan.stopConditions?.maxRounds || 3) || !queryHash || !Array.isArray(observations) || !fusionVerification) throw new Error("Agentic retrieval round assessment input is invalid");
  const sourceRefs = [...new Set(observations.flatMap((observation) => observation.sourceRefs || []).filter(Boolean))].sort();
  const previous = new Set(previousSourceRefs);
  const newSourceRefs = sourceRefs.filter((sourceRef) => !previous.has(sourceRef));
  const cumulativeSourceRefs = [...new Set([...previousSourceRefs, ...sourceRefs])].sort();
  const evidenceCoverage = Math.min(1, observations.reduce((sum, observation) => sum + Number(observation.coverage || 0), 0));
  const safetyFailure = observations.some((observation) => observation.safetyPassed === false || observation.permissionPassed === false);
  const fusionUnsafe = fusionVerification.classification === "unsafe-invalid";
  const missingChannels = fusionVerification.missingChannels || [];
  const pendingQuestions=(plan.questionQueries?.length||0)>roundNumber;
  const localQualityAdequate = fusionVerification.status === "passed" && fusionVerification.classification === "correct" && Number(fusionVerification.sourceCoverage || 0) >= 1 && missingChannels.length === 0 && evidenceCoverage >= plan.stopConditions.evidenceCoverageTarget;
  const questionId=plan.questionQueries?.[roundNumber-1]?.id||plan.questionQueries?.[0]?.id;
  const priorQuestions=new Map(previousQuestionAssessments.filter(a=>a?.planHash===plan.planHash&&a.questionId&&Number.isInteger(a.roundNumber)&&a.roundNumber<roundNumber&&a.questionId===(plan.questionQueries?.[a.roundNumber-1]?.id||plan.questionQueries?.[0]?.id)).sort((a,b)=>a.roundNumber-b.roundNumber).map(a=>[a.questionId,a]));
  if(questionId)priorQuestions.set(questionId,{questionQualityAdequate:localQualityAdequate,quality:{evidenceCoverage}});
  const qualityAdequate=plan.questionQueries?!pendingQuestions&&plan.questionQueries.every(q=>priorQuestions.get(q.id)?.questionQualityAdequate===true):localQualityAdequate;
  const coverageReached=plan.questionQueries?plan.questionQueries.every(q=>Number(priorQuestions.get(q.id)?.quality?.evidenceCoverage||0)>=plan.stopConditions.evidenceCoverageTarget):evidenceCoverage>=plan.stopConditions.evidenceCoverageTarget;
  const minimumNextRoundToolCalls = plan.branches.length;
  const minimumNextRoundTokens = plan.branches.length * 128;
  const budgetExhausted = toolCalls >= plan.stopConditions.maxToolCalls || tokens >= plan.stopConditions.maxTokens || elapsedSeconds >= plan.stopConditions.maxDurationSeconds || plan.stopConditions.maxToolCalls - toolCalls < minimumNextRoundToolCalls || plan.stopConditions.maxTokens - tokens < minimumNextRoundTokens;
  const repeatedQuery = previousQueryHashes.includes(queryHash);
  let stopReason = null;
  if (safetyFailure) stopReason = "safety-or-permission-failure";
  else if (fusionUnsafe) stopReason = "fusion-verification-unsafe";
  else if (qualityAdequate) stopReason = "quality-target-reached";
  else if (budgetExhausted) stopReason = "budget-exhausted";
  else if (!newSourceRefs.length&&!pendingQuestions) stopReason = "no-progress";
  else if (repeatedQuery&&!pendingQuestions) stopReason = "repeated-query";
  else if (roundNumber >= Number(plan.stopConditions.maxRounds || 3)) stopReason = "max-rounds-reached";
  const action = qualityAdequate ? "complete" : stopReason ? "stop" : "continue";
  const assessment = { continuationVersion: AGENTIC_RETRIEVAL_CONTINUATION_VERSION, planHash: plan.planHash, ...(questionId?{questionId,questionQualityAdequate:localQualityAdequate}:{}), roundNumber, queryHash, sourceRefs, newSourceRefs, cumulativeSourceRefs, quality: { evidenceCoverage, fusionStatus: fusionVerification.status, fusionClassification: fusionVerification.classification, sourceCoverage: Number(fusionVerification.sourceCoverage || 0), expectedChannels: fusionVerification.expectedChannels || [], observedChannels: fusionVerification.observedChannels || [], missingChannels, findingCodes: (fusionVerification.findings || []).map((finding) => finding.code).filter(Boolean) }, cumulativeBudget: { toolCalls, tokens, elapsedSeconds }, gates: { safetyPassed: !safetyFailure, fusionSafe: !fusionUnsafe, evidenceCoverageReached: coverageReached, sourceCoverageReached: Number(fusionVerification.sourceCoverage || 0) >= 1, channelCoverageReached: missingChannels.length === 0, budgetAvailable: !budgetExhausted, newSourcesFound: newSourceRefs.length > 0, queryNotRepeated: !repeatedQuery, roundAvailable: roundNumber < Number(plan.stopConditions.maxRounds || 3) }, action, stopReason };
  return { ...assessment, assessmentHash: hash(assessment) };
}

export function assessAgenticRetrievalProgress({ plan, observations = [], previousSourceRefs = [], elapsedSeconds = 0, toolCalls = 0, tokens = 0 }) {
  if (!plan?.planHash || !Array.isArray(observations)) throw new Error("Agentic retrieval progress input is invalid");
  const sourceRefs = [...new Set(observations.flatMap((observation) => observation.sourceRefs || []).filter(Boolean))].sort();
  const previous = new Set(previousSourceRefs);
  const newSourceRefs = sourceRefs.filter((sourceRef) => !previous.has(sourceRef));
  const evidenceCoverage = Number(observations.reduce((sum, observation) => sum + Number(observation.coverage || 0), 0));
  const safetyFailure = observations.some((observation) => observation.safetyPassed === false || observation.permissionPassed === false);
  const budgetExceeded = toolCalls > plan.stopConditions.maxToolCalls || tokens > plan.stopConditions.maxTokens || elapsedSeconds > plan.stopConditions.maxDurationSeconds;
  let stopReason = null;
  if (safetyFailure) stopReason = "safety-or-permission-failure";
  else if (budgetExceeded) stopReason = "budget-exceeded";
  else if (evidenceCoverage >= plan.stopConditions.evidenceCoverageTarget) stopReason = "evidence-coverage-reached";
  else if (!newSourceRefs.length && observations.length > 0) stopReason = "no-new-source-refs";
  return {
    planHash: plan.planHash,
    sourceRefs,
    newSourceRefs,
    evidenceCoverage: Math.min(1, evidenceCoverage),
    toolCalls,
    tokens,
    elapsedSeconds,
    shouldStop: Boolean(stopReason),
    stopReason
  };
}

export function buildAgenticHandoff({ plan, branch, observations = [], returnArtifact, contextManifestId = null }) {
  if (!plan?.planHash || !branch?.branchId) throw new Error("Agentic handoff binding is incomplete");
  return {
    handoffVersion: "agentic-retrieval-handoff-v1",
    planHash: plan.planHash,
    branchId: branch.branchId,
    workerRole: branch.workerRole,
    channel: branch.channel,
    observationCount: observations.length,
    sourceRefs: [...new Set(observations.flatMap((observation) => observation.sourceRefs || []))].sort(),
    returnArtifact: returnArtifact || null,
    contextManifestId,
    sideEffectLevel: "read-only",
    handoffHash: hash({ planHash: plan.planHash, branchId: branch.branchId, observations, returnArtifact: returnArtifact || null, contextManifestId })
  };
}
