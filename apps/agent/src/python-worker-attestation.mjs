import crypto from "node:crypto";
import { readFile, stat } from "node:fs/promises";

export const PYTHON_WORKER_ATTESTATION_VERSION = "python-worker-isolation-attestation-v1";
export const PYTHON_WORKER_ATTESTATION_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => [key, stableValue(child)]));
  }
  return value;
}

export function attestationHash(value) {
  return `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableValue(value))).digest("hex")}`;
}

export async function fileSha256(filePath) {
  return `sha256:${crypto.createHash("sha256").update(await readFile(filePath)).digest("hex")}`;
}

export async function pythonRuntimeIdentity(executablePath) {
  const metadata = await stat(executablePath);
  return {
    executablePath,
    size: Number(metadata.size),
    modifiedAtMs: Math.trunc(metadata.mtimeMs)
  };
}

export function sealPythonWorkerAttestation(payload) {
  const normalized = { ...payload, attestationVersion: PYTHON_WORKER_ATTESTATION_VERSION };
  return { ...normalized, attestationHash: attestationHash(normalized) };
}

export function validatePythonWorkerAttestation(attestation, expected, now = new Date()) {
  const reasons = [];
  if (!attestation || typeof attestation !== "object") return { valid: false, reasons: ["ATTESTATION_MISSING"] };
  const { attestationHash: storedHash, ...payload } = attestation;
  if (attestation.attestationVersion !== PYTHON_WORKER_ATTESTATION_VERSION) reasons.push("ATTESTATION_VERSION_MISMATCH");
  if (storedHash !== attestationHash(payload)) reasons.push("ATTESTATION_HASH_MISMATCH");
  if (attestation.platform !== expected.platform || attestation.arch !== expected.arch) reasons.push("HOST_IDENTITY_MISMATCH");
  if (attestation.nodeVersion !== expected.nodeVersion) reasons.push("NODE_RUNTIME_CHANGED");
  if (attestation.processSandboxSourceHash !== expected.processSandboxSourceHash) reasons.push("PROCESS_SANDBOX_SOURCE_CHANGED");
  if (attestation.workerSourceHash !== expected.workerSourceHash) reasons.push("WORKER_SOURCE_CHANGED");
  if (JSON.stringify(attestation.pythonRuntime) !== JSON.stringify(expected.pythonRuntime)) reasons.push("PYTHON_RUNTIME_CHANGED");
  const verifiedAt = new Date(attestation.verifiedAt);
  if (!Number.isFinite(verifiedAt.getTime()) || now.getTime() - verifiedAt.getTime() > PYTHON_WORKER_ATTESTATION_MAX_AGE_MS || verifiedAt > now) reasons.push("ATTESTATION_EXPIRED");
  const requiredChecks = [
    "sandbox-execution", "repository-read-denied", "home-read-denied",
    "secret-read-denied", "repository-write-denied", "tcp-denied",
    "unix-socket-denied", "subprocess-denied", "scratch-write-allowed",
    "environment-minimized", "timeout-enforced", "cancellation-enforced",
    "output-budget-enforced"
  ];
  const passed = new Set(attestation.passedChecks || []);
  if (requiredChecks.some((check) => !passed.has(check))) reasons.push("REQUIRED_CHECK_MISSING");
  return { valid: reasons.length === 0, reasons };
}
