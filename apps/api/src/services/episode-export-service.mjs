import crypto from "node:crypto";
import { lstat, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildEpisodeFileExport } from "@auto-r/agent";
import { getAgentRun } from "../repositories/agent-runtime-repository.mjs";
import { getEpisodePackage } from "../repositories/completion-repository.mjs";
import { getRunSecurityStatus } from "../repositories/agent-security-repository.mjs";
import { listRunAgentEnvironmentObservations } from "../repositories/agent-environment-repository.mjs";
import {
  createEpisodeFileExportRecord,
  getEpisodeFileExport,
  getEpisodeFileExportByBundle,
  getEpisodeFileExportByIdempotencyKey,
  listEpisodeFileExports,
  toPublicEpisodeFileExport
} from "../repositories/episode-export-repository.mjs";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const safeId = (value) => /^[A-Za-z0-9._-]+$/.test(String(value || ""));
const hashText = (value) => `sha256:${crypto.createHash("sha256").update(value).digest("hex")}`;

export function episodeExportRoot() {
  return path.resolve(process.env.AUTO_R_EPISODE_EXPORT_DIR
    || path.join(projectRoot, "runtime", "episode-exports"));
}

function validateInput(payload = {}) {
  const reason = String(payload.reason || "").trim();
  const idempotencyKey = String(payload.idempotencyKey || "").trim();
  if (payload.researcherConfirmed !== true) {
    throw new Error("Researcher confirmation is required for Episode export");
  }
  if (!reason || reason.length > 1000 || !idempotencyKey || idempotencyKey.length > 240) {
    throw new Error("Episode export reason or idempotency key is invalid");
  }
  return { reason, idempotencyKey };
}

function resolveStoragePath(root, storageRef, filename = null) {
  const segments = String(storageRef || "").split("/");
  if (segments.length !== 2 || segments.some((segment) => !safeId(segment))) {
    throw new Error("Episode export storage reference is invalid");
  }
  if (filename != null && !safeId(filename)) throw new Error("Episode export filename is invalid");
  const resolved = path.resolve(root, ...segments, ...(filename == null ? [] : [filename]));
  if (resolved !== root && !resolved.startsWith(`${root}${path.sep}`)) {
    throw new Error("Episode export path escaped its managed root");
  }
  return resolved;
}

async function assertManagedDirectory(directory) {
  const stat = await lstat(directory);
  if (stat.isSymbolicLink() || !stat.isDirectory()) {
    throw new Error("Episode export managed directory is not a real directory");
  }
}

async function ensureManagedParent(root, storageRef) {
  const [runId] = String(storageRef).split("/");
  await mkdir(root, { recursive: true, mode: 0o700 });
  await assertManagedDirectory(root);
  const runDir = path.join(root, runId);
  try {
    await mkdir(runDir, { mode: 0o700 });
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
  }
  await assertManagedDirectory(runDir);
  return runDir;
}

async function assertRegularManagedFile(filename) {
  const stat = await lstat(filename);
  if (stat.isSymbolicLink() || !stat.isFile()) {
    throw new Error("Episode export file is not a regular managed file");
  }
}

async function verifyMaterializedFiles(root, storageRef, exported) {
  for (const [filename, expected] of Object.entries(exported.files)) {
    const resolved = resolveStoragePath(root, storageRef, filename);
    await assertRegularManagedFile(resolved);
    const contents = await readFile(resolved, "utf8");
    if (contents !== expected) throw new Error(`Episode export storage drift: ${filename}`);
  }
}

async function materializeFiles(root, storageRef, exported) {
  const finalDir = resolveStoragePath(root, storageRef);
  const parentDir = await ensureManagedParent(root, storageRef);
  const tempDir = path.join(parentDir, `.episode-export-${crypto.randomUUID()}`);
  try {
    const existingFinal = await lstat(finalDir);
    if (existingFinal.isSymbolicLink() || !existingFinal.isDirectory()) {
      throw new Error("Episode export destination is not a real directory");
    }
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  try {
    await mkdir(tempDir, { mode: 0o700 });
    for (const [filename, contents] of Object.entries(exported.files)) {
      await writeFile(path.join(tempDir, filename), contents, { encoding: "utf8", flag: "wx", mode: 0o600 });
    }
    await rename(tempDir, finalDir);
  } catch (error) {
    await rm(tempDir, { recursive: true, force: true });
    if (!["EEXIST", "ENOTEMPTY"].includes(error.code)) throw error;
  }
  await verifyMaterializedFiles(root, storageRef, exported);
}

export async function createEpisodeFileExport(episodeId, payload = {}, dependencies = {}) {
  const input = validateInput(payload);
  const getEpisode = dependencies.getEpisode || getEpisodePackage;
  const getRun = dependencies.getRun || getAgentRun;
  const episode = await getEpisode(episodeId);
  const [detail, security, environmentObservations] = await Promise.all([
    getRun(episode.runId),
    (dependencies.getSecurity || getRunSecurityStatus)(episode.runId),
    (dependencies.getEnvironmentObservations || listRunAgentEnvironmentObservations)(episode.runId)
  ]);
  const exported = (dependencies.buildExport || buildEpisodeFileExport)({
    detail: { ...detail, environmentObservations },
    episode,
    security
  });
  const getExisting = dependencies.getExisting || getEpisodeFileExportByIdempotencyKey;
  const getByBundle = dependencies.getByBundle || getEpisodeFileExportByBundle;
  const [existingByKey, existingByBundle] = await Promise.all([
    getExisting(input.idempotencyKey),
    getByBundle(episode.id, exported.bundleHash)
  ]);
  if (existingByKey && (existingByKey.episodeId !== episode.id
    || existingByKey.bundleHash !== exported.bundleHash)) {
    throw new Error("Episode File Export idempotency key was used with different input");
  }
  const existing = existingByKey || existingByBundle;
  if (existing && (existing.episodeManifestHash !== episode.manifestHash
    || existing.bundleHash !== exported.bundleHash)) {
    throw new Error("Episode File Export existing bundle conflicts with the Episode Manifest");
  }
  const identityHash = crypto.createHash("sha256")
    .update(`${episode.id}:${input.idempotencyKey}`)
    .digest("hex");
  const exportId = existing?.id || `EPEX-${identityHash.slice(0, 32)}`;
  const storageRef = existing?.storageRef || `${episode.runId}/${exportId}`;
  const root = path.resolve(dependencies.exportRoot || episodeExportRoot());
  await (dependencies.materialize || materializeFiles)(root, storageRef, exported);
  if (existing) {
    return { exportRecord: toPublicEpisodeFileExport(existing), created: false };
  }
  const createRecord = dependencies.createRecord || createEpisodeFileExportRecord;
  const result = await createRecord({
    id: exportId,
    episodeId: episode.id,
    runId: episode.runId,
    projectId: episode.projectId,
    exportVersion: exported.exportVersion,
    episodeManifestHash: episode.manifestHash,
    fileManifest: exported.fileManifest,
    totalBytes: exported.totalBytes,
    bundleHash: exported.bundleHash,
    storageRef,
    reason: input.reason,
    idempotencyKey: input.idempotencyKey
  });
  return {
    exportRecord: toPublicEpisodeFileExport(result.exportRecord),
    created: result.created
  };
}

export async function getEpisodeFileExportList(episodeId, dependencies = {}) {
  const records = await (dependencies.listExports || listEpisodeFileExports)(episodeId);
  return { exports: records.map(toPublicEpisodeFileExport) };
}

export async function readEpisodeExportFile(exportId, filename, dependencies = {}) {
  const record = await (dependencies.getExport || getEpisodeFileExport)(exportId);
  const manifestEntry = record.fileManifest.find((file) => file.filename === filename);
  if (!manifestEntry && filename !== "episode-export-manifest.json") {
    throw new Error("Episode export file is not in the immutable Manifest");
  }
  const root = path.resolve(dependencies.exportRoot || episodeExportRoot());
  const resolvedFile = resolveStoragePath(root, record.storageRef, filename);
  await assertManagedDirectory(root);
  await assertManagedDirectory(path.dirname(path.dirname(resolvedFile)));
  await assertManagedDirectory(path.dirname(resolvedFile));
  await assertRegularManagedFile(resolvedFile);
  const contents = await readFile(resolvedFile);
  if (manifestEntry) {
    if (contents.length !== manifestEntry.bytes || hashText(contents) !== manifestEntry.sha256) {
      const error = new Error("Episode export file failed integrity verification");
      error.code = "EPISODE_EXPORT_FILE_DRIFT";
      throw error;
    }
  } else {
    const manifest = JSON.parse(contents.toString("utf8"));
    if (manifest.bundleHash !== record.bundleHash || manifest.episodeManifestHash !== record.episodeManifestHash) {
      const error = new Error("Episode export manifest failed integrity verification");
      error.code = "EPISODE_EXPORT_FILE_DRIFT";
      throw error;
    }
  }
  return {
    filename,
    mediaType: manifestEntry?.mediaType || "application/json",
    contents
  };
}
