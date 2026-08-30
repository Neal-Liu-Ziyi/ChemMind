import assert from "node:assert/strict";
import test from "node:test";
import { ocrResultHash, verifyOcrDocumentResult } from "../src/index.mjs";

const document = { id: "LIT-1", status: "ocr-required", sha256: "a".repeat(64) };
const profile = { profileHash: `sha256:${"b".repeat(64)}`, modelDigest: `sha256:${"c".repeat(64)}`, runtimeHash: `sha256:${"d".repeat(64)}`, maxPages: 10, maxCharactersPerPage: 10000, maxTotalCharacters: 50000, minimumTotalCharacters: 20, minimumMeanConfidence: 0.75, minimumItemConfidence: 0.5, networkAuthority: false, formalRecordAuthority: false };

function result(confidence = 0.95) {
  const value = { documentId: document.id, documentSha256: document.sha256, profileHash: profile.profileHash, modelDigest: profile.modelDigest, runtimeHash: profile.runtimeHash, pageCount: 1, totalCharacters: 48, pages: [{ pageNumber: 1, pageImageHash: `sha256:${"e".repeat(64)}`, textContent: "Palladium catalyst\nSuzuki coupling yield was 82%", textItems: [{ text: "Palladium catalyst", confidence, boundingBox: [10, 10, 180, 30] }, { text: "Suzuki coupling yield was 82%", confidence, boundingBox: [10, 40, 250, 60] }], meanConfidence: confidence, minimumConfidence: confidence }] };
  return { ...value, resultHash: ocrResultHash(value) };
}

test("OCR Verifier accepts exact bounded page text, coordinates and confidence", () => {
  const report = verifyOcrDocumentResult({ document, profile, result: result() });
  assert.equal(report.status, "passed");
  assert.ok(Object.values(report.gates).every(Boolean));
});

test("OCR Verifier keeps low confidence limited and rejects binding drift", () => {
  assert.equal(verifyOcrDocumentResult({ document, profile, result: result(0.6) }).status, "limited");
  const drifted = { ...result(), documentSha256: "f".repeat(64) };
  assert.equal(verifyOcrDocumentResult({ document, profile, result: drifted }).status, "failed");
});
