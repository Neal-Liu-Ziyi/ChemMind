import assert from "node:assert/strict";
import test from "node:test";
import { buildConversationCompactionReceipt, buildResearchStateSnapshot } from "../src/index.mjs";

const run = { id: "RUN-1", projectId: "PRJ-1", programId: "PRG-1", researchBriefId: "BRF-1", researchBriefVersion: 2, status: "waiting-for-researcher", stateVersion: 8, workflowProtocolId: "reaction-optimization-v1", workflowProtocolVersion: 2, informationCutoff: "2026-08-30T00:00:00Z", approvalPolicy: "researcher-gated", proposedState: { page: 2 }, verifiedState: { planApproved: true }, budget: { maxTokens: 1000 } };
const brief = { id: "BRF-1", version: 2, title: "Optimize coupling", researchMode: "reaction-optimization", objective: "Improve yield.", scope: ["Suzuki"], exclusions: ["No autonomous wet lab"], successCriteria: ["Source-grounded"], safetyBoundaries: ["Researcher approval"], approvedSources: ["program-library"], requestedOutputs: ["hypothesis-drafts"], informationCutoff: run.informationCutoff, approvalPolicy: "researcher-gated", researcherConfirmed: true };
const checkpoint = { id: "CCP-1", runId: run.id, contextManifestId: "CTX-1", checkpointHash: "sha256:checkpoint", nextGoal: "Review the proposal.", snapshot: { rawContextIncluded: false, foldedContextIds: [], sourceSpanIds: ["LIT:p1"], artifactIds: ["ART-1"], compressionProfileVersions: ["literature-observation-v1"] } };
const detail = { run, workflowStages: [{ id: "WFS-1", stageIndex: 0, stageId: "scope", status: "completed", artifactIds: ["ART-1"], verificationIds: ["VRF-1"], approvalIds: ["APR-1"], candidateVersionIds: [] }], steps: [{ id: "STEP-1", status: "completed" }], artifacts: [{ id: "ART-1", status: "approved", content: { variables: { temperature: 80, unit: "C" }, unknowns: ["concentration"] } }], candidates: [], approvals: [{ id: "APR-2", status: "pending" }], scientificCandidateApprovals: [], requirements: [{ id: "REQ-1", status: "verified" }, { id: "REQ-2", status: "pending" }], verificationReports: [], failureAttributions: [], recoveryAttempts: [], memoryItems: [], events: [{ id: "ASE-1" }], transitions: [{ id: "WFT-1" }], toolInvocations: [], workerInvocations: [], modelCalls: [], contextManifests: [{ id: "CTX-1" }], contextCheckpoints: [checkpoint] };

test("Research State Snapshot is rebuilt from authoritative ledgers without raw payload", () => {
  const snapshot = buildResearchStateSnapshot({ detail, brief, checkpoint, scientificState: { hypotheses: [{ id: "HYP-1", status: "active" }], approvedProposals: [], approvedAnalyses: [], experimentResults: [] } });
  assert.deepEqual(snapshot.scientificState.activeHypothesisIds, ["HYP-1"]);
  assert.deepEqual(snapshot.review.pendingApprovalIds, ["APR-2"]);
  assert.equal(snapshot.variables[0].value, 80);
  assert.equal(snapshot.knownUnknowns[0].value, "concentration");
  assert.equal(snapshot.rawPayloadIncluded, false);
  assert.match(snapshot.snapshotHash, /^sha256:/);
});

test("Conversation Compaction receipt keeps only hashes and no authority", () => {
  const snapshot = { id: "RSS-1", ...buildResearchStateSnapshot({ detail, brief, checkpoint, scientificState: {} }) };
  const receipt = buildConversationCompactionReceipt({ run, researchStateSnapshot: snapshot, checkpoint, contextManifest: { id: "CTX-1", runId: run.id, contextHash: "sha256:context" }, providerProfileId: "configured-general-llm", providerSessionRefHash: `sha256:${"1".repeat(64)}`, providerCompactionRefHash: `sha256:${"2".repeat(64)}`, summaryHash: `sha256:${"3".repeat(64)}`, tokensBefore: 10000, tokensAfter: 2000 });
  assert.equal(receipt.platformSummaryAuthoritative, false);
  assert.equal(receipt.summaryContentStored, false);
  assert.equal(receipt.oldTokensReusable, false);
  assert.equal(receipt.tokenReductionRatio, 0.8);
  assert.match(receipt.compactionHash, /^sha256:/);
});
