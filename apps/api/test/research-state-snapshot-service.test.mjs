import assert from "node:assert/strict";
import test from "node:test";
import { createRunConversationCompactionReceipt, createRunResearchStateSnapshot } from "../src/services/research-state-snapshot-service.mjs";

const run = { id: "RUN-1", projectId: "PRJ-1", programId: "PRG-1", researchBriefId: "BRF-1", researchBriefVersion: 1, status: "planned", stateVersion: 4, workflowProtocolId: "reaction-optimization-v1", workflowProtocolVersion: 2, informationCutoff: "2026-08-30T00:00:00Z", approvalPolicy: "researcher-gated", proposedState: {}, verifiedState: {}, budget: {} };
const checkpoint = { id: "CCP-1", runId: run.id, contextManifestId: "CTX-1", checkpointHash: "sha256:checkpoint", nextGoal: "Continue review.", snapshot: { rawContextIncluded: false, foldedContextIds: [], sourceSpanIds: [], artifactIds: [], compressionProfileVersions: [] } };
const manifest = { id: "CTX-1", runId: run.id, contextHash: "sha256:context" };
const detail = { run, contextCheckpoints: [checkpoint], contextManifests: [manifest], workflowStages: [], steps: [], artifacts: [], candidates: [], approvals: [], scientificCandidateApprovals: [], requirements: [], verificationReports: [], failureAttributions: [], recoveryAttempts: [], memoryItems: [], events: [], transitions: [], toolInvocations: [], workerInvocations: [], modelCalls: [] };
const brief = { id: "BRF-1", version: 1, title: "Brief", researchMode: "reaction-optimization", objective: "Optimize.", scope: [], exclusions: [], successCriteria: [], safetyBoundaries: [], approvedSources: [], requestedOutputs: [], informationCutoff: run.informationCutoff, approvalPolicy: "researcher-gated", researcherConfirmed: true };

test("Research State service rebuilds from Run, exact Brief and Checkpoint", async () => {
  let stored;
  const result = await createRunResearchStateSnapshot(run.id, { checkpointId: checkpoint.id, reason: "Rebuild state.", idempotencyKey: "state-1", researcherConfirmed: true }, { getRun: async () => detail, getBrief: async () => ({ versions: [brief] }), getScientificState: async () => ({}), create: async (input) => { stored = input; return { snapshot: { id: "RSS-1", ...input }, created: true }; } });
  assert.equal(result.created, true);
  assert.equal(stored.snapshot.rawPayloadIncluded, false);
  assert.equal(stored.checkpointHash, checkpoint.checkpointHash);
  assert.match(stored.sourceLedgerHash, /^sha256:/);
});

test("Conversation Compaction service stores only hashed provider references", async () => {
  const snapshot = { id: "RSS-1", runId: run.id, snapshotHash: "sha256:snapshot", snapshot: { run: { id: run.id }, recovery: { checkpointId: checkpoint.id, checkpointHash: checkpoint.checkpointHash } } };
  let stored;
  const result = await createRunConversationCompactionReceipt(run.id, { researchStateSnapshotId: snapshot.id, checkpointId: checkpoint.id, contextManifestId: manifest.id, providerProfileId: "provider-1", providerSessionRef: "session-ref", providerCompactionRef: "compaction-ref", summaryHash: `sha256:${"1".repeat(64)}`, tokensBefore: 1000, tokensAfter: 200, reason: "Continuation only.", idempotencyKey: "compaction-1", researcherConfirmed: true }, { getRun: async () => detail, getSnapshot: async () => snapshot, listProfiles: async () => [{ profileId: "provider-1", version: 1, status: "active", deploymentStatus: "available", protocol: "openai-compatible-responses", capabilities: ["structured-generation"], profileHash: "sha256:provider" }], create: async (input) => { stored = input; return { compaction: { id: "CCR-1", ...input }, created: true }; } });
  assert.equal(result.created, true);
  assert.equal(stored.receipt.platformSummaryAuthoritative, false);
  assert.equal("providerSessionRef" in stored, false);
  assert.match(stored.providerSessionRefHash, /^sha256:/);
});
