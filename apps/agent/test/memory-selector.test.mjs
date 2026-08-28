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
