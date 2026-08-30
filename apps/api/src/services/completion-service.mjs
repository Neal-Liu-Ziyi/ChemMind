import { assessRunCompletion, buildEpisodePackageManifest, inventoryCompletionResources } from "@auto-r/agent";
import { getAgentRun } from "../repositories/agent-runtime-repository.mjs";
import {
  createCompletionRecord,
  createEpisodePackage,
  finalizeEligibleRunCompletion
} from "../repositories/completion-repository.mjs";
import { getRunSecurityStatus } from "../repositories/agent-security-repository.mjs";
import { listRecoveryJobs } from "../repositories/recovery-job-repository.mjs";
import { triggerRunContextReflection } from "./context-delta-evaluation-service.mjs";
import { runAutomaticEntropyAudit } from "./operations-audit-service.mjs";

export async function recordRunCompletion(runId, payload = {}, dependencies = {}) {
  let detail = await (dependencies.getRun || getAgentRun)(runId);
  const requestedBaseKey = String(payload.idempotencyKey || "").trim();
  if (requestedBaseKey) {
    const existingCompletion = (detail.completions || [])
      .find((record) => record.idempotencyKey === `${requestedBaseKey}:completion`);
    const existingEpisode = (detail.episodePackages || [])
      .find((record) => record.idempotencyKey === `${requestedBaseKey}:episode`);
    if (existingCompletion || existingEpisode) {
      if (!existingCompletion || !existingEpisode
        || existingEpisode.completionHash !== existingCompletion.completionHash) {
        throw new Error("Completion replay found an incomplete or conflicting ledger pair");
      }
      return {
        completion: existingCompletion,
        episode: existingEpisode,
        created: false,
        replayed: true
      };
    }
  }
  const [security, recovery] = await Promise.all([
    (dependencies.getSecurity || getRunSecurityStatus)(runId),
    (dependencies.getRecovery || listRecoveryJobs)({ runId })
  ]);
  const shouldAuditEntropy = Boolean(dependencies.auditEntropy)
    || (!dependencies.createCompletion && !dependencies.createEpisode);
  if (shouldAuditEntropy) {
    await (dependencies.auditEntropy || runAutomaticEntropyAudit)(runId, {
      boundaryType: "completion",
      boundaryId: String(payload.idempotencyKey || `state-${detail.run.stateVersion}`)
    });
    detail = await (dependencies.getRun || getAgentRun)(runId);
  }
  const inventory = (dependencies.inventoryResources || inventoryCompletionResources)({ detail, security, recovery });
  const resourceState = { ...inventory.counts, version: inventory.version, inventoryHash: inventory.inventoryHash };
  const outcomeRecordPresent = Boolean(detail.run.outcome || String(payload.outcomeRecordHash || "").match(/^sha256:[a-f0-9]{64}$/));
  const assessment = assessRunCompletion({
    detail,
    resourceState,
    researcherAcceptedLimited: payload.researcherAcceptedLimited === true,
    outcomeRecordPresent
  });
  const baseKey = String(payload.idempotencyKey || `completion:${runId}:${assessment.completionHash}`).trim();
  const completionInput = {
    runId,
    projectId: detail.run.projectId,
    completionVersion: assessment.completionVersion,
    eligible: assessment.eligible,
    outcome: assessment.outcome,
    reasons: assessment.reasons,
    unresolvedRequirementIds: assessment.unresolvedRequirementIds,
    pendingApprovalIds: assessment.pendingApprovalIds,
    unresolvedFindingCount: assessment.unresolvedFindingCount,
    activeResources: assessment.activeResources,
    outcomeRecordPresent: assessment.outcomeRecordPresent,
    completionHash: assessment.completionHash,
    reason: String(payload.reason || "Harness completion assessment.").trim(),
    createdBy: "harness",
    idempotencyKey: `${baseKey}:completion`
  };
  const episodeManifest = buildEpisodePackageManifest({
    detail,
    completion: assessment
  });
  const episodeInput = {
    runId,
    projectId: detail.run.projectId,
    packageVersion: episodeManifest.packageVersion,
    manifest: episodeManifest,
    manifestHash: episodeManifest.manifestHash,
    completionHash: assessment.completionHash,
    createdBy: "harness",
    idempotencyKey: `${baseKey}:episode`
  };
  if (assessment.eligible && !dependencies.createCompletion && !dependencies.createEpisode) {
    if (payload.researcherConfirmed !== true) throw new Error("Researcher confirmation is required to finalize an eligible Run");
    const finalized=await finalizeEligibleRunCompletion({ completion: completionInput, episode: episodeInput });
    let reflection;
    try{reflection=await(dependencies.triggerReflection||triggerRunContextReflection)(runId);}catch(error){reflection={status:"failed",errorCode:error.code||"CONTEXT_REFLECTION_FAILED"};}
    return {...finalized,reflection};
  }
  const createCompletion = dependencies.createCompletion || createCompletionRecord;
  const completion = await createCompletion(completionInput);
  const createEpisode = dependencies.createEpisode || createEpisodePackage;
  const episode = await createEpisode(episodeInput);
  return { completion: completion.completion || completion, episode: episode.episode || episode, created: Boolean(completion.created && episode.created) };
}
