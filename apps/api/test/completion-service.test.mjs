import assert from "node:assert/strict";
import test from "node:test";
import { recordRunCompletion } from "../src/services/completion-service.mjs";

test("Terminal Completion replay returns the exact stored pair before a new boundary Audit", async () => {
  let auditCalled = false;
  const completion = {
    id: "CMP-1",
    runId: "RUN-1",
    completionHash: `sha256:${"a".repeat(64)}`,
    idempotencyKey: "complete-once:completion"
  };
  const episode = {
    id: "EPI-1",
    runId: "RUN-1",
    completionHash: completion.completionHash,
    idempotencyKey: "complete-once:episode"
  };
  const result = await recordRunCompletion("RUN-1", {
    idempotencyKey: "complete-once",
    researcherConfirmed: true
  }, {
    getRun: async () => ({
      run: { id: "RUN-1", status: "completed" },
      completions: [completion],
      episodePackages: [episode]
    }),
    auditEntropy: async () => { auditCalled = true; }
  });
  assert.equal(result.created, false);
  assert.equal(result.replayed, true);
  assert.equal(result.completion.id, "CMP-1");
  assert.equal(result.episode.id, "EPI-1");
  assert.equal(auditCalled, false);
});
