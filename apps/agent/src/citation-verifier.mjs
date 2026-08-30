function compact(value) {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

function citationQuote(text, value) {
  const source = compact(text);
  const needle = compact(value);
  if (!needle) return null;
  const index = source.toLowerCase().indexOf(needle.toLowerCase());
  if (index < 0) return null;
  return source.slice(Math.max(0, index - 120), Math.min(source.length, index + needle.length + 180));
}

export function verifyStructuredExtractionCitations({ extraction, sourceSpan }) {
  const sourceSpanId = extraction.sourceSpanId || `${sourceSpan.documentId}:p${sourceSpan.pageNumber}`;
  const fields = [];
  const add = (fieldPath, value) => {
    const isUnknown = value == null || (Array.isArray(value) && value.length === 0) || value === "";
    if (isUnknown) {
      fields.push({ fieldPath, value: null, sourceSpanId, pageNumber: sourceSpan.pageNumber, quote: null, status: "unknown", verification: "not-required" });
      return;
    }
    const values = Array.isArray(value) ? value : [value];
    for (const item of values) {
      const quote = citationQuote(sourceSpan.textContent, item);
      fields.push({
        fieldPath,
        value: item,
        sourceSpanId,
        pageNumber: sourceSpan.pageNumber,
        quote,
        status: quote ? "reported" : "unknown",
        verification: quote ? "exact" : "not-found"
      });
    }
  };

  add("conditions.temperatureC", extraction.conditions?.temperatureC);
  add("conditions.durationHours", extraction.conditions?.durationHours);
  add("conditions.reportedYieldPercent", extraction.conditions?.reportedYieldPercent);
  add("conditions.solvents", extraction.conditions?.solvents);
  add("conditions.bases", extraction.conditions?.bases);
  add("conditions.catalysts", extraction.conditions?.catalysts);
  add("conditions.ligands", extraction.conditions?.ligands);
  for (const substrate of extraction.substrates || []) add("substrates[].rawSmiles", substrate.rawSmiles);
  for (const product of extraction.products || []) add("products[].rawSmiles", product.rawSmiles);
  for (const [index, evidence] of (extraction.mechanisticEvidence || []).entries()) {
    const quote = citationQuote(sourceSpan.textContent, evidence.exactQuote);
    fields.push({ fieldPath: `mechanisticEvidence[${index}].statement`, value: evidence.statement, sourceSpanId, pageNumber: sourceSpan.pageNumber, quote, status: quote ? evidence.evidenceBasis : "unknown", verification: quote ? "exact" : "not-found" });
  }
  for (const [index, locator] of (extraction.sourceVisualLocators || []).entries()) {
    const quote = citationQuote(sourceSpan.textContent, locator.exactQuote);
    fields.push({ fieldPath: `sourceVisualLocators[${index}].label`, value: locator.label, sourceSpanId, pageNumber: sourceSpan.pageNumber, quote, status: quote ? "reported" : "unknown", verification: quote ? "exact" : "not-found", contentInterpreted: false });
  }

  const unverified = fields.filter((field) => field.verification === "not-found");
  return {
    citationVersion: "citation-verifier-v1",
    sourceSpanId,
    documentId: sourceSpan.documentId,
    pageNumber: sourceSpan.pageNumber,
    fields,
    missingFieldPaths: fields.filter((field) => field.status === "unknown").map((field) => field.fieldPath),
    conflicts: [],
    classification: unverified.length ? "insufficient-evidence" : "correct",
    status: unverified.length ? "failed" : "passed",
    evidenceBasis: "reported",
    rationale: unverified.length
      ? "Some extracted values could not be located exactly in the Source Span."
      : "Every non-unknown extracted value has an exact Source Span quote."
  };
}
