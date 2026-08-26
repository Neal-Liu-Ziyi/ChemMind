import assert from "node:assert/strict";
import test from "node:test";
import {
  assertWorkflowTransition,
  listAgentDefinitions,
  listWorkflowProtocols
} from "../src/index.mjs";

test("initial Agent definitions are short, complete, and permission-bounded", () => {
  const definitions = listAgentDefinitions();
  assert.equal(definitions.length, 4);
  for (const definition of definitions) {
    assert.equal(definition.lint.valid, true, `${definition.roleId}: ${definition.lint.errors}`);
    assert.ok(definition.tokenEstimate < 1500, `${definition.roleId} prompt is too long`);
    assert.match(definition.contentHash, /^[a-f0-9]{64}$/);
  }
});

test("reaction optimization Workflow permits governed transitions and rejects bypass", () => {
  const protocol = listWorkflowProtocols()[0];
  assert.equal(protocol.researchMode, "reaction-optimization");
  assert.doesNotThrow(() => assertWorkflowTransition(protocol, "created", "planned"));
  assert.doesNotThrow(() => assertWorkflowTransition(protocol, "planned", "waiting-for-researcher"));
  assert.throws(
    () => assertWorkflowTransition(protocol, "created", "completed"),
    (error) => error.code === "ILLEGAL_WORKFLOW_TRANSITION"
  );
});
