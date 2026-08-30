import { buildProgramGraphLandscape, verifyProgramGraphLandscape } from "@auto-r/agent";
import { validateProgramGraphLandscapeCreateInput, validateProgramGraphLandscapeDecisionInput } from "@auto-r/contracts/agent";
import { listProgramGraphLandscapeSource } from "../repositories/agent-graph-repository.mjs";
import { createProgramGraphLandscapeSummary, decideProgramGraphLandscapeSummary, listProgramGraphLandscapeSummaries } from "../repositories/program-graph-landscape-repository.mjs";
import { listPrograms } from "../repositories/research-state-repository.mjs";

export async function getProgramGraphLandscape(programId) {
  return { summaries: await listProgramGraphLandscapeSummaries(programId) };
}

export async function createProgramGraphLandscape(programId, payload, dependencies = {}) {
  const input = (dependencies.validate || validateProgramGraphLandscapeCreateInput)(payload);
  const programs = await (dependencies.listPrograms || listPrograms)();
  const program = programs.find((item) => item.id === programId);
  if (!program) throw new Error("Research Program not found");
  if (program.status !== "active") throw new Error("Archived Research Programs cannot create Graph Landscape Summaries");
  const source = await (dependencies.loadSource || listProgramGraphLandscapeSource)({ programId, projectIds: input.projectIds, informationCutoff: input.informationCutoff });
  if (!source.nodes.length) throw new Error("Program Graph Landscape requires at least one eligible source-grounded Graph Node");
  const candidate = (dependencies.build || buildProgramGraphLandscape)({ programId, projectIds: input.projectIds, informationCutoff: input.informationCutoff, nodes: source.nodes, edges: source.edges });
  const verification = (dependencies.verify || verifyProgramGraphLandscape)({ candidate, programId, projectIds: input.projectIds, informationCutoff: input.informationCutoff, nodes: source.nodes, edges: source.edges });
  if (verification.status !== "passed") throw new Error("Program Graph Landscape failed independent Verification");
  return (dependencies.create || createProgramGraphLandscapeSummary)({ programId, projectIds: input.projectIds, informationCutoff: input.informationCutoff, candidate, verification, reason: input.reason, createdBy: "harness", researcherConfirmed: true, idempotencyKey: input.idempotencyKey });
}

export async function decideProgramGraphLandscape(summaryId, payload, dependencies = {}) {
  const input = (dependencies.validate || validateProgramGraphLandscapeDecisionInput)(payload);
  return (dependencies.decide || decideProgramGraphLandscapeSummary)({ summaryId, decision: input.decision, expectedSummaryHash: input.expectedSummaryHash, expectedVerificationHash: input.expectedVerificationHash, reason: input.reason, createdBy: "researcher", researcherConfirmed: true, idempotencyKey: input.idempotencyKey });
}
