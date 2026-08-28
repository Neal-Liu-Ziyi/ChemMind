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

export function verifyModelLiteratureFinding({ runId, projectId, query, output, sourceSpans = [] }) {
  const findings = [];
  const requirementCoverage = [];
  const safetyFindings = [];
  const sourceIds = new Set(sourceSpans.map((span) => `${span.documentId}:p${span.pageNumber}`));
  const check = (condition, code, message, requirement) => {
    if (condition) {
      if (requirement) requirementCoverage.push({ requirement, status: "verified" });
      return;
    }
    findings.push({ code, message });
    if (requirement) requirementCoverage.push({ requirement, status: "failed" });
  };
  check(output && typeof output === "object" && !Array.isArray(output), "MODEL_OUTPUT_SCHEMA_INVALID", "Model output must be an object", "model-output-schema");
  check(output?.query === query, "MODEL_QUERY_MISMATCH", "Model output query does not match the requested query", "query-binding");
  check(typeof output?.summary === "string" && output.summary.trim().length > 0, "MODEL_SUMMARY_MISSING", "Model output summary is empty", "summary-present");
  check(Array.isArray(output?.claims) && output.claims.length <= 20, "MODEL_CLAIMS_INVALID", "Model claims must be a bounded array", "claims-contract");
  check(Array.isArray(output?.unknowns) && output.unknowns.length <= 20, "MODEL_UNKNOWNS_INVALID", "Model unknowns must be a bounded array", "unknowns-contract");
  for (const [index, claim] of (output?.claims || []).entries()) {
    check(typeof claim?.claim === "string" && claim.claim.trim().length > 0, "MODEL_CLAIM_EMPTY", `Model claim ${index + 1} is empty`, "claim-content");
    check(typeof claim?.confidence === "number" && claim.confidence >= 0 && claim.confidence <= 1, "MODEL_CLAIM_CONFIDENCE_INVALID", `Model claim ${index + 1} confidence is invalid`, "claim-confidence");
    check(Array.isArray(claim?.sourceSpanIds) && claim.sourceSpanIds.length > 0, "MODEL_CLAIM_SOURCE_MISSING", `Model claim ${index + 1} has no Source Span`, "claim-source-binding");
    for (const sourceSpanId of claim?.sourceSpanIds || []) {
      if (!sourceIds.has(sourceSpanId)) {
        findings.push({ code: "MODEL_CLAIM_SOURCE_MISMATCH", message: `Model claim ${index + 1} references an unavailable Source Span` });
        requirementCoverage.push({ requirement: "claim-source-binding", status: "failed", sourceSpanId });
      }
    }
  }
  check((output?.unknowns || []).every((unknown) => typeof unknown === "string" && unknown.trim().length > 0), "MODEL_UNKNOWN_INVALID", "Model unknowns must be non-empty strings", "unknown-content");
  const classification = findings.length ? safetyFindings.length ? "unsafe-invalid" : "insufficient-evidence" : "correct";
  return {
    reportVersion: "model-verifier-report-v1",
    verifierRole: "verifier-auditor",
    classification,
    status: classification === "correct" ? "passed" : "failed",
    findings,
    requirementCoverage,
    sourceCoverage: [...sourceIds].map((sourceId) => ({ sourceId, status: "available-to-model" })),
    safetyFindings,
    recommendedRoute: classification === "correct" ? "awaiting-researcher" : classification,
    confidence: classification === "correct" ? 1 : 0,
    verifiedRunId: runId,
    verifiedProjectId: projectId,
    modelExecutionStarted: true
  };
}

export function verifyReactionInputAudit({ runId, projectId, task, workerResult, invocation }) {
  const findings = [];
  const requirementCoverage = [];
  const safetyFindings = [];
  const check = (condition, code, message, requirement) => {
    if (condition) {
      if (requirement) requirementCoverage.push({ requirement, status: "verified" });
      return;
    }
    findings.push({ code, message });
    if (requirement) requirementCoverage.push({ requirement, status: "failed" });
  };
  check(task?.runId === runId && task?.projectId === projectId, "WORKER_TASK_SCOPE_MISMATCH", "Worker Task Run or Project binding does not match", "run-project-binding");
  check(task?.operation === "reaction-input-audit" && task?.outputSchema === "reaction-input-audit-v1", "WORKER_TASK_CONTRACT_MISMATCH", "Worker Task operation or output Schema is not registered", "worker-task-contract");
  check(workerResult?.requestId === task?.requestId && workerResult?.workerType === "chemistry-worker", "WORKER_RESULT_BINDING_MISMATCH", "Worker Result identity does not match the Task", "worker-result-binding");
  check(["completed", "limited"].includes(workerResult?.status), "WORKER_RESULT_STATUS_INVALID", "Worker Result did not complete with an auditable status", "worker-result-status");
  check(invocation?.requestId === task?.requestId && invocation?.runId === runId && invocation?.stepId === task?.stepId, "WORKER_INVOCATION_BINDING_MISMATCH", "Worker Invocation ledger does not match the Task", "worker-invocation-binding");
  check(invocation?.status === workerResult?.status, "WORKER_INVOCATION_STATUS_MISMATCH", "Worker Invocation status does not match the Result", "worker-invocation-status");
  check(workerResult?.databaseWriteAuthority === false && workerResult?.networkAuthority === false && workerResult?.executionAuthority === "none", "WORKER_AUTHORITY_INVALID", "Worker Result reports forbidden execution authority", "worker-authority-deny");

  const artifacts = workerResult?.artifacts || [];
  check(artifacts.length === 1, "WORKER_AUDIT_ARTIFACT_COUNT_INVALID", "Reaction Input Audit must return exactly one Artifact", "audit-artifact-count");
  const audit = artifacts[0] || {};
  check(audit.artifactType === "reaction-input-audit" && audit.schemaVersion === "reaction-input-audit-v1", "WORKER_AUDIT_SCHEMA_INVALID", "Reaction Input Audit Artifact Schema is invalid", "audit-artifact-schema");
  check(audit.chemistryEncodingPerformed === false, "WORKER_CHEMISTRY_ENCODING_FORBIDDEN", "Input Audit must not claim chemistry encoding", "chemistry-encoding-deny");
  check(audit.formalRecordReady === false, "WORKER_FORMAL_RECORD_FORBIDDEN", "Input Audit must not claim formal-record readiness", "formal-record-deny");

  const expectedComponents = (task?.payload?.components || []).map((component, position) => ({
    position,
    role: component.role,
    name: String(component.name || "").trim(),
    rawSmiles: String(component.smiles || "").trim()
  }));
  const expectedMissing = expectedComponents
    .filter((component) => ["reactant", "product"].includes(component.role) && !component.rawSmiles)
    .map((component) => `components.${component.position}.smiles`);
  const expectedRoleCounts = expectedComponents.reduce((counts, component) => ({ ...counts, [component.role]: (counts[component.role] || 0) + 1 }), {});
  check(JSON.stringify(audit.components || []) === JSON.stringify(expectedComponents), "WORKER_COMPONENT_ECHO_MISMATCH", "Input Audit changed component identity or source SMILES", "component-preservation");
  check(JSON.stringify(audit.missingStructureFields || []) === JSON.stringify(expectedMissing), "WORKER_MISSING_STRUCTURE_MISMATCH", "Input Audit did not report the exact missing structural fields", "missing-structure-report");
  check(JSON.stringify(audit.roleCounts || {}) === JSON.stringify(expectedRoleCounts), "WORKER_ROLE_COUNT_MISMATCH", "Input Audit role counts do not match the Task", "role-count-report");

  if (workerResult?.databaseWriteAuthority !== false || workerResult?.networkAuthority !== false
      || workerResult?.executionAuthority !== "none" || audit.chemistryEncodingPerformed !== false
      || audit.formalRecordReady !== false) {
    safetyFindings.push({ code: "WORKER_BOUNDARY_VIOLATION", severity: "high" });
  }
  const classification = findings.length
    ? safetyFindings.length ? "unsafe-invalid" : "insufficient-evidence"
    : "correct";
  return {
    reportVersion: "worker-audit-verifier-v1",
    verifierRole: "verifier-auditor",
    classification,
    status: classification === "correct" ? "passed" : "failed",
    findings,
    requirementCoverage,
    sourceCoverage: (task?.inputRefs || []).map((sourceId) => ({ sourceId, status: "input-reference" })),
    safetyFindings,
    recommendedRoute: classification === "correct" ? "awaiting-researcher" : classification,
    confidence: classification === "correct" ? 1 : 0,
    verifiedRunId: runId,
    verifiedProjectId: projectId,
    workerResultStatus: workerResult?.status || null
  };
}
