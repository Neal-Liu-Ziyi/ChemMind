import assert from "node:assert/strict";
import test from "node:test";
import { executePaddleOcr, getPaddleOcrStatus } from "../src/services/paddle-ocr-service.mjs";

const profile = { profileVersion: "paddle-ocr-profile-v1", workerVersion: "paddle-ocr-document-worker-v1", provider: "paddleocr", engine: "paddle_static", ocrVersion: "PP-OCRv5", language: "en", detectionModel: "PP-OCRv5_mobile_det", recognitionModel: "en_PP-OCRv5_mobile_rec", scoreThreshold: 0.5, minimumMeanConfidence: 0.75, minimumItemConfidence: 0.5, minimumTotalCharacters: 20, maxPages: 10, maxCharactersPerPage: 10000, maxTotalCharacters: 50000, maxPdfBytes: 100000, timeoutMs: 10000, modelDigest: `sha256:${"c".repeat(64)}`, runtimeHash: `sha256:${"d".repeat(64)}`, networkAuthority: false, databaseAuthority: false, formalRecordAuthority: false, moleculeStructureInference: false, profileHash: `sha256:${"b".repeat(64)}` };
const internal = { pythonExecutable: "/usr/bin/python3", sitePackages: "/Users/Shared/AutoR/site-packages", modelRoot: "/Users/Shared/AutoR/models", detectionModelDir: "/Users/Shared/AutoR/models/PP-OCRv5_mobile_det", recognitionModelDir: "/Users/Shared/AutoR/models/en_PP-OCRv5_mobile_rec" };
const document = { id: "LIT-1", status: "ocr-required", lifecycleStatus: "active", sha256: "a".repeat(64), pageCount: 1 };

test("PaddleOCR status separates installed, deployed, enabled and ready", async () => {
  const status = await getPaddleOcrStatus({ settings: { enabled: false }, inspectRuntime: async () => ({ installed: true, modelDigest: profile.modelDigest, runtimeHash: profile.runtimeHash, versions: { paddleocr: "3.6.0" } }), getDeployment: async () => null });
  assert.equal(status.installed, true);
  assert.equal(status.deployed, false);
  assert.equal(status.ready, false);
  assert.equal(status.authority.formalRecord, false);
});

test("PaddleOCR execution copies one PDF, verifies page coordinates and records no authority", async () => {
  const pdf = Buffer.from(`%PDF-1.4\n${"x".repeat(100)}`);
  const sha256 = await import("node:crypto").then(({ default: crypto }) => crypto.createHash("sha256").update(pdf).digest("hex"));
  const sourceDocument = { ...document, sha256 };
  const sandbox = { sandboxId: "SBX-OCR", root: "/tmp/ocr-test", quota: { maxFileBytes: 1000000, maxTotalBytes: 2000000, maxFiles: 20 } };
  let recorded;
  const result = await executePaddleOcr("PRJ-1", sourceDocument.id, { reason: "Run bounded OCR.", idempotencyKey: "ocr-run-1", researcherConfirmed: true }, {
    getStatus: async () => ({ enabled: true, installed: true, deployed: true, ready: true, evaluationReady: true, profile, internal }),
    getFile: async () => ({ document: sourceDocument, contents: pdf }),
    sandboxProvider: { provision: async () => sandbox, writeInputFile: async () => ({ contentHash: `sha256:${sha256}` }), writeTaskModule: async () => {}, destroy: async () => {} },
    processSandboxProvider: { execute: async ({ runtime }) => { assert.deepEqual(runtime.readOnlyPaths, [internal.sitePackages, internal.modelRoot]); return { stdout: JSON.stringify({ documentId: sourceDocument.id, documentSha256: sha256, pageCount: 1, totalCharacters: 48, pages: [{ pageNumber: 1, pageImageHash: `sha256:${"e".repeat(64)}`, textContent: "Palladium catalyst\nSuzuki coupling yield was 82%", textItems: [{ text: "Palladium catalyst", confidence: 0.95, boundingBox: [10, 10, 180, 30] }, { text: "Suzuki coupling yield was 82%", confidence: 0.95, boundingBox: [10, 40, 250, 60] }], meanConfidence: 0.95, minimumConfidence: 0.95 }], networkAuthority: false, databaseAuthority: false, formalRecordAuthority: false }), durationMs: 25, isolation: "macos-sandbox-exec" }; } },
    recordRun: async (input) => { recorded = input; return { run: { id: "OCR-1", ...input.result }, pages: input.result.pages, verification: input.verification, decision: null }; }
  });
  assert.equal(recorded.verification.status, "passed");
  assert.equal(recorded.evaluationOnly, false);
  assert.equal(result.run.id, "OCR-1");
});

test("Ordinary PaddleOCR execution fails closed without active deployment and feature flag", async () => {
  await assert.rejects(() => executePaddleOcr("PRJ-1", "LIT-1", { reason: "Blocked", idempotencyKey: "ocr-blocked", researcherConfirmed: true }, { getStatus: async () => ({ evaluationReady: true, profile, internal, ready: false }) }), /not deployed and enabled/);
});
