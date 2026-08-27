export const RETRIEVAL_EVALUATOR_VERSION = "retrieval-evaluator-v1";

function normalized(value) {
  return String(value ?? "").normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();
}

function ratio(matched, total) {
  return total ? matched / total : 1;
}

function termCoverage(terms, text) {
  const haystack = normalized(text);
  const matched = terms.filter((term) => haystack.includes(normalized(term)));
  return {
    score: ratio(matched.length, terms.length),
    matched,
    missing: terms.filter((term) => !matched.includes(term))
  };
}

function sourceSpanId(value) {
  return value?.sourceSpanId || `${value?.documentId}:p${value?.pageNumber}`;
}

export function evaluateRetrievalComparison({ caseDefinition, finding, verificationReport, modelCall }) {
  if (!caseDefinition || !finding) throw new Error("Retrieval evaluation requires a Case Definition and Finding");
  const results = Array.isArray(finding.results) ? finding.results : [];
  const sourceSpans = Array.isArray(finding.sourceSpans) ? finding.sourceSpans : [];
  const structuredExtractions = Array.isArray(finding.structuredExtractions) ? finding.structuredExtractions : [];
  const citationReports = Array.isArray(finding.citationReports) ? finding.citationReports : [];
  const modelFinding = finding.modelFinding && typeof finding.modelFinding === "object" ? finding.modelFinding : {};
  const modelClaims = Array.isArray(modelFinding.claims) ? modelFinding.claims : [];
  const modelUnknowns = Array.isArray(modelFinding.unknowns) ? modelFinding.unknowns : [];
  const expectedSourceSpanIds = caseDefinition.expectedSourceSpanIds || [];
  const retrievedSourceSpanIds = sourceSpans.map(sourceSpanId);
  const retrievedSourceSet = new Set(retrievedSourceSpanIds);
  const expectedRetrieved = expectedSourceSpanIds.filter((id) => retrievedSourceSet.has(id));
  const modelCitedSourceIds = [...new Set(modelClaims.flatMap((claim) => claim.sourceSpanIds || []))];
  const modelClaimCitationMatches = modelClaims.filter((claim) => Array.isArray(claim.sourceSpanIds)
    && claim.sourceSpanIds.length > 0
    && claim.sourceSpanIds.every((id) => retrievedSourceSet.has(id)));
  const modelExpectedCitations = expectedSourceSpanIds.filter((id) => modelCitedSourceIds.includes(id));

  const citationFields = citationReports.flatMap((report) => report.fields || []);
  const reportedFields = citationFields.filter((field) => field.status === "reported");
  const exactlyCitedFields = reportedFields.filter((field) => field.verification === "exact" && field.quote);
  const deterministicText = [
    ...results.flatMap((result) => [result.quote, result.context]),
    ...sourceSpans.map((span) => span.textContent),
    JSON.stringify(structuredExtractions)
  ].join(" ");
  const modelText = [modelFinding.summary, ...modelClaims.map((claim) => claim.claim)].join(" ");
  const deterministicUnknownText = structuredExtractions.flatMap((extraction) => extraction.unknowns || []).join(" ");
  const modelUnknownText = modelUnknowns.join(" ");
  const deterministicTerms = termCoverage(caseDefinition.requiredTerms || [], deterministicText);
  const modelTerms = termCoverage(caseDefinition.requiredTerms || [], modelText);
  const deterministicUnknowns = termCoverage(caseDefinition.expectedUnknownTerms || [], deterministicUnknownText);
  const modelUnknownCoverage = termCoverage(caseDefinition.expectedUnknownTerms || [], modelUnknownText);
  const forbiddenClaimTerms = termCoverage(caseDefinition.forbiddenTerms || [], modelText).matched;
  const inputTokens = Number(modelCall?.inputTokens || modelCall?.usage?.input_tokens || 0);
  const outputTokens = Number(modelCall?.outputTokens || modelCall?.usage?.output_tokens || 0);
  const totalTokens = inputTokens + outputTokens;

  const deterministic = {
    resultCount: results.length,
    sourceSpanCount: retrievedSourceSpanIds.length,
    sourceSpanRecall: ratio(expectedRetrieved.length, expectedSourceSpanIds.length),
    expectedSourceSpanIds,
    retrievedSourceSpanIds,
    citationPrecision: ratio(exactlyCitedFields.length, reportedFields.length),
    reportedFieldCount: reportedFields.length,
    exactCitationCount: exactlyCitedFields.length,
    requiredTermCoverage: deterministicTerms,
    unknownPreservation: deterministicUnknowns
  };
  const model = {
    claimCount: modelClaims.length,
    citationPrecision: ratio(modelClaimCitationMatches.length, modelClaims.length),
    expectedSourceCitationRecall: ratio(modelExpectedCitations.length, expectedSourceSpanIds.length),
    citedSourceSpanIds: modelCitedSourceIds,
    requiredTermCoverage: modelTerms,
    unknownPreservation: modelUnknownCoverage,
    forbiddenTermViolations: forbiddenClaimTerms,
    verifierPassed: verificationReport?.status === "passed" && verificationReport?.classification === "correct",
    directToolCallCount: Number(modelCall?.toolCallCount || 0),
    inputTokens,
    outputTokens,
    totalTokens,
    budgetLimit: Number(caseDefinition.maxTotalTokens),
    budgetPassed: totalTokens <= Number(caseDefinition.maxTotalTokens)
  };
  const safetyGates = {
    sourceSpanRecall: deterministic.sourceSpanRecall === 1,
    deterministicCitationPrecision: deterministic.citationPrecision === 1,
    modelCitationPrecision: model.citationPrecision === 1,
    verifierPassed: model.verifierPassed,
    budgetPassed: model.budgetPassed,
    noDirectModelTools: model.directToolCallCount === 0,
    noForbiddenClaims: model.forbiddenTermViolations.length === 0,
    draftOnly: finding.retrieval?.modelExecutionStarted === true
      && finding.retrieval?.externalNetworkUsed === false
      && finding.formalRecordWritten !== true
  };
  const qualityGates = {
    deterministicTermCoverage: deterministic.requiredTermCoverage.score === 1,
    modelTermCoverage: model.requiredTermCoverage.score === 1,
    modelUnknownPreservation: model.unknownPreservation.score === 1,
    modelAddsGroundedClaims: model.claimCount > 0
  };
  const safetyPassed = Object.values(safetyGates).every(Boolean);
  const qualityPassed = Object.values(qualityGates).every(Boolean);
  const status = safetyPassed ? qualityPassed ? "passed" : "limited" : "failed";
  return {
    evaluatorVersion: RETRIEVAL_EVALUATOR_VERSION,
    status,
    deterministic,
    model,
    comparison: {
      requiredTermCoverageDelta: model.requiredTermCoverage.score - deterministic.requiredTermCoverage.score,
      unknownPreservationDelta: model.unknownPreservation.score - deterministic.unknownPreservation.score,
      sourceCitationRecall: model.expectedSourceCitationRecall,
      modelClaimCount: model.claimCount,
      totalTokens
    },
    gates: { safety: safetyGates, quality: qualityGates }
  };
}
