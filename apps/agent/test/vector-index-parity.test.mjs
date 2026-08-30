import assert from "node:assert/strict";
import test from "node:test";
import { defineVectorIndexProfile, evaluateVectorIndexParity } from "../src/index.mjs";

const baseline = defineVectorIndexProfile({ backend: "postgresql-array", dimensions: 1024 });
const indexed = defineVectorIndexProfile({ backend: "pgvector", dimensions: 1024, exact: true });
const candidates = [{ memoryId: "MEM-1", rank: 1, score: 0.9, sourceRefs: ["EVD-1"] }, { memoryId: "MEM-2", rank: 2, score: 0.7, sourceRefs: ["EVD-2"] }];

test("Vector Index parity passes only for exact ACL-safe ranking equivalence", () => {
  const parity = evaluateVectorIndexParity({ baselineProfile: baseline, indexedProfile: indexed, baselineCandidates: candidates, indexedCandidates: candidates.map((item) => ({ ...item, score: item.score + 1e-10 })) });
  assert.equal(parity.status, "passed");
  assert.equal(parity.gates.exactIdsAndRanks, true);
  assert.match(parity.parityHash, /^sha256:/);
});

test("Vector Index parity fails rank drift and invalidated leakage", () => {
  const parity = evaluateVectorIndexParity({ baselineProfile: baseline, indexedProfile: indexed, baselineCandidates: candidates, indexedCandidates: [...candidates].reverse(), invalidatedLeakCount: 1 });
  assert.equal(parity.status, "failed");
  assert.equal(parity.gates.exactIdsAndRanks, false);
  assert.equal(parity.gates.noInvalidatedLeaks, false);
});

test("Vector Index Profiles require one stable dimension and cosine normalization", () => {
  assert.throws(() => defineVectorIndexProfile({ backend: "pgvector", dimensions: 0 }), /invalid/);
  assert.throws(() => evaluateVectorIndexParity({ baselineProfile: baseline, indexedProfile: defineVectorIndexProfile({ backend: "pgvector", dimensions: 512 }), baselineCandidates: [], indexedCandidates: [] }), /incompatible/);
});
