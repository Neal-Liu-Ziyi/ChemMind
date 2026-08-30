import assert from "node:assert/strict";
import test from "node:test";
import { aggregateVectorIndexParity, buildVectorIndexSourceSnapshot, decideVectorIndexDeployment, verifyVectorIndexBuild } from "../src/index.mjs";

const records = [
  { embeddingId: "EMB-1", memoryId: "MEM-1", memoryInputHash: "sha256:input-1", sourceRefsHash: "sha256:source-1", vectorHash: "sha256:vector-1", dimensions: 3, invalidated: false },
  { embeddingId: "EMB-2", memoryId: "MEM-2", memoryInputHash: "sha256:input-2", sourceRefsHash: "sha256:source-2", vectorHash: "sha256:vector-2", dimensions: 3, invalidated: true }
];

test("Vector Index Build excludes invalidated records and verifies exact derivative bindings", () => {
  const source = buildVectorIndexSourceSnapshot({ embeddingProfileId: "PROFILE-1", embeddingProfileVersion: 1, dimensions: 3, records });
  const derivative = { snapshotHash: "sha256:derivative", records: [{ embeddingId: "EMB-1", memoryId: "MEM-1", memoryInputHash: "sha256:input-1", sourceRefsHash: "sha256:source-1", vectorHash: "sha256:vector-1" }] };
  const verification = verifyVectorIndexBuild({ sourceSnapshot: source, derivativeSnapshot: derivative });
  assert.equal(source.invalidatedCount, 1);
  assert.deepEqual(source.activeEmbeddingIds, ["EMB-1"]);
  assert.equal(verification.status, "passed");
});

test("Vector Index Build fails binding drift", () => {
  const source = buildVectorIndexSourceSnapshot({ embeddingProfileId: "PROFILE-1", embeddingProfileVersion: 1, dimensions: 3, records });
  const verification = verifyVectorIndexBuild({ sourceSnapshot: source, derivativeSnapshot: { snapshotHash: "sha256:derivative", records: [{ embeddingId: "EMB-1", memoryId: "MEM-X", memoryInputHash: "sha256:input-1", sourceRefsHash: "sha256:source-1", vectorHash: "sha256:vector-1" }] } });
  assert.equal(verification.status, "failed");
  assert.equal(verification.gates.exactBindings, false);
});

test("Vector Index deployment requires passing aggregate parity and researcher confirmation", () => {
  const queryParity = { status: "passed", parityHash: "sha256:query", metrics: { maxScoreDelta: 1e-12, unauthorizedLeakCount: 0, invalidatedLeakCount: 0 }, gates: { noUnauthorizedLeaks: true, noInvalidatedLeaks: true, exactIdsAndRanks: true, sourceRefsPreserved: true, scoresWithinTolerance: true } };
  const aggregate = aggregateVectorIndexParity({ profileHash: "sha256:profile", buildHash: "sha256:build", queryResults: [queryParity] });
  assert.equal(aggregate.status, "passed");
  assert.match(decideVectorIndexDeployment({ action: "activate", profileHash: "sha256:profile", buildHash: "sha256:build", parityHash: aggregate.parityHash, reason: "Deploy exact derivative index.", researcherConfirmed: true }).decisionHash, /^sha256:/);
  assert.throws(() => decideVectorIndexDeployment({ action: "activate", profileHash: "sha256:profile", buildHash: "sha256:build", parityHash: aggregate.parityHash, reason: "Deploy.", researcherConfirmed: false }), /invalid/);
});
