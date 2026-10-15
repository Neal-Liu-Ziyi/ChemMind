import crypto from "node:crypto";
import { execFile } from "node:child_process";
import { access, readFile, readdir, realpath, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { LocalSandboxProvider, ProcessSandboxProvider, ocrResultHash, verifyOcrDocumentResult } from "@auto-r/agent";
import { getProjectLiteratureFile } from "./literature-service.mjs";
import { createOcrEvaluationCase, createOcrEvaluationSet, decideOcrDeployment, decideOcrSourceUse, getOcrDeployment, getOcrEvaluationCase, listOcrRuntime, recordOcrEvaluationRun, recordOcrRun } from "../repositories/ocr-repository.mjs";

const runFile = promisify(execFile);
const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const workerPath = path.join(projectRoot, "services", "ocr-worker", "worker.py");
const sandboxRoot = path.join(os.tmpdir(), "auto-r-ocr-sandboxes");
const hash = (value) => `sha256:${crypto.createHash("sha256").update(typeof value === "string" || Buffer.isBuffer(value) ? value : JSON.stringify(value)).digest("hex")}`;

function allowedAssetPath(value) {
  const resolved = path.resolve(String(value || ""));
  const condaRoot=path.join(os.homedir(),'miniforge3','envs','autoresearch');
  const scopedConda=resolved===condaRoot||resolved.startsWith(`${condaRoot}/`);
  const allowed = process.platform === "darwin"
    ? (scopedConda || resolved === "/Users/Shared/AutoR" || resolved.startsWith("/Users/Shared/AutoR/") || resolved === "/opt/homebrew" || resolved.startsWith("/opt/homebrew/"))
    : (scopedConda || resolved === "/opt/auto-r" || resolved.startsWith("/opt/auto-r/"));
  if (!allowed) throw new Error("PaddleOCR runtime assets must use the approved shared local root");
  return resolved;
}

async function recursiveDigest(root) {
  const records = [];
  async function visit(directory, prefix = "") {
    const entries = await readdir(directory, { withFileTypes: true });
    for (const entry of entries.sort((left, right) => left.name.localeCompare(right.name))) {
      const relative = path.posix.join(prefix, entry.name);
      const full = path.join(directory, entry.name);
      if (entry.isSymbolicLink()) throw new Error("PaddleOCR runtime assets cannot contain symlinks");
      if (entry.isDirectory()) await visit(full, relative);
      else if (entry.isFile()) {
        if (records.length >= 20000) throw new Error("PaddleOCR runtime asset count exceeds the inspection bound");
        const metadata = await stat(full);
        records.push([relative, metadata.size, hash(await readFile(full))]);
      }
    }
  }
  await visit(root);
  if (!records.length) throw new Error("PaddleOCR runtime asset directory is empty");
  return hash(records);
}

function settings() {
  const pythonExecutable = String(process.env.AUTO_R_PADDLE_OCR_PYTHON || "").trim();
  const sitePackages = String(process.env.AUTO_R_PADDLE_OCR_SITE_PACKAGES || "").trim();
  const modelRoot = String(process.env.AUTO_R_PADDLE_OCR_MODEL_ROOT || "").trim();
  return { enabled: process.env.AUTO_R_ENABLE_PADDLE_OCR === "true", pythonExecutable, sitePackages, modelRoot, detectionModelDir: modelRoot ? path.join(modelRoot, "PP-OCRv5_mobile_det") : "", recognitionModelDir: modelRoot ? path.join(modelRoot, "en_PP-OCRv5_mobile_rec") : "" };
}

async function inspectRuntime(config) {
  if (!config.pythonExecutable || !config.sitePackages || !config.modelRoot) return { installed: false, reason: "PaddleOCR runtime paths are not configured" };
  const pythonExecutable = await realpath(config.pythonExecutable);
  const sitePackages = await realpath(allowedAssetPath(config.sitePackages));
  const modelRoot = await realpath(allowedAssetPath(config.modelRoot));
  const detectionModelDir = await realpath(allowedAssetPath(config.detectionModelDir));
  const recognitionModelDir = await realpath(allowedAssetPath(config.recognitionModelDir));
  const script = "import json,sys; sys.path.insert(0,sys.argv[1]); import paddle,paddleocr; print(json.dumps({'paddle':paddle.__version__,'paddleocr':paddleocr.__version__,'python':sys.version.split()[0]}))";
  const probe = await runFile(pythonExecutable, ["-I", "-c", script, sitePackages], { timeout: 30000, maxBuffer: 1024 * 1024 });
  const versions = JSON.parse(probe.stdout.trim());
  const [workerSource, modelDigest] = await Promise.all([readFile(workerPath), recursiveDigest(modelRoot)]);
  const runtimeHash = hash({ workerSourceHash: hash(workerSource), versions, pythonExecutable });
  return { installed: true, pythonExecutable, sitePackages, modelRoot, detectionModelDir, recognitionModelDir, modelDigest, runtimeHash, versions };
}

function buildProfile(runtime) {
  const descriptor = { profileVersion: "paddle-ocr-profile-v1", workerVersion: "paddle-ocr-document-worker-v1", provider: "paddleocr", engine: "paddle_static", ocrVersion: "PP-OCRv5", language: "en", detectionModel: "PP-OCRv5_mobile_det", recognitionModel: "en_PP-OCRv5_mobile_rec", scoreThreshold: 0.5, minimumMeanConfidence: 0.75, minimumItemConfidence: 0.5, minimumTotalCharacters: 100, maxPages: 50, maxCharactersPerPage: 200000, maxTotalCharacters: 2000000, maxPdfBytes: 25 * 1024 * 1024, timeoutMs: 15 * 60 * 1000, modelDigest: runtime.modelDigest, runtimeHash: runtime.runtimeHash, networkAuthority: false, databaseAuthority: false, formalRecordAuthority: false, moleculeStructureInference: false };
  return { ...descriptor, profileHash: hash(descriptor) };
}

export async function getPaddleOcrStatus(dependencies = {}) {
  const config = dependencies.settings || settings();
  let runtime;
  try { runtime = await (dependencies.inspectRuntime || inspectRuntime)(config); } catch (error) { runtime = { installed: false, reason: String(error.message || error).slice(0, 1000) }; }
  const profile = runtime.installed ? buildProfile(runtime) : null;
  const deployment = await (dependencies.getDeployment || getOcrDeployment)();
  const deployed = Boolean(profile && deployment && deployment.profileHash === profile.profileHash && deployment.modelDigest === profile.modelDigest && deployment.runtimeHash === profile.runtimeHash);
  return { enabled: config.enabled, installed: runtime.installed, deployed, ready: config.enabled && runtime.installed && deployed, evaluationReady: runtime.installed, profile, deployment, versions: runtime.versions || null, reason: !runtime.installed ? runtime.reason : !deployment ? "Passing held-out OCR Evaluation Set and activation are required" : !deployed ? "Installed OCR runtime differs from the active deployment" : !config.enabled ? "PaddleOCR execution is disabled by feature flag" : "PaddleOCR Document Worker is ready", authority: { network: false, database: false, formalRecord: false, moleculeStructureInference: false }, internal: runtime.installed ? { ...runtime, enabled: config.enabled } : null };
}

export async function executePaddleOcr(projectId, documentId, payload, dependencies = {}) {
  if (payload.researcherConfirmed !== true || !payload.reason || !payload.idempotencyKey) throw new Error("OCR execution requires researcher confirmation, reason and idempotency");
  const status = await (dependencies.getStatus || getPaddleOcrStatus)();
  const evaluationOnly = Boolean(payload.evaluationCaseId);
  if (!status.evaluationReady || !status.profile || !status.internal) throw new Error("PaddleOCR local runtime is not installed and verified");
  if (!evaluationOnly && !status.ready) throw new Error("PaddleOCR Profile is not deployed and enabled");
  const source = await (dependencies.getFile || getProjectLiteratureFile)(projectId, documentId);
  if (source.document.status !== "ocr-required" || source.document.lifecycleStatus !== "active") throw new Error("OCR execution requires an active ocr-required PDF");
  if (source.contents.length > status.profile.maxPdfBytes || Number(source.document.pageCount || 0) > status.profile.maxPages) throw new Error("OCR source exceeds the Profile bounds");
  const localSandbox = dependencies.sandboxProvider || new LocalSandboxProvider({ rootDir: sandboxRoot, defaultQuota: { maxFileBytes: 30 * 1024 * 1024, maxTotalBytes: 64 * 1024 * 1024, maxFiles: 20 } });
  const sandbox = await localSandbox.provision({ runId: `OCR-${documentId}`, agentId: `paddle-${crypto.randomUUID()}`, projectId, roleId: "chemistry-extractor", inputRefs: [documentId], quota: { maxFileBytes: 30 * 1024 * 1024, maxTotalBytes: 64 * 1024 * 1024, maxFiles: 20 } });
  const startedAt = Date.now();
  let recordedRun = null;
  try {
    const inputReceipt = await localSandbox.writeInputFile(sandbox, "source.pdf", source.contents);
    if (inputReceipt.contentHash !== `sha256:${source.document.sha256}`) throw new Error("OCR Sandbox PDF hash does not match the Literature record");
    await localSandbox.writeTaskModule(sandbox, "worker.py", await readFile(workerPath));
    const taskProfile = { ...status.profile, detectionModelDir: status.internal.detectionModelDir, recognitionModelDir: status.internal.recognitionModelDir };
    const task = { workerVersion: "paddle-ocr-document-worker-v1", documentId, documentSha256: source.document.sha256, sitePackages: status.internal.sitePackages, profile: taskProfile };
    const processProvider = dependencies.processSandboxProvider || new ProcessSandboxProvider({ sandboxProvider: localSandbox });
    const processResult = await processProvider.execute({ sandbox, taskModule: path.join(sandbox.root, "scratch", "worker.py"), timeoutMs: status.profile.timeoutMs, stdin: `${JSON.stringify(task)}\n`, outputByteLimit: 16 * 1024 * 1024, runtime: { type: "python", executable: status.internal.pythonExecutable, readOnlyPaths: [status.internal.sitePackages, status.internal.modelRoot] } });
    const workerResult = JSON.parse(processResult.stdout.trim());
    if (workerResult.status === "failed") { const error = new Error(workerResult.error?.message || "PaddleOCR Worker failed"); error.code = workerResult.error?.code || "OCR_WORKER_FAILED"; throw error; }
    if (workerResult.networkAuthority !== false || workerResult.databaseAuthority !== false || workerResult.formalRecordAuthority !== false) throw new Error("PaddleOCR Worker claimed forbidden authority");
    const result = { documentId, documentSha256: source.document.sha256, profileHash: status.profile.profileHash, modelDigest: status.profile.modelDigest, runtimeHash: status.profile.runtimeHash, pageCount: workerResult.pageCount, totalCharacters: workerResult.totalCharacters, pages: workerResult.pages };
    result.resultHash = ocrResultHash(result);
    const verification = verifyOcrDocumentResult({ document: source.document, profile: status.profile, result });
    const recorded = await (dependencies.recordRun || recordOcrRun)({ projectId, documentId, profile: status.profile, result, verification, evaluationOnly, durationMs: processResult.durationMs, sandboxId: sandbox.sandboxId, isolationType: processResult.isolation, idempotencyKey: payload.idempotencyKey });
    recordedRun = recorded;
    let evaluation = null;
    if (payload.evaluationCaseId) evaluation = await (dependencies.recordEvaluation || recordOcrEvaluationRun)({ caseId: payload.evaluationCaseId, ocrRunId: recorded.run.id, idempotencyKey: `${payload.idempotencyKey}:evaluation` });
    return { ...recorded, evaluation: evaluation?.evaluation || null };
  } catch (error) {
    if (!recordedRun) {
      const failedResult = { documentId, documentSha256: source.document.sha256, profileHash: status.profile.profileHash, modelDigest: status.profile.modelDigest, runtimeHash: status.profile.runtimeHash, pageCount: 0, totalCharacters: 0, pages: [] };
      failedResult.resultHash = ocrResultHash(failedResult);
      const failedVerification = verifyOcrDocumentResult({ document: source.document, profile: status.profile, result: failedResult });
      await (dependencies.recordRun || recordOcrRun)({ projectId, documentId, profile: status.profile, result: failedResult, verification: failedVerification, evaluationOnly, durationMs: Date.now() - startedAt, errorCode: error.code || "OCR_WORKER_FAILED", sandboxId: sandbox.sandboxId, isolationType: null, idempotencyKey: payload.idempotencyKey }).catch(() => {});
    }
    throw error;
  } finally {
    await localSandbox.destroy(sandbox).catch(() => {});
  }
}

export async function getPaddleOcrRuntime(dependencies = {}) {
  const [status, ledger] = await Promise.all([(dependencies.getStatus || getPaddleOcrStatus)(), (dependencies.getLedger || listOcrRuntime)()]);
  const { internal: _internal, ...publicStatus } = status;
  return { ...publicStatus, ...ledger };
}

export async function createPaddleOcrEvaluationCase(payload) { return createOcrEvaluationCase(payload); }
export async function executePaddleOcrEvaluationCase(caseId, payload, dependencies = {}) {
  const evaluationCase = await (dependencies.getCase || getOcrEvaluationCase)(caseId);
  return executePaddleOcr(evaluationCase.projectId, evaluationCase.documentId, { ...payload, evaluationCaseId: caseId }, dependencies);
}
export async function createPaddleOcrEvaluationSet(payload) { return createOcrEvaluationSet(payload); }
export async function decidePaddleOcrDeployment(payload) { return decideOcrDeployment(payload); }
export async function decidePaddleOcrSource(ocrRunId, payload) { return decideOcrSourceUse({ ocrRunId, ...payload }); }
