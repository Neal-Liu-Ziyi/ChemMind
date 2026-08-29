import assert from "node:assert/strict";
import test from "node:test";
import {
  buildPreservationContract,
  compressHistory,
  compressObservation,
  manageContext,
  validateCompressedContext
} from "../src/index.mjs";

const contract = buildPreservationContract({
  requiredIds: ["EVD-001", "MEM-001"],
  requiredSourceRefs: ["LIT:p1"],
  requiredFields: ["temperature", "unit"],
  guardrailFields: ["permission"],
  permissionRefs: ["CAP-001"],
  outputSchema: "finding-v1",
  reason: "Preserve source, chemistry units and authorization state."
});

test("Context Controller preserves required state and chooses bounded actions", () => {
  const managed = manageContext({
    items: [
      { id: "EVD-001", kind: "source-ref", required: true, sourceRefs: ["LIT:p1"], quote: "yield" },
      { id: "MEM-001", kind: "memory", required: true, sourceRefs: ["LIT:p1"], content: "lesson" },
      { id: "PAYLOAD-001", kind: "tool-output", persistable: true, value: "x".repeat(1500) }
    ],
    softTokenLimit: 128,
    hardTokenLimit: 1000,
    preservationContract: contract
  });
  assert.ok(managed.keptIds.includes("EVD-001"));
  assert.ok(managed.keptIds.includes("MEM-001"));
  assert.ok(managed.externalizedIds.includes("PAYLOAD-001"));
  assert.match(managed.controllerHash, /^sha256:/);
});

test("History and Observation compression preserve IDs, refs, units and guardrails", () => {
  const history = compressHistory({
    events: [{ id: "EVD-001", sourceRefs: ["LIT:p1"], summary: "yield" }, { id: "NOISE", summary: "irrelevant" }, { id: "MEM-001", negativeEvidence: "no conversion", permission: "CAP-001" }],
    preservationContract: contract,
    maxTokens: 300
  });
  assert.ok(history.summary.includes("EVD-001"));
  assert.ok(history.summary.includes("MEM-001"));
  const observation = compressObservation({ task: { requiredFields: ["temperature", "unit"] }, observation: { evidenceId: "EVD-001", memoryId: "MEM-001", temperature: 80, unit: "C", sourceRefs: ["LIT:p1"], irrelevant: "z".repeat(3000) }, preservationContract: contract, maxTokens: 200 });
  assert.equal(observation.observation.temperature, 80);
  assert.ok(observation.externalized.length > 0);
  assert.doesNotThrow(() => validateCompressedContext({ compressed: observation, preservationContract: contract }));
});

test("Compression fails closed on missing preservation fields", () => {
  const compressed = { preservationContractHash: contract.contractHash, observation: { temperature: 80, unit: "C" } };
  assert.throws(() => validateCompressedContext({ compressed, preservationContract: contract }), (error) => error.code === "CONTEXT_COMPRESSION_INVARIANT_FAILED");
});
