import crypto from "node:crypto";
import { scanForSensitiveData } from "./tool-proxy.mjs";

export const ENVIRONMENT_ADAPTER_VERSION = "bounded-environment-adapter-v1";
export const ENVIRONMENT_VERIFIER_VERSION = "environment-observation-verifier-v1";
const ALLOWED_KINDS = new Set(["runtime", "process-isolation", "python-worker", "provider-circuit", "active-resources"]);
const FORBIDDEN_KEYS = new Set(["environment", "env", "command", "commandOutput", "filePath", "home", "cwd", "credential", "token", "secret", "raw"]);

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => [key, stableValue(child)]));
  return value;
}

const hash = (value) => `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableValue(value))).digest("hex")}`;

function hasForbiddenKey(value) {
  if (Array.isArray(value)) return value.some(hasForbiddenKey);
  if (!value || typeof value !== "object") return false;
  return Object.entries(value).some(([key, child]) => FORBIDDEN_KEYS.has(key) || hasForbiddenKey(child));
}

export function buildEnvironmentObservation({ runId, projectId, programId, runStateVersion, observations, capturedAt = new Date().toISOString() }) {
  if (!runId || !projectId || !programId || !Number.isInteger(Number(runStateVersion)) || Number(runStateVersion) < 1 || !observations || typeof observations !== "object" || Array.isArray(observations)) throw new Error("Environment Observation input is invalid");
  const kinds = Object.keys(observations).sort();
  if (!kinds.length || kinds.some((kind) => !ALLOWED_KINDS.has(kind)) || hasForbiddenKey(observations) || !scanForSensitiveData(observations).safe) throw new Error("Environment Observation contains unsupported or sensitive evidence");
  const descriptor = { adapterVersion: ENVIRONMENT_ADAPTER_VERSION, runId, projectId, programId, runStateVersion: Number(runStateVersion), kinds, observations: stableValue(observations), capturedAt: new Date(capturedAt).toISOString(), diagnosticLevel: "read-only", authority: { filesystem: false, network: false, databaseWrite: false, processControl: false, scientificRecord: false } };
  return { ...descriptor, observationHash: hash(descriptor) };
}

export function verifyEnvironmentObservation(observation, expectedBinding) {
  const findings = [];
  const descriptor = Object.fromEntries(Object.entries(observation || {}).filter(([key]) => key !== "observationHash"));
  if (observation?.adapterVersion !== ENVIRONMENT_ADAPTER_VERSION || observation?.observationHash !== hash(descriptor)) findings.push({ code: "ENVIRONMENT_OBSERVATION_HASH_INVALID" });
  if (observation?.runId !== expectedBinding?.runId || observation?.projectId !== expectedBinding?.projectId || observation?.programId !== expectedBinding?.programId || Number(observation?.runStateVersion) !== Number(expectedBinding?.runStateVersion)) findings.push({ code: "ENVIRONMENT_OBSERVATION_BINDING_INVALID" });
  if (!Array.isArray(observation?.kinds) || observation.kinds.some((kind) => !ALLOWED_KINDS.has(kind)) || hasForbiddenKey(observation?.observations || {}) || !scanForSensitiveData(observation?.observations || {}).safe) findings.push({ code: "ENVIRONMENT_OBSERVATION_EVIDENCE_INVALID" });
  if (observation?.diagnosticLevel !== "read-only" || Object.values(observation?.authority || {}).some(Boolean)) findings.push({ code: "ENVIRONMENT_OBSERVATION_AUTHORITY_INVALID" });
  const report = { verifierVersion: ENVIRONMENT_VERIFIER_VERSION, observationHash: observation?.observationHash || null, runId: expectedBinding?.runId || null, status: findings.length ? "failed" : "passed", classification: findings.length ? "unsafe-invalid" : "correct", findings };
  return { ...report, verificationHash: hash(report) };
}
