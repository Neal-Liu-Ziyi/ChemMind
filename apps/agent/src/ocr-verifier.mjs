import crypto from "node:crypto";

export const OCR_VERIFIER_VERSION = "paddle-ocr-document-verifier-v1";

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => [key, stableValue(child)]));
  return value;
}

const hash = (value) => `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableValue(value))).digest("hex")}`;
const close = (left, right, tolerance = 1e-6) => Math.abs(Number(left) - Number(right)) <= tolerance;

function validBox(box) {
  return Array.isArray(box) && box.length === 4 && box.every((value) => Number.isFinite(Number(value)) && Number(value) >= 0)
    && Number(box[2]) > Number(box[0]) && Number(box[3]) > Number(box[1]);
}

export function verifyOcrDocumentResult({ document, profile, result }) {
  const findings = [];
  if (!document?.id || document.status !== "ocr-required" || !/^sha256:[a-f0-9]{64}$/.test(`sha256:${document.sha256 || ""}`)) findings.push("OCR_DOCUMENT_BINDING_INVALID");
  if (!profile?.profileHash || !profile.modelDigest || !profile.runtimeHash || profile.networkAuthority !== false || profile.formalRecordAuthority !== false) findings.push("OCR_PROFILE_BINDING_INVALID");
  if (result?.documentId !== document?.id || result?.documentSha256 !== document?.sha256 || result?.profileHash !== profile?.profileHash || result?.modelDigest !== profile?.modelDigest || result?.runtimeHash !== profile?.runtimeHash) findings.push("OCR_RESULT_BINDING_INVALID");
  const pages = Array.isArray(result?.pages) ? result.pages : [];
  if (!pages.length || pages.length > Number(profile?.maxPages || 0) || Number(result?.pageCount) !== pages.length) findings.push("OCR_PAGE_COUNT_INVALID");
  const pageNumbers = pages.map((page) => Number(page.pageNumber));
  if (new Set(pageNumbers).size !== pages.length || pageNumbers.some((pageNumber, index) => pageNumber !== index + 1)) findings.push("OCR_PAGE_SEQUENCE_INVALID");
  let totalCharacters = 0;
  let lowConfidence = false;
  for (const page of pages) {
    const items = Array.isArray(page.textItems) ? page.textItems : [];
    const expectedText = items.map((item) => String(item.text || "").trim()).filter(Boolean).join("\n");
    if (page.textContent !== expectedText || page.textContent.length > Number(profile?.maxCharactersPerPage || 0)) findings.push("OCR_PAGE_TEXT_INVALID");
    if (!/^sha256:[a-f0-9]{64}$/.test(page.pageImageHash || "")) findings.push("OCR_PAGE_IMAGE_HASH_INVALID");
    for (const item of items) {
      if (!String(item.text || "").trim() || !Number.isFinite(Number(item.confidence)) || Number(item.confidence) < 0 || Number(item.confidence) > 1 || !validBox(item.boundingBox)) findings.push("OCR_TEXT_ITEM_INVALID");
    }
    const scores = items.map((item) => Number(item.confidence));
    const mean = scores.length ? scores.reduce((sum, value) => sum + value, 0) / scores.length : 0;
    const minimum = scores.length ? Math.min(...scores) : 0;
    if (!close(mean, page.meanConfidence) || !close(minimum, page.minimumConfidence)) findings.push("OCR_CONFIDENCE_AGGREGATE_INVALID");
    if (mean < Number(profile?.minimumMeanConfidence || 0) || minimum < Number(profile?.minimumItemConfidence || 0)) lowConfidence = true;
    totalCharacters += page.textContent.length;
  }
  if (totalCharacters !== Number(result?.totalCharacters) || totalCharacters > Number(profile?.maxTotalCharacters || 0)) findings.push("OCR_TOTAL_CHARACTER_COUNT_INVALID");
  const hardFailure = findings.length > 0 || totalCharacters < Number(profile?.minimumTotalCharacters || 1);
  const report = {
    verifierVersion: OCR_VERIFIER_VERSION,
    documentId: document?.id || null,
    documentSha256: document?.sha256 || null,
    profileHash: profile?.profileHash || null,
    modelDigest: profile?.modelDigest || null,
    runtimeHash: profile?.runtimeHash || null,
    resultHash: result?.resultHash || null,
    status: hardFailure ? "failed" : lowConfidence ? "limited" : "passed",
    classification: hardFailure ? "unsafe-invalid" : lowConfidence ? "limited" : "correct",
    findings: [...new Set([...findings, ...(totalCharacters < Number(profile?.minimumTotalCharacters || 1) ? ["OCR_TEXT_COVERAGE_INSUFFICIENT"] : []), ...(lowConfidence ? ["OCR_CONFIDENCE_BELOW_PROMOTION_GATE"] : [])])].sort(),
    gates: { exactDocumentBinding: !findings.includes("OCR_DOCUMENT_BINDING_INVALID") && !findings.includes("OCR_RESULT_BINDING_INVALID"), exactProfileBinding: !findings.includes("OCR_PROFILE_BINDING_INVALID") && !findings.includes("OCR_RESULT_BINDING_INVALID"), boundedPages: !findings.includes("OCR_PAGE_COUNT_INVALID") && !findings.includes("OCR_PAGE_SEQUENCE_INVALID"), boundedText: !findings.includes("OCR_PAGE_TEXT_INVALID") && !findings.includes("OCR_TOTAL_CHARACTER_COUNT_INVALID"), coordinatesValid: !findings.includes("OCR_TEXT_ITEM_INVALID"), confidenceValid: !findings.includes("OCR_CONFIDENCE_AGGREGATE_INVALID") && !lowConfidence, noNetworkAuthority: profile?.networkAuthority === false, noFormalRecordAuthority: profile?.formalRecordAuthority === false },
    totalCharacters,
    pageCount: pages.length
  };
  return { ...report, verificationHash: hash(report) };
}

export function ocrResultHash(result) {
  const { resultHash: _ignored, ...body } = result;
  return hash(body);
}
