import assert from "node:assert/strict";
import crypto from "node:crypto";
import test from "node:test";
import { buildEpisodeFileExport, EPISODE_EXPORT_VERSION } from "../src/index.mjs";

const stable = (value) => Array.isArray(value)
  ? value.map(stable)
  : value && typeof value === "object"
    ? Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => [key, stable(child)]))
    : value;
const digest = (value) => `sha256:${crypto.createHash("sha256").update(JSON.stringify(stable(value))).digest("hex")}`;

function fixture() {
  const manifestBody = {
    packageVersion: "episode-package-v1",
    runId: "RUN-1",
    harnessLevel: "H4",
    harnessProfile: {
      profileVersion: "harness-ladder-profile-v1",
      level: "H4",
      experimentalLayers: { modelAndTask: true },
      safetyInvariants: { credentialAndSecretRedaction: true }
    },
    harnessProfileHash: `sha256:${"b".repeat(64)}`,
    observedHarnessLayers: { modelAndTask: true },
    factorManifest: {
      taskHash: `sha256:${"1".repeat(64)}`,
      modelHash: `sha256:${"2".repeat(64)}`,
      initialDataHash: `sha256:${"3".repeat(64)}`,
      environmentHash: `sha256:${"4".repeat(64)}`,
      evaluatorHash: `sha256:${"5".repeat(64)}`,
      taskManifest: { objective: "Bounded chemistry research" },
      modelManifest: { providerRef: "provider-profile-hash" },
      initialDataManifest: { projectId: "PRJ-1" },
      environmentManifest: { runtimeProfile: "auto-r-local-runtime-v1" },
      evaluatorManifest: { evaluatorVersion: "episode-evaluator-v1" }
    },
    resourceInventory: { activeResources: 0 },
    evaluationMetrics: { taskSuccess: true },
    traceCounts: { steps: 1 }
  };
  const manifestHash = digest(manifestBody);
  const episode = {
    id: "EPI-1",
    runId: "RUN-1",
    projectId: "PRJ-1",
    completionHash: `sha256:${"c".repeat(64)}`,
    manifestHash,
    manifest: { ...manifestBody, manifestHash }
  };
  const detail = {
    run: {
      id: "RUN-1",
      projectId: "PRJ-1",
      programId: "PRG-1",
      researchMode: "reaction-optimization",
      researchBriefId: "BRF-1",
      researchBriefVersion: 1,
      workflowProtocolId: "reaction-optimization-v2",
      workflowProtocolVersion: 2,
      informationCutoff: "2026-08-30T00:00:00.000Z",
      runInstruction: "Use approved sources and preserve unknowns.",
      budget: { maxTokens: 1000 },
      componentVersions: { harness: "v1" },
      status: "completed",
      outcome: "autonomous_verified_success"
    },
    requirements: [{ id: "REQ-1", requirementType: "workflow", status: "verified" }],
    transitions: [{ id: "TR-1", fromState: "verifying", toState: "completed" }],
    workflowStageEvents: [],
    candidateActions: [],
    teamPlans: [],
    capabilityRequests: [],
    capabilityDecisions: [],
    capabilityAuthorizations: [],
    capabilityLoads: [],
    capabilityLifecycleEvents: [],
    skillRequests: [],
    skillDecisions: [],
    skillAuthorizations: [],
    skillLoads: [],
    skillLifecycleEvents: [],
    toolInvocations: [{ id: "TIV-1", toolId: "search", status: "succeeded", requestHash: "sha256:req", input: { rawPayload: "must-not-export" } }],
    workerInvocations: [],
    contextManifests: [{ id: "CTX-1", contextHash: "sha256:ctx", context: { hiddenReasoning: "must-not-export" } }],
    contextContractEvaluations: [],
    memoryManifests: [],
    memoryItems: [{ id: "MEM-1", scopeType: "run-shared", contentHash: "sha256:mem", content: { rawObservation: "must-not-export" } }],
    contextManagementEvents: [],
    contextBranches: [],
    contextFolds: [],
    contextCheckpoints: [],
    contextResumeEvents: [],
    contextCompressionRecords: [],
    contextDeltas: [],
    artifacts: [],
    candidates: [],
    graphQueryAudits: [],
    retrievalFusionAudits: [],
    proposalExperimentLinks: [],
    failureAttributions: [],
    recoveryAttempts: [],
    recoveryJobs: [],
    verificationReports: [],
    fusionVerifications: [],
    approvals: [],
    scientificCandidateApprovals: [],
    requirementReviewEvents: [],
    humanInterventions: [],
    entropyAudits: [],
    entropyCleanupActions: [],
    completions: [{ id: "CMP-1", completionHash: episode.completionHash, eligible: true }]
  };
  return { detail, episode };
}

test("Episode export materializes the complete deterministic safe file set", () => {
  const exported = buildEpisodeFileExport(fixture());
  assert.equal(exported.exportVersion, EPISODE_EXPORT_VERSION);
  assert.equal(exported.fileManifest.length, 13);
  assert.equal(Object.keys(exported.files).length, 14);
  assert.ok(exported.fileManifest.every((file) => file.sha256.startsWith("sha256:")));
  assert.match(exported.bundleHash, /^sha256:[a-f0-9]{64}$/);
  const allContent = Object.values(exported.files).join("\n");
  assert.doesNotMatch(allContent, /must-not-export/);
  assert.match(allContent, /tool-invocation/);
});

test("Episode export fails closed on secret-like task content and Manifest drift", () => {
  const secret = fixture();
  secret.detail.run.runInstruction = "Use sk-1234567890abcdefghijklmnop";
  assert.throws(() => buildEpisodeFileExport(secret), /sensitive data/);
  const drifted = fixture();
  drifted.episode.manifest.outcome = "changed";
  assert.throws(() => buildEpisodeFileExport(drifted), /hash drift/);
});
