import assert from "node:assert/strict";
import test from "node:test";
import { assertWorkflowStageTransition, WORKFLOW_STAGE_STATUSES } from "../src/index.mjs";

test("Workflow Stage state permits governed progress and blocks skipping completed state", () => {
  assert.ok(WORKFLOW_STAGE_STATUSES.includes("waiting-approval"));
  assert.doesNotThrow(() => assertWorkflowStageTransition("pending", "ready"));
  assert.doesNotThrow(() => assertWorkflowStageTransition("ready", "waiting-approval"));
  assert.doesNotThrow(() => assertWorkflowStageTransition("waiting-approval", "completed"));
  assert.throws(
    () => assertWorkflowStageTransition("pending", "completed"),
    (error) => error.code === "ILLEGAL_WORKFLOW_STAGE_TRANSITION"
  );
  assert.throws(
    () => assertWorkflowStageTransition("completed", "ready"),
    (error) => error.code === "ILLEGAL_WORKFLOW_STAGE_TRANSITION"
  );
});
