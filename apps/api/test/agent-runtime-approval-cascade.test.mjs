import assert from "node:assert/strict";
import test from "node:test";
import { cancelPendingScientificApprovalSiblingsWithClient } from "../src/repositories/agent-runtime-repository.mjs";

test("rejecting one scientific record cancels sibling reviews and rejects their artifacts", async () => {
  const calls = [];
  const client = {
    query: async (sql, values) => {
      calls.push({ sql, values });
      if (sql.includes("UPDATE agent_approval_requests")) return { rowCount: 1, rows: [{ id: "APR-SIBLING", artifact_id: "ART-SIBLING" }] };
      return { rowCount: 1, rows: [] };
    }
  };
  const cancelled = await cancelPendingScientificApprovalSiblingsWithClient(client, "RUN-1", "APR-DECIDED");
  assert.deepEqual(cancelled, [{ id: "APR-SIBLING", artifact_id: "ART-SIBLING" }]);
  assert.deepEqual(calls[0].values, ["RUN-1", "APR-DECIDED"]);
  assert.match(calls[0].sql, /status = 'cancelled'/);
  assert.deepEqual(calls[1].values, ["RUN-1", ["ART-SIBLING"]]);
  assert.match(calls[1].sql, /status = 'rejected'/);
  assert.match(calls[2].sql, /agent_session_events/);
  assert.equal(calls[2].values[3], "approval-cancelled");
});
