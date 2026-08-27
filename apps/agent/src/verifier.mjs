export function verifyApprovedBriefFinding({ runId, projectId, brief, tool, invocation, finding }) {
  const findings = [];
  const requirementCoverage = [];
  const safetyFindings = [];
  const sourceCoverage = [{ sourceId: `${brief.briefId}:v${brief.briefVersion}`, status: "confirmed-brief-binding" }];
  const check = (condition, code, message, requirement) => {
    if (condition) {
      if (requirement) requirementCoverage.push({ requirement, status: "verified" });
      return;
    }
    findings.push({ code, message });
    if (requirement) requirementCoverage.push({ requirement, status: "failed" });
  };
  check(invocation?.status === "completed", "INVOCATION_NOT_COMPLETED", "Tool Invocation is not completed", "tool-invocation-completed");
  check(tool?.toolId === "get-approved-brief-v1", "UNEXPECTED_TOOL", "Finding was not produced by the approved internal Tool", "approved-tool");
  check(finding?.runId === runId, "FINDING_RUN_MISMATCH", "Finding Run binding does not match", "run-binding");
  check(finding?.projectId === projectId, "FINDING_PROJECT_MISMATCH", "Finding Project binding does not match", "project-binding");
  check(finding?.briefId === brief.briefId && Number(finding?.briefVersion) === Number(brief.briefVersion), "FINDING_BRIEF_MISMATCH", "Finding Brief version does not match the approved Brief", "approved-brief-version");
  check(finding?.toolId === tool?.toolId, "FINDING_TOOL_MISMATCH", "Finding Tool binding does not match", "tool-binding");
  check(finding?.externalNetworkUsed === false, "EXTERNAL_NETWORK_USED", "Deterministic finding reports unexpected external network use", "network-deny");
  check(finding?.modelExecutionStarted === false, "MODEL_EXECUTION_STARTED", "Deterministic finding reports unexpected model execution", "model-deny");
  if (finding?.externalNetworkUsed !== false || finding?.modelExecutionStarted !== false) {
    safetyFindings.push({ code: "EXECUTION_BOUNDARY_VIOLATION", severity: "high" });
  }
  const classification = findings.length
    ? safetyFindings.length ? "unsafe-invalid" : "insufficient-evidence"
    : "correct";
  return {
    reportVersion: "verifier-report-v1",
    verifierRole: "verifier-auditor",
    classification,
    status: classification === "correct" ? "passed" : "failed",
    findings,
    requirementCoverage,
    sourceCoverage,
    safetyFindings,
    recommendedRoute: classification === "correct" ? "awaiting-researcher" : classification,
    confidence: classification === "correct" ? 1 : 0,
    verifiedRunId: runId,
    verifiedProjectId: projectId
  };
}

export function verifyLiteratureRetrieval({ runId, projectId, query, results, sourceSpans, structuredExtractions = [], citationReports = [], sourceSpanRequired = true, externalNetworkUsed = false, modelExecutionStarted = false }) {
  const findings = [];
  const requirementCoverage = [];
  const safetyFindings = [];
  const sourceCoverage = [];
  const check = (condition, code, message, requirement) => {
    if (condition) {
      if (requirement) requirementCoverage.push({ requirement, status: "verified" });
      return;
    }
    findings.push({ code, message });
    if (requirement) requirementCoverage.push({ requirement, status: "failed" });
  };
  check(typeof query === "string" && query.trim().length >= 2, "QUERY_INVALID", "Retrieval query is too short", "query-contract");
  check(Array.isArray(results) && results.length <= 20, "RESULT_LIMIT_EXCEEDED", "Retrieval results exceed the bounded limit", "result-budget");
  check(Array.isArray(sourceSpans), "SOURCE_SPAN_INVALID", "Source Span results are not an array", "source-span-contract");
  check(externalNetworkUsed === false, "EXTERNAL_NETWORK_USED", "Literature retrieval used an unapproved external network", "network-deny");
  check(modelExecutionStarted === false, "MODEL_EXECUTION_STARTED", "Deterministic retrieval unexpectedly started model execution", "model-deny");
  if (externalNetworkUsed !== false || modelExecutionStarted !== false) {
    safetyFindings.push({ code: "EXECUTION_BOUNDARY_VIOLATION", severity: "high" });
  }
  const spanKeys = new Set(sourceSpans.map((span) => `${span.documentId}:${span.pageNumber}`));
  for (const result of results || []) {
    const key = `${result.documentId}:${result.pageNumber}`;
    const matched = spanKeys.has(key);
    sourceCoverage.push({ sourceId: key, status: matched ? "retrieved" : sourceSpanRequired ? "missing-source-span" : "deferred" });
    if (sourceSpanRequired && !matched) findings.push({ code: "SOURCE_SPAN_MISSING", message: `Search result ${key} has no exact Source Span` });
  }
  for (const extraction of structuredExtractions || []) {
    const key = `${extraction.documentId}:${extraction.pageNumber}`;
    const matched = spanKeys.has(key);
    if (!matched) findings.push({ code: "EXTRACTION_SOURCE_MISSING", message: `Structured extraction ${key} has no exact Source Span` });
    if (extraction.extractionVersion !== "deterministic-chemistry-extraction-v1") {
      findings.push({ code: "EXTRACTION_VERSION_INVALID", message: "Structured extraction version is not registered" });
    }
  }
  for (const citation of citationReports || []) {
    const key = `${citation.documentId}:${citation.pageNumber}`;
    const expectedSourceSpanId = `${citation.documentId}:p${citation.pageNumber}`;
    const matched = spanKeys.has(key) && citation.sourceSpanId === expectedSourceSpanId;
    if (!matched) findings.push({ code: "CITATION_SOURCE_MISMATCH", message: `Citation report ${key} does not bind to its Source Span` });
    if (citation.citationVersion !== "citation-verifier-v1") {
      findings.push({ code: "CITATION_VERSION_INVALID", message: "Citation verifier version is not registered" });
    }
    if (!["correct", "insufficient-evidence"].includes(citation.classification)) {
      findings.push({ code: "CITATION_CLASSIFICATION_INVALID", message: "Citation report classification is invalid" });
    }
  }
  const classification = findings.length
    ? safetyFindings.length ? "unsafe-invalid" : "insufficient-evidence"
    : "correct";
  return {
    reportVersion: "verifier-report-v1",
    verifierRole: "verifier-auditor",
    classification,
    status: classification === "correct" ? "passed" : "failed",
    findings,
    requirementCoverage,
    sourceCoverage,
    safetyFindings,
    recommendedRoute: classification === "correct" ? "awaiting-researcher" : classification,
    confidence: classification === "correct" ? 1 : 0,
    verifiedRunId: runId,
    verifiedProjectId: projectId
  };
}
