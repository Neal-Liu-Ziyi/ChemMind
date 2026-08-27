import { evaluateRetrievalComparison } from "@auto-r/agent";
import { validateRetrievalEvaluationCaseInput } from "@auto-r/contracts/agent";
import { getAgentRun } from "../repositories/agent-runtime-repository.mjs";
import {
  createRetrievalEvaluationCase,
  getRetrievalEvaluationCase,
  listEligibleRetrievalEvaluationRuns,
  listProjectRetrievalEvaluations,
  recordRetrievalEvaluationRun
} from "../repositories/retrieval-evaluation-repository.mjs";

function evaluationSource(detail, projectId) {
  if (detail.run.projectId !== projectId) throw new Error("Evaluation source Run is outside the Project scope");
  if (detail.run.status === "failed") throw new Error("A failed Run cannot be used as a Retrieval Evaluation source");
  const artifact = [...detail.artifacts].reverse().find((item) => item.artifactType === "finding"
    && item.content?.findingType === "literature-retrieval" && item.content?.modelFinding);
  if (!artifact) throw new Error("Evaluation source Run requires a model-assisted literature Finding");
  const verificationReport = [...detail.verificationReports].reverse().find((report) => report.artifactId === artifact.id);
  if (!verificationReport || verificationReport.status !== "passed") {
    throw new Error("Evaluation source Run requires a passing Verifier Report");
  }
  const modelCall = [...detail.modelCalls].reverse().find((call) => call.status === "completed");
  if (!modelCall) throw new Error("Evaluation source Run requires a completed model call");
  return { artifact, finding: artifact.content, verificationReport, modelCall };
}

function assertCaseMatchesSource(definition, source) {
  if (definition.query !== source.finding.query) throw new Error("Evaluation Case query must match the source Finding query");
  const available = new Set((source.finding.sourceSpans || []).map((span) => span.sourceSpanId || `${span.documentId}:p${span.pageNumber}`));
  const unavailable = definition.expectedSourceSpanIds.find((id) => !available.has(id));
  if (unavailable) throw new Error(`Expected Source Span is not present in the source Run: ${unavailable}`);
}

async function evaluateAndRecord(projectId, evaluationCase) {
  const detail = await getAgentRun(evaluationCase.sourceRunId);
  const source = evaluationSource(detail, projectId);
  assertCaseMatchesSource(evaluationCase.definition, source);
  const evaluation = evaluateRetrievalComparison({
    caseDefinition: evaluationCase.definition,
    finding: source.finding,
    verificationReport: source.verificationReport,
    modelCall: source.modelCall
  });
  return recordRetrievalEvaluationRun({
    projectId,
    evaluationCase,
    sourceRunId: evaluationCase.sourceRunId,
    evaluation
  });
}

export async function getProjectRetrievalEvaluations(projectId) {
  const [ledger, eligibleRuns] = await Promise.all([
    listProjectRetrievalEvaluations(projectId),
    listEligibleRetrievalEvaluationRuns(projectId)
  ]);
  return { ...ledger, eligibleRuns };
}

export async function createProjectRetrievalEvaluation(projectId, payload) {
  const input = validateRetrievalEvaluationCaseInput(payload);
  const source = evaluationSource(await getAgentRun(input.sourceRunId), projectId);
  const definition = {
    query: input.query,
    expectedSourceSpanIds: input.expectedSourceSpanIds,
    requiredTerms: input.requiredTerms,
    expectedUnknownTerms: input.expectedUnknownTerms,
    forbiddenTerms: input.forbiddenTerms,
    maxTotalTokens: input.maxTotalTokens
  };
  assertCaseMatchesSource(definition, source);
  const created = await createRetrievalEvaluationCase(projectId, input);
  if (created.created) await evaluateAndRecord(projectId, created.case);
  return getProjectRetrievalEvaluations(projectId);
}

export async function rerunRetrievalEvaluation(caseId) {
  const evaluationCase = await getRetrievalEvaluationCase(caseId);
  await evaluateAndRecord(evaluationCase.projectId, evaluationCase);
  return getProjectRetrievalEvaluations(evaluationCase.projectId);
}
