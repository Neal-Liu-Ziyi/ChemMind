import crypto from "node:crypto";
import { buildConversationCompactionReceipt, buildResearchStateSnapshot, scanForSensitiveData } from "@auto-r/agent";
import { validateConversationCompactionInput, validateResearchStateSnapshotInput } from "@auto-r/contracts/agent";
import { getAgentRun } from "../repositories/agent-runtime-repository.mjs";
import { getResearchBrief } from "../repositories/research-brief-repository.mjs";
import { listModelProviderProfiles } from "../repositories/model-provider-registry-repository.mjs";
import {
  createConversationCompactionReceiptRecord,
  createResearchStateSnapshotRecord,
  getResearchStateSnapshot
} from "../repositories/research-state-snapshot-repository.mjs";
import { getRunScientificLoopInputs } from "./scientific-loop-service.mjs";

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => [key, stableValue(child)]));
  return value;
}

function hash(value) {
  return `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableValue(value))).digest("hex")}`;
}

export async function createRunResearchStateSnapshot(runId, payload, dependencies = {}) {
  const input = (dependencies.validateInput || validateResearchStateSnapshotInput)(payload);
  const detail = await (dependencies.getRun || getAgentRun)(runId);
  const checkpoint = detail.contextCheckpoints.find((item) => item.id === input.checkpointId);
  if (!checkpoint) throw new Error("Research State Checkpoint is outside this Run");
  const briefState = await (dependencies.getBrief || getResearchBrief)(detail.run.projectId);
  const brief = briefState.versions.find((item) => item.id === detail.run.researchBriefId && item.version === detail.run.researchBriefVersion);
  if (!brief) throw new Error("Research State exact Brief version is unavailable");
  const scientificState = await (dependencies.getScientificState || getRunScientificLoopInputs)(runId);
  const snapshot = (dependencies.build || buildResearchStateSnapshot)({ detail, brief, checkpoint, scientificState });
  return (dependencies.create || createResearchStateSnapshotRecord)({
    runId,
    projectId: detail.run.projectId,
    programId: detail.run.programId,
    snapshotVersion: snapshot.snapshotVersion,
    runStateVersion: snapshot.run.stateVersion,
    runStatus: snapshot.run.status,
    researchBriefId: brief.id,
    researchBriefVersion: brief.version,
    contextManifestId: checkpoint.contextManifestId,
    checkpointId: checkpoint.id,
    checkpointHash: checkpoint.checkpointHash,
    sourceLedgerHash: hash(snapshot.provenance),
    snapshot,
    snapshotHash: snapshot.snapshotHash,
    reason: input.reason,
    idempotencyKey: input.idempotencyKey
  });
}

export async function createRunConversationCompactionReceipt(runId, payload, dependencies = {}) {
  const input = (dependencies.validateInput || validateConversationCompactionInput)(payload);
  const sensitive = scanForSensitiveData({ providerSessionRef: input.providerSessionRef, providerCompactionRef: input.providerCompactionRef });
  if (!sensitive.safe) throw new Error("Conversation Compaction references contain secret-like content");
  const detail = await (dependencies.getRun || getAgentRun)(runId);
  const researchStateSnapshot = await (dependencies.getSnapshot || getResearchStateSnapshot)(input.researchStateSnapshotId);
  const checkpoint = detail.contextCheckpoints.find((item) => item.id === input.checkpointId);
  const contextManifest = detail.contextManifests.find((item) => item.id === input.contextManifestId);
  if (researchStateSnapshot.runId !== runId || !checkpoint || !contextManifest) throw new Error("Conversation Compaction records are outside this Run");
  const profiles = await (dependencies.listProfiles || listModelProviderProfiles)();
  const providerProfile = profiles.find((item) => item.profileId === input.providerProfileId && item.status === "active" && item.deploymentStatus === "available" && item.protocol === "openai-compatible-responses" && item.capabilities.includes("structured-generation"));
  if (!providerProfile) throw new Error("Conversation Compaction requires a current active Provider Profile");
  const providerSessionRefHash = hash(input.providerSessionRef);
  const providerCompactionRefHash = hash(input.providerCompactionRef);
  const receipt = (dependencies.build || buildConversationCompactionReceipt)({
    run: detail.run,
    researchStateSnapshot,
    checkpoint,
    contextManifest,
    providerProfileId: providerProfile.profileId,
    providerSessionRefHash,
    providerCompactionRefHash,
    summaryHash: input.summaryHash,
    tokensBefore: input.tokensBefore,
    tokensAfter: input.tokensAfter
  });
  return (dependencies.create || createConversationCompactionReceiptRecord)({
    runId,
    projectId: detail.run.projectId,
    researchStateSnapshotId: researchStateSnapshot.id,
    researchStateSnapshotHash: researchStateSnapshot.snapshotHash,
    checkpointId: checkpoint.id,
    checkpointHash: checkpoint.checkpointHash,
    contextManifestId: contextManifest.id,
    contextHash: contextManifest.contextHash,
    providerProfileId: providerProfile.profileId,
    providerProfileVersion: providerProfile.version,
    providerProfileHash: providerProfile.profileHash,
    providerSessionRefHash,
    providerCompactionRefHash,
    summaryHash: input.summaryHash,
    tokensBefore: input.tokensBefore,
    tokensAfter: input.tokensAfter,
    receiptVersion: receipt.receiptVersion,
    receipt,
    compactionHash: receipt.compactionHash,
    reason: input.reason,
    idempotencyKey: input.idempotencyKey
  });
}
