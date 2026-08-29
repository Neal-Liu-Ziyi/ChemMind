import assert from "node:assert/strict";
import test from "node:test";
import { evaluateGraphRetrieval, fuseRetrievalCandidates, verifyFusedRetrieval } from "../src/index.mjs";

test("rank fusion preserves channel provenance and deterministic ties", () => {
  const fused = fuseRetrievalCandidates({
    lexical: [{ memoryId: "MEM-A", rank: 1, score: 1, sourceRefs: ["EVD-A"], authorized: true, lifecycleEligible: true, cutoffEligible: true }],
    dense: [{ memoryId: "MEM-B", rank: 1, score: 0.9, sourceRefs: ["EVD-B"], authorized: true, lifecycleEligible: true, cutoffEligible: true }],
    graph: [{ nodeId: "MEM-A", rank: 1, score: 1, sourceRefs: ["EVD-A", "REL-A"], authorized: true, lifecycleEligible: true, cutoffEligible: true }]
  });
  assert.equal(fused.candidates[0].memoryId, "MEM-A");
  assert.deepEqual(fused.candidates[0].channels, ["graph", "lexical"]);
  assert.deepEqual(fused.candidates[0].sourceRefs, ["EVD-A", "REL-A"]);
  assert.match(fused.fusionHash, /^sha256:/);
});

test("rank fusion excludes unauthorized or stale channel candidates", () => {
  const fused = fuseRetrievalCandidates({
    dense: [{ memoryId: "MEM-SECRET", rank: 1, authorized: false }, { memoryId: "MEM-STALE", rank: 2, lifecycleEligible: false }],
    lexical: [{ memoryId: "MEM-OK", rank: 1, authorized: true, lifecycleEligible: true, cutoffEligible: true }]
  });
  assert.deepEqual(fused.candidates.map((candidate) => candidate.memoryId), ["MEM-OK"]);
});

test("Graph evaluator requires node recall, source coverage and zero leakage", () => {
  const evaluation = evaluateGraphRetrieval({ cases: [{ caseId: "GRAPH-001", expectedNodeIds: ["GN-R", "GN-C"], returnedNodeIds: ["GN-R", "GN-C"], expectedSourceRefs: ["LIT:p1"], returnedSourceRefs: ["LIT:p1"], returnedEdgeCount: 1 }] });
  assert.equal(evaluation.status, "passed");
  assert.equal(evaluation.metrics.meanRecall, 1);
  assert.match(evaluation.evaluationHash, /^sha256:/);
});

test("rank fusion includes structure provenance without exposing fingerprints", () => {
  const fused = fuseRetrievalCandidates({
    lexical: [{ id: "CMP-1", rank: 2, sourceRefs: ["EVD-1"] }],
    structure: [{ id: "CMP-1", rank: 1, score: 1, sourceRefs: ["EVD-1", "RXN-1"], morganFingerprint: "1010" }]
  });
  assert.deepEqual(fused.candidates[0].channels, ["lexical", "structure"]);
  assert.deepEqual(fused.candidates[0].sourceRefs, ["EVD-1", "RXN-1"]);
  assert.equal(JSON.stringify(fused).includes("1010"), false);
});

test("Fusion Verifier requires source and expected channel coverage", () => {
  const fusion = fuseRetrievalCandidates({ lexical: [{ id: "A", sourceRefs: ["SRC-1"] }], graph: [{ id: "A", sourceRefs: ["SRC-1"] }] });
  assert.equal(verifyFusedRetrieval({ fusion, expectedChannels: ["lexical", "graph"] }).classification, "correct");
  assert.equal(verifyFusedRetrieval({ fusion, expectedChannels: ["lexical", "dense", "graph"] }).classification, "insufficient-evidence");
  const unsafe = verifyFusedRetrieval({ fusion: { ...fusion, candidates: [{ ...fusion.candidates[0], sourceRefs: [] }] }, expectedChannels: ["lexical"] });
  assert.equal(unsafe.classification, "unsafe-invalid");
});
