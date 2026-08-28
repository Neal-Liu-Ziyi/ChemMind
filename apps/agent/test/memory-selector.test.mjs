import assert from "node:assert/strict";
import test from "node:test";
import { decideMemorySelection, planMemorySelection } from "../src/index.mjs";

const candidates = [
  { id: "MEM-HIGH", scopeType: "project", memoryType: "semantic", content: { text: "a".repeat(300) }, sourceRefs: [], trustLevel: "verified", importance: 0.9, confidence: 0.9, createdAt: "2026-08-29T00:00:00Z" },
  { id: "MEM-MEDIUM", scopeType: "project", memoryType: "episodic", content: { text: "b".repeat(300) }, sourceRefs: [], trustLevel: "verified", importance: 0.7, confidence: 0.8, createdAt: "2026-08-29T00:00:00Z" },
  { id: "MEM-LOW", scopeType: "project", memoryType: "episodic", content: { text: "c".repeat(300) }, sourceRefs: [], trustLevel: "verified", importance: 0.4, confidence: 0.6, createdAt: "2026-08-29T00:00:00Z" }
];

test("Memory soft-budget overflow pauses for researcher instead of silently truncating", () => {
  const manifest = planMemorySelection({ candidates, softTokenBudget: 160, hardTokenLimit: 500, maxItems: 3 });
  assert.equal(manifest.status, "awaiting-researcher");
  assert.deepEqual(manifest.selectedIds, ["MEM-HIGH"]);
  assert.ok(manifest.overflowIds.length > 0);
  assert.ok(manifest.excluded.some((item) => item.reasonCode === "MEMORY_SOFT_BUDGET_EXCEEDED"));
  assert.match(manifest.selectionHash, /^sha256:/);
});

test("Researcher may accept bounded selection or expand only within hard limit", () => {
  const manifest = planMemorySelection({ candidates, softTokenBudget: 160, hardTokenLimit: 500, maxItems: 3 });
  const bounded = decideMemorySelection({ manifest, action: "use-bounded" });
  assert.deepEqual(bounded.finalSelectedIds, manifest.selectedIds);
  const expanded = decideMemorySelection({ manifest, action: "increase-budget", requestedSoftTokenBudget: 400 });
  assert.ok(expanded.finalSelectedIds.length > bounded.finalSelectedIds.length);
  assert.ok(expanded.finalSelectedTokens <= 400);
  assert.throws(() => decideMemorySelection({ manifest, action: "increase-budget", requestedSoftTokenBudget: 501 }), /hard limit/);
});

test("Memory conflict and supersession relationships cannot be silently omitted", () => {
  const relatedCandidates = [
    { ...candidates[0], content: { text: "primary" } },
    { ...candidates[1], relationOnly: true, content: { text: "opposing ".repeat(120) } }
  ];
  const manifest = planMemorySelection({
    candidates: relatedCandidates,
    relationships: [{
      id: "MER-CONFLICT",
      sourceMemoryId: "MEM-HIGH",
      targetMemoryId: "MEM-MEDIUM",
      relationshipType: "contradicts",
      rationale: "Reported outcomes disagree",
      sourceRefs: ["EVD-001", "EVD-002"],
      researcherConfirmed: true
    }],
    softTokenBudget: 128,
    hardTokenLimit: 1000,
    maxItems: 3,
    relationshipTokenBudget: 64
  });
  assert.equal(manifest.status, "awaiting-researcher");
  assert.ok(manifest.selectedIds.includes("MEM-MEDIUM"));
  assert.ok(manifest.requiredRelatedIds.includes("MEM-MEDIUM"));
  assert.ok(manifest.relationshipReviewReasons.some((item) => item.reasonCode === "MEMORY_RELATIONSHIP_SOFT_BUDGET_EXCEEDED"));
  assert.match(manifest.relationshipHash, /^sha256:/);
  const approved = decideMemorySelection({ manifest, action: "use-bounded" });
  assert.ok(approved.finalSelectedIds.includes("MEM-MEDIUM"));
});

test("Memory relationship expansion above the hard limit can only be cancelled", () => {
  const manifest = planMemorySelection({
    candidates: [
      { ...candidates[0], content: { text: "primary" } },
      { ...candidates[1], relationOnly: true, content: { text: "opposing ".repeat(600) } }
    ],
    relationships: [{ sourceMemoryId: "MEM-HIGH", targetMemoryId: "MEM-MEDIUM", relationshipType: "contradicts" }],
    softTokenBudget: 128,
    hardTokenLimit: 500,
    maxItems: 3,
    relationshipTokenBudget: 64
  });
  assert.equal(manifest.relationshipBlocked, true);
  assert.throws(
    () => decideMemorySelection({ manifest, action: "use-bounded" }),
    (error) => error.code === "MEMORY_RELATIONSHIP_HARD_LIMIT"
  );
  assert.equal(decideMemorySelection({ manifest, action: "cancel" }).status, "cancelled");
});

test("Researcher-added Memory expands its own required conflict closure", () => {
  const manifest = planMemorySelection({
    candidates: [
      { ...candidates[0], content: { text: "primary" } },
      { ...candidates[1], content: { text: "optional ".repeat(80) } },
      { ...candidates[2], relationOnly: true, content: { text: "opposing" } }
    ],
    relationships: [{
      sourceMemoryId: "MEM-MEDIUM",
      targetMemoryId: "MEM-LOW",
      relationshipType: "contradicts"
    }],
    softTokenBudget: 128,
    hardTokenLimit: 1000,
    maxItems: 4,
    relationshipTokenBudget: 200
  });
  assert.ok(manifest.overflowIds.includes("MEM-MEDIUM"));
  const decision = decideMemorySelection({
    manifest,
    action: "include-selected",
    requestedMemoryIds: ["MEM-MEDIUM"]
  });
  assert.ok(decision.finalSelectedIds.includes("MEM-MEDIUM"));
  assert.ok(decision.finalSelectedIds.includes("MEM-LOW"));
});
