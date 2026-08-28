import assert from "node:assert/strict";
import test from "node:test";
import {
  sealPythonWorkerAttestation,
  validatePythonWorkerAttestation
} from "../src/index.mjs";

const expected = {
  platform: "darwin",
  arch: "arm64",
  nodeVersion: "v24.0.0",
  pythonRuntime: { executablePath: "/usr/bin/python3", size: 100, modifiedAtMs: 1000 },
  processSandboxSourceHash: "sha256:process",
  workerSourceHash: "sha256:worker"
};

const checks = [
  "sandbox-execution", "repository-read-denied", "home-read-denied",
  "secret-read-denied", "repository-write-denied", "tcp-denied",
  "unix-socket-denied", "subprocess-denied", "scratch-write-allowed",
  "environment-minimized", "timeout-enforced", "cancellation-enforced",
  "output-budget-enforced"
];

test("Python Worker attestation is source, runtime, host and time bound", () => {
  const verifiedAt = new Date("2026-08-28T00:00:00.000Z");
  const attestation = sealPythonWorkerAttestation({
    ...expected,
    verifiedAt: verifiedAt.toISOString(),
    expiresAt: "2026-09-27T00:00:00.000Z",
    isolationType: "macos-sandbox-exec",
    passedChecks: checks
  });
  assert.equal(validatePythonWorkerAttestation(attestation, expected, new Date("2026-08-29T00:00:00.000Z")).valid, true);
  assert.ok(validatePythonWorkerAttestation(attestation, { ...expected, workerSourceHash: "sha256:changed" }, new Date("2026-08-29T00:00:00.000Z")).reasons.includes("WORKER_SOURCE_CHANGED"));
  assert.ok(validatePythonWorkerAttestation(attestation, expected, new Date("2026-09-29T00:00:00.000Z")).reasons.includes("ATTESTATION_EXPIRED"));
});
