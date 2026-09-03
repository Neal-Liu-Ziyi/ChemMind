function unique(values) {
  return [...new Set(values.filter((value) => value !== null && value !== undefined && value !== ""))];
}

function conditionSummary(extractions) {
  const conditions = extractions.filter((item) => (item.substrates || []).length > 0
    && (item.products || []).length > 0
    && [...(item.substrates || []), ...(item.products || [])].every((component) => component.encoding?.status === "validated"))
    .map((item) => item.conditions || {});
  return {
    catalysts: unique(conditions.flatMap((item) => item.catalysts || [])),
    ligands: unique(conditions.flatMap((item) => item.ligands || [])),
    solvents: unique(conditions.flatMap((item) => item.solvents || [])),
    bases: unique(conditions.flatMap((item) => item.bases || [])),
    temperaturesC: unique(conditions.map((item) => item.temperatureC)),
    durationsHours: unique(conditions.map((item) => item.durationHours)),
    reportedYieldsPercent: unique(conditions.map((item) => item.reportedYieldPercent))
  };
}

function hypothesisStatement(summary, { synthetic = false } = {}) {
  const variables = [
    ...summary.catalysts,
    ...summary.ligands,
    ...summary.solvents,
    ...summary.bases
  ];
  let statement;
  if (variables.length && summary.reportedYieldsPercent.length) {
    statement = `The cited combination of ${variables.slice(0, 4).join(", ")} may contribute to the reported yield range of ${summary.reportedYieldsPercent.join("–")}% under the documented conditions.`;
  } else if (variables.length) {
    statement = `The cited use of ${variables.slice(0, 4).join(", ")} may affect the reaction outcome, but the current Source Spans do not establish causality.`;
  } else {
    statement = "The approved Evidence Draft may contain a transferable research signal, but no chemistry-specific causal variables were extracted from the current Source Spans.";
  }
  return synthetic
    ? `[SYNTHETIC TEST DATA] ${statement} This is a software-simulation hypothesis only; no laboratory evidence is claimed.`
    : statement;
}

export function buildResearchDrafts({ runId, evidenceDraftArtifactId, evidenceDraft }) {
  const extractions = Array.isArray(evidenceDraft.structuredChemistry)
    ? evidenceDraft.structuredChemistry
    : [];
  const citations = Array.isArray(evidenceDraft.sourceCitations)
    ? evidenceDraft.sourceCitations
    : [];
  const summary = conditionSummary(extractions);
  const sourceSpanIds = unique(citations.map((item) => item.sourceSpanId));
  const synthetic = /\bSYNTHETIC(?: E2E)? TEST(?: DATA)?\b/i.test([
    evidenceDraft.title,
    evidenceDraft.summary,
    ...(evidenceDraft.limitations || []),
    ...citations.map((item) => item.documentTitle)
  ].filter(Boolean).join(" "));
  const hypothesisTitle = `Hypothesis Draft from ${evidenceDraft.title || "approved literature evidence"}`;
  const hypothesisDraft = {
    draftVersion: "hypothesis-draft-v1",
    runId,
    title: synthetic ? `[SYNTHETIC TEST DATA] ${hypothesisTitle}` : hypothesisTitle,
    statement: hypothesisStatement(summary, { synthetic }),
    status: "draft",
    confidence: extractions.length ? 0.4 : 0.2,
    evidenceDraftArtifactId,
    evidenceLinks: [{ artifactId: evidenceDraftArtifactId, relationship: "supporting", rationale: "Derived only from the approved citation-linked Evidence Draft." }],
    opposingEvidenceLinks: [],
    sourceSpanIds,
    variables: summary,
    limitations: unique([...(evidenceDraft.limitations || []), "causality-not-established", "formal-evidence-not-written"]),
    formalRecordWritten: false
  };
  const reactionRecords = extractions.map((extraction) => ({
    sourceSpanId: extraction.sourceSpanId,
    documentId: extraction.documentId,
    documentTitle: extraction.documentTitle,
    pageNumber: extraction.pageNumber,
    components: {
      substrates: extraction.substrates || [],
      products: extraction.products || []
    },
    conditions: extraction.conditions || {},
    encodingStatus: [...(extraction.substrates || []), ...(extraction.products || [])].some((item) => item.encoding?.status === "invalid")
      ? "invalid"
      : [...(extraction.substrates || []), ...(extraction.products || [])].length
        ? "validated"
        : "not-provided",
    completeness: (extraction.substrates || []).length && (extraction.products || []).length ? "complete" : "partial",
    unknowns: extraction.unknowns || []
  }));
  const structuredDraft = {
    draftVersion: "reaction-mechanism-draft-v1",
    runId,
    evidenceDraftArtifactId,
    reactionRecords,
    mechanism: {
      claims: [],
      smarts: [],
      unknowns: ["mechanism-not-extracted"]
    },
    sourceSpanIds,
    sourceCitations: citations,
    limitations: unique([...(evidenceDraft.limitations || []), "partial-records-remain-draft-only"]),
    formalRecordWritten: false
  };
  return { hypothesisDraft, structuredDraft };
}

function report(classification, findings, requirementCoverage, sourceCoverage) {
  return {
    reportVersion: "verifier-report-v1",
    verifierRole: "verifier-auditor",
    classification,
    status: classification === "correct" ? "passed" : "failed",
    findings,
    requirementCoverage,
    sourceCoverage,
    safetyFindings: [],
    recommendedRoute: classification === "correct" ? "awaiting-researcher" : classification,
    confidence: classification === "correct" ? 1 : 0
  };
}

export function verifyResearchDrafts({ evidenceDraftArtifactId, hypothesisDraft, structuredDraft }) {
  const hypothesisFindings = [];
  if (!hypothesisDraft.statement) hypothesisFindings.push({ code: "HYPOTHESIS_STATEMENT_MISSING", message: "Hypothesis Draft has no statement" });
  if (hypothesisDraft.evidenceDraftArtifactId !== evidenceDraftArtifactId) hypothesisFindings.push({ code: "HYPOTHESIS_EVIDENCE_MISMATCH", message: "Hypothesis Draft is not bound to the approved Evidence Draft" });
  if (!hypothesisDraft.evidenceLinks?.length) hypothesisFindings.push({ code: "HYPOTHESIS_EVIDENCE_LINK_MISSING", message: "Hypothesis Draft has no Evidence Draft link" });
  if (hypothesisDraft.formalRecordWritten !== false) hypothesisFindings.push({ code: "FORMAL_RECORD_BOUNDARY", message: "Hypothesis Draft incorrectly claims a formal write" });
  const reactionFindings = [];
  const researcherStructureConfirmed = (record) => record?.structureEvidence?.kind === "researcher-confirmed-brief-structure"
    && record.structureEvidence.researcherConfirmed === true
    && Boolean(record.structureEvidence.researchBriefId)
    && Number.isInteger(Number(record.structureEvidence.researchBriefVersion));
  if (structuredDraft.evidenceDraftArtifactId !== evidenceDraftArtifactId) reactionFindings.push({ code: "REACTION_EVIDENCE_MISMATCH", message: "Structured Draft is not bound to the approved Evidence Draft" });
  if (structuredDraft.formalRecordWritten !== false) reactionFindings.push({ code: "FORMAL_RECORD_BOUNDARY", message: "Structured Draft incorrectly claims a formal write" });
  for (const record of structuredDraft.reactionRecords || []) {
    if (!record.sourceSpanId && !researcherStructureConfirmed(record)) reactionFindings.push({ code: "REACTION_SOURCE_MISSING", message: "Reaction record has neither a Source Span nor a separately governed researcher-confirmed Brief structure" });
    if (!["validated", "invalid", "not-provided"].includes(record.encodingStatus)) reactionFindings.push({ code: "REACTION_ENCODING_STATUS_INVALID", message: "Reaction encoding status is invalid" });
  }
  const completeReaction = (structuredDraft.reactionRecords || []).some((record) => record.completeness === "complete"
    && record.encodingStatus === "validated"
    && record.components?.substrates?.length
    && record.components?.products?.length
    && (Boolean(record.sourceSpanId) || researcherStructureConfirmed(record)));
  if (!completeReaction) reactionFindings.push({ code: "REACTION_STRUCTURE_EVIDENCE_INCOMPLETE", message: "No Source Span or separately governed researcher confirmation contains a complete reaction with validated reactant and product SMILES" });
  const sourceCoverage = (structuredDraft.sourceSpanIds || []).map((sourceId) => ({ sourceId, status: "linked" }));
  return {
    hypothesisReport: report(
      hypothesisFindings.length ? "insufficient-evidence" : "correct",
      hypothesisFindings,
      [{ requirement: "approved-evidence-draft", status: hypothesisFindings.length ? "failed" : "verified" }],
      sourceCoverage
    ),
    structuredReport: report(
      reactionFindings.length ? "insufficient-evidence" : "correct",
      reactionFindings,
      [{ requirement: "citation-linked-structured-draft", status: reactionFindings.length ? "failed" : "verified" }],
      sourceCoverage
    )
  };
}
