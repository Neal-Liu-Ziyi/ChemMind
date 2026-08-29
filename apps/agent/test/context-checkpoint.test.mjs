import assert from "node:assert/strict";
import test from "node:test";
import { buildContextCheckpoint, validateContextCheckpointResume } from "../src/index.mjs";

const run = { id: "RUN-1", stateVersion: 8, status: "planned", workflowProtocolId: "reaction-optimization-v1", workflowProtocolVersion: 2 };
const manifest = { id: "CTX-1", runId: "RUN-1", contextHash: "sha256:context", foldedContextIds: ["CFD-1"], memoryIds: ["MEM-1"], artifactIds: ["ART-1"], sourceSpanIds: ["LIT:p1"], capabilityLoadIds: ["LOAD-OLD"], skillLoadIds: ["SKL-OLD"], compressionProfileVersions: ["literature-observation-v2"], informationCutoff: "2026-08-30T00:00:00Z", contextTokensBeforeCompression: 1000, contextTokensAfterCompression: 300 };
const folds = [{ id: "CFD-1", foldHash: "sha256:fold" }];

test("Context Checkpoint resumes IDs and hashes without reusing execution authority", () => {
  const checkpoint = buildContextCheckpoint({ run, manifest, folds, preservationContractHash: "sha256:contract", nextGoal: "Continue with a fresh retrieval Step." });
  const receipt = validateContextCheckpointResume({ checkpoint, run: { ...run, stateVersion: 9 }, manifest, folds });
  assert.equal(checkpoint.rawContextIncluded, false);
  assert.deepEqual(checkpoint.compressionProfileVersions, ["literature-observation-v2"]);
  assert.equal(receipt.validationStatus, "passed");
  assert.equal(receipt.oldTokensReusable, false);
  assert.equal(receipt.oldSandboxReusable, false);
  assert.match(receipt.resumeHash, /^sha256:/);
  assert.throws(() => validateContextCheckpointResume({ checkpoint, run: { ...run, stateVersion: 9 }, manifest: { ...manifest, contextHash: "sha256:changed" }, folds }), (error) => error.code === "CONTEXT_CHECKPOINT_RESUME_INVALID");
});
