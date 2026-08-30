import crypto from "node:crypto";
import { CANDIDATE_REGENERATOR_VERSION, CANDIDATE_REGENERATION_VERIFIER_VERSION } from "./candidate-regeneration.mjs";
import { CANDIDATE_REPLAN_GENERATOR_VERSION, CANDIDATE_REPLAN_GENERATION_VERIFIER_VERSION } from "./candidate-replan-generation.mjs";
import { CANDIDATE_CRITICAL_GENERATOR_VERSION, CANDIDATE_CRITICAL_VERIFIER_VERSION } from "./candidate-critical-generation.mjs";
import { CANDIDATE_EVIDENCE_CRITICAL_GENERATOR_VERSION, CANDIDATE_EVIDENCE_CRITICAL_VERIFIER_VERSION } from "./candidate-evidence-generation.mjs";
import { CANDIDATE_EVIDENCE_REPLAN_GENERATOR_VERSION, CANDIDATE_EVIDENCE_REPLAN_VERIFIER_VERSION } from "./candidate-evidence-replan-generation.mjs";
import { CANDIDATE_EVIDENCE_REGENERATOR_VERSION, CANDIDATE_EVIDENCE_REGENERATION_VERIFIER_VERSION } from "./candidate-evidence-retrieval-regeneration.mjs";
import { CANDIDATE_STRUCTURED_CRITICAL_GENERATOR_VERSION, CANDIDATE_STRUCTURED_CRITICAL_VERIFIER_VERSION } from "./candidate-structured-critical-generation.mjs";
import { CANDIDATE_STRUCTURED_REPLAN_GENERATOR_VERSION, CANDIDATE_STRUCTURED_REPLAN_VERIFIER_VERSION } from "./candidate-structured-replan-generation.mjs";
import { CANDIDATE_STRUCTURED_REGENERATOR_VERSION, CANDIDATE_STRUCTURED_REGENERATION_VERIFIER_VERSION } from "./candidate-structured-retrieval-regeneration.mjs";
import { CANDIDATE_HYPOTHESIS_CRITICAL_GENERATOR_VERSION, CANDIDATE_HYPOTHESIS_CRITICAL_VERIFIER_VERSION } from "./candidate-hypothesis-critical-generation.mjs";
import { CANDIDATE_HYPOTHESIS_REPLAN_GENERATOR_VERSION, CANDIDATE_HYPOTHESIS_REPLAN_VERIFIER_VERSION } from "./candidate-hypothesis-replan-generation.mjs";
import { CANDIDATE_HYPOTHESIS_REGENERATOR_VERSION, CANDIDATE_HYPOTHESIS_REGENERATION_VERIFIER_VERSION } from "./candidate-hypothesis-retrieval-regeneration.mjs";
import { CANDIDATE_PROPOSAL_CRITICAL_GENERATOR_VERSION, CANDIDATE_PROPOSAL_CRITICAL_VERIFIER_VERSION } from "./candidate-proposal-critical-generation.mjs";
import { CANDIDATE_PROPOSAL_REPLAN_GENERATOR_VERSION, CANDIDATE_PROPOSAL_REPLAN_VERIFIER_VERSION } from "./candidate-proposal-replan-generation.mjs";
import { CANDIDATE_PROPOSAL_REGENERATOR_VERSION, CANDIDATE_PROPOSAL_REGENERATION_VERIFIER_VERSION } from "./candidate-proposal-retrieval-regeneration.mjs";
import { CANDIDATE_RESULT_ANALYSIS_CRITICAL_GENERATOR_VERSION, CANDIDATE_RESULT_ANALYSIS_CRITICAL_VERIFIER_VERSION } from "./candidate-result-analysis-critical-generation.mjs";
import { CANDIDATE_RESULT_ANALYSIS_REPLAN_GENERATOR_VERSION, CANDIDATE_RESULT_ANALYSIS_REPLAN_VERIFIER_VERSION } from "./candidate-result-analysis-replan-generation.mjs";
import { CANDIDATE_RESULT_ANALYSIS_REGENERATOR_VERSION, CANDIDATE_RESULT_ANALYSIS_REGENERATION_VERIFIER_VERSION } from "./candidate-result-analysis-retrieval-regeneration.mjs";

export const CANDIDATE_GENERATOR_PROFILE_VERSION = "candidate-generator-profile-v1";
export const CANDIDATE_GENERATOR_ROUTER_VERSION = "candidate-generator-router-v1";

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => [key, stableValue(child)]));
  return value;
}

const hash = (value) => `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableValue(value))).digest("hex")}`;
const unique = (values) => [...new Set(values || [])].sort();

const BASE_PROFILES = Object.freeze([
  {
    profileId: "source-grounded-finding-regenerator",
    version: 1,
    adapterType: "deterministic",
    artifactType: "finding",
    routes: ["retrieve"],
    requiredInputTypes: ["approved-retrieval-return", "candidate-version", "finding"],
    allowedOutputFields: ["summary", "claims", "unknowns"],
    generatorVersion: CANDIDATE_REGENERATOR_VERSION,
    verifierVersion: CANDIDATE_REGENERATION_VERIFIER_VERSION,
    trustLevel: "evaluated",
    evaluationStatus: "passed",
    status: "active",
    priority: 100,
    modelExecution: false,
    toolExecution: false
  },
  {
    profileId: "approved-replan-task-plan-generator",
    version: 1,
    adapterType: "deterministic",
    artifactType: "task-plan",
    routes: ["replan"],
    requiredInputTypes: ["approved-replan-decision", "candidate-version", "finding", "replan-return"],
    allowedOutputFields: ["stages", "dependencies", "stopConditions"],
    generatorVersion: CANDIDATE_REPLAN_GENERATOR_VERSION,
    verifierVersion: CANDIDATE_REPLAN_GENERATION_VERIFIER_VERSION,
    trustLevel: "evaluated",
    evaluationStatus: "passed",
    status: "active",
    priority: 100,
    modelExecution: false,
    toolExecution: false
  },
  {
    profileId: "critical-task-plan-generator",
    version: 1,
    adapterType: "deterministic",
    artifactType: "task-plan",
    routes: ["regenerate"],
    requiredInputTypes: ["approved-research-brief", "candidate-version", "finding", "workflow-snapshot"],
    allowedOutputFields: ["__fullReplacement__"],
    generatorVersion: CANDIDATE_CRITICAL_GENERATOR_VERSION,
    verifierVersion: CANDIDATE_CRITICAL_VERIFIER_VERSION,
    trustLevel: "evaluated",
    evaluationStatus: "passed",
    status: "active",
    priority: 100,
    modelExecution: false,
    toolExecution: false
  },
  {
    profileId: "critical-evidence-draft-generator",
    version: 1,
    adapterType: "deterministic",
    artifactType: "evidence-draft",
    routes: ["regenerate"],
    requiredInputTypes: ["approved-research-brief", "candidate-version", "finding", "verified-source-spans"],
    allowedOutputFields: ["__fullReplacement__"],
    generatorVersion: CANDIDATE_EVIDENCE_CRITICAL_GENERATOR_VERSION,
    verifierVersion: CANDIDATE_EVIDENCE_CRITICAL_VERIFIER_VERSION,
    trustLevel: "evaluated",
    evaluationStatus: "passed",
    status: "active",
    priority: 100,
    modelExecution: false,
    toolExecution: false
  },
  {
    profileId: "approved-replan-evidence-draft-generator",
    version: 1,
    adapterType: "deterministic",
    artifactType: "evidence-draft",
    routes: ["replan"],
    requiredInputTypes: ["approved-replan-decision", "approved-research-brief", "candidate-version", "finding", "replan-return", "verified-source-spans"],
    allowedOutputFields: ["title", "summary", "limitations", "sourceCitations"],
    generatorVersion: CANDIDATE_EVIDENCE_REPLAN_GENERATOR_VERSION,
    verifierVersion: CANDIDATE_EVIDENCE_REPLAN_VERIFIER_VERSION,
    trustLevel: "evaluated",
    evaluationStatus: "passed",
    status: "active",
    priority: 100,
    modelExecution: false,
    toolExecution: false
  },
  {
    profileId: "source-grounded-evidence-draft-regenerator",
    version: 1,
    adapterType: "deterministic",
    artifactType: "evidence-draft",
    routes: ["retrieve"],
    requiredInputTypes: ["approved-retrieval-return", "candidate-version", "finding"],
    allowedOutputFields: ["title", "summary", "limitations", "sourceCitations"],
    generatorVersion: CANDIDATE_EVIDENCE_REGENERATOR_VERSION,
    verifierVersion: CANDIDATE_EVIDENCE_REGENERATION_VERIFIER_VERSION,
    trustLevel: "evaluated",
    evaluationStatus: "passed",
    status: "active",
    priority: 100,
    modelExecution: false,
    toolExecution: false
  },
  {
    profileId: "critical-structured-extraction-generator",
    version: 1,
    adapterType: "deterministic",
    artifactType: "structured-extraction",
    routes: ["regenerate"],
    requiredInputTypes: ["approved-research-brief", "candidate-version", "finding", "verified-source-spans"],
    allowedOutputFields: ["__fullReplacement__"],
    generatorVersion: CANDIDATE_STRUCTURED_CRITICAL_GENERATOR_VERSION,
    verifierVersion: CANDIDATE_STRUCTURED_CRITICAL_VERIFIER_VERSION,
    trustLevel: "evaluated",
    evaluationStatus: "passed",
    status: "active",
    priority: 100,
    modelExecution: false,
    toolExecution: false
  },
  {
    profileId: "approved-replan-structured-extraction-generator",
    version: 1,
    adapterType: "deterministic",
    artifactType: "structured-extraction",
    routes: ["replan"],
    requiredInputTypes: ["approved-replan-decision", "approved-research-brief", "candidate-version", "finding", "replan-return", "verified-source-spans"],
    allowedOutputFields: ["components", "conditions", "unknowns", "sourceCitations", "citationReports", "extractionVersions", "sourceCandidateContentUsed"],
    generatorVersion: CANDIDATE_STRUCTURED_REPLAN_GENERATOR_VERSION,
    verifierVersion: CANDIDATE_STRUCTURED_REPLAN_VERIFIER_VERSION,
    trustLevel: "evaluated",
    evaluationStatus: "passed",
    status: "active",
    priority: 100,
    modelExecution: false,
    toolExecution: false
  },
  {
    profileId: "source-grounded-structured-extraction-regenerator",
    version: 1,
    adapterType: "deterministic",
    artifactType: "structured-extraction",
    routes: ["retrieve"],
    requiredInputTypes: ["approved-retrieval-return", "candidate-version", "finding"],
    allowedOutputFields: ["components", "conditions", "unknowns", "sourceCitations", "citationReports", "extractionVersions", "sourceCandidateContentUsed"],
    generatorVersion: CANDIDATE_STRUCTURED_REGENERATOR_VERSION,
    verifierVersion: CANDIDATE_STRUCTURED_REGENERATION_VERIFIER_VERSION,
    trustLevel: "evaluated",
    evaluationStatus: "passed",
    status: "active",
    priority: 100,
    modelExecution: false,
    toolExecution: false
  },
  {
    profileId: "critical-hypothesis-draft-generator",
    version: 1,
    adapterType: "deterministic",
    artifactType: "hypothesis-draft",
    routes: ["regenerate"],
    requiredInputTypes: ["approved-evidence-draft", "approved-research-brief", "candidate-version", "finding"],
    allowedOutputFields: ["__fullReplacement__"],
    generatorVersion: CANDIDATE_HYPOTHESIS_CRITICAL_GENERATOR_VERSION,
    verifierVersion: CANDIDATE_HYPOTHESIS_CRITICAL_VERIFIER_VERSION,
    trustLevel: "evaluated",
    evaluationStatus: "passed",
    status: "active",
    priority: 100,
    modelExecution: false,
    toolExecution: false
  },
  {
    profileId: "approved-replan-hypothesis-draft-generator",
    version: 1,
    adapterType: "deterministic",
    artifactType: "hypothesis-draft",
    routes: ["replan"],
    requiredInputTypes: ["approved-evidence-draft", "approved-replan-decision", "approved-research-brief", "candidate-version", "finding", "replan-return"],
    allowedOutputFields: ["draftVersion", "runId", "title", "statement", "status", "confidence", "evidenceDraftArtifactId", "evidenceLinks", "opposingEvidenceLinks", "sourceSpanIds", "variables", "limitations", "formalRecordWritten", "assertionStatus", "causalStatus", "falsifiers", "sourceCitations", "sourceCandidateContentUsed"],
    generatorVersion: CANDIDATE_HYPOTHESIS_REPLAN_GENERATOR_VERSION,
    verifierVersion: CANDIDATE_HYPOTHESIS_REPLAN_VERIFIER_VERSION,
    trustLevel: "evaluated",
    evaluationStatus: "passed",
    status: "active",
    priority: 100,
    modelExecution: false,
    toolExecution: false
  },
  {
    profileId: "source-supported-hypothesis-draft-regenerator",
    version: 1,
    adapterType: "deterministic",
    artifactType: "hypothesis-draft",
    routes: ["retrieve"],
    requiredInputTypes: ["approved-evidence-draft", "approved-retrieval-return", "candidate-version", "finding"],
    allowedOutputFields: ["draftVersion", "runId", "title", "statement", "status", "confidence", "evidenceDraftArtifactId", "evidenceLinks", "opposingEvidenceLinks", "sourceSpanIds", "variables", "limitations", "formalRecordWritten", "assertionStatus", "causalStatus", "falsifiers", "sourceCitations", "sourceCandidateContentUsed", "additionalEvidenceLinks", "retrievalSupport"],
    generatorVersion: CANDIDATE_HYPOTHESIS_REGENERATOR_VERSION,
    verifierVersion: CANDIDATE_HYPOTHESIS_REGENERATION_VERIFIER_VERSION,
    trustLevel: "evaluated",
    evaluationStatus: "passed",
    status: "active",
    priority: 100,
    modelExecution: false,
    toolExecution: false
  },
  {
    profileId: "critical-experiment-proposal-generator",
    version: 1,
    adapterType: "deterministic",
    artifactType: "experiment-proposal",
    routes: ["regenerate"],
    requiredInputTypes: ["active-formal-hypothesis", "approved-research-brief", "candidate-version", "finding", "researcher-confirmed-experiment-design"],
    allowedOutputFields: ["__fullReplacement__"],
    generatorVersion: CANDIDATE_PROPOSAL_CRITICAL_GENERATOR_VERSION,
    verifierVersion: CANDIDATE_PROPOSAL_CRITICAL_VERIFIER_VERSION,
    trustLevel: "evaluated",
    evaluationStatus: "passed",
    status: "active",
    priority: 100,
    modelExecution: false,
    toolExecution: false
  },
  {
    profileId: "approved-replan-experiment-proposal-generator",
    version: 1,
    adapterType: "deterministic",
    artifactType: "experiment-proposal",
    routes: ["replan"],
    requiredInputTypes: ["active-formal-hypothesis", "approved-replan-decision", "approved-research-brief", "candidate-version", "finding", "replan-return", "researcher-confirmed-experiment-design"],
    allowedOutputFields: ["proposalVersion", "runId", "hypothesisArtifactId", "hypothesisStatement", "objective", "experiment", "rationale", "sourceSpanIds", "safetyBoundaries", "stopConditions", "executionAuthority", "status", "formalRecordWritten", "proposalHash", "researcherDesignConfirmed", "sourceCandidateContentUsed"],
    generatorVersion: CANDIDATE_PROPOSAL_REPLAN_GENERATOR_VERSION,
    verifierVersion: CANDIDATE_PROPOSAL_REPLAN_VERIFIER_VERSION,
    trustLevel: "evaluated",
    evaluationStatus: "passed",
    status: "active",
    priority: 100,
    modelExecution: false,
    toolExecution: false
  },
  {
    profileId: "source-supported-experiment-proposal-regenerator",
    version: 1,
    adapterType: "deterministic",
    artifactType: "experiment-proposal",
    routes: ["retrieve"],
    requiredInputTypes: ["active-formal-hypothesis", "approved-retrieval-return", "candidate-version", "finding", "researcher-confirmed-experiment-design"],
    allowedOutputFields: ["proposalVersion", "runId", "hypothesisArtifactId", "hypothesisStatement", "objective", "experiment", "rationale", "sourceSpanIds", "safetyBoundaries", "stopConditions", "executionAuthority", "status", "formalRecordWritten", "proposalHash", "researcherDesignConfirmed", "sourceCandidateContentUsed", "retrievalSupport"],
    generatorVersion: CANDIDATE_PROPOSAL_REGENERATOR_VERSION,
    verifierVersion: CANDIDATE_PROPOSAL_REGENERATION_VERIFIER_VERSION,
    trustLevel: "evaluated",
    evaluationStatus: "passed",
    status: "active",
    priority: 100,
    modelExecution: false,
    toolExecution: false
  },
  {
    profileId: "critical-result-analysis-generator",
    version: 1,
    adapterType: "deterministic",
    artifactType: "result-analysis",
    routes: ["regenerate"],
    requiredInputTypes: ["approved-experiment-proposal", "approved-research-brief", "candidate-version", "finding", "proposal-experiment-link", "researcher-confirmed-formal-result"],
    allowedOutputFields: ["__fullReplacement__"],
    generatorVersion: CANDIDATE_RESULT_ANALYSIS_CRITICAL_GENERATOR_VERSION,
    verifierVersion: CANDIDATE_RESULT_ANALYSIS_CRITICAL_VERIFIER_VERSION,
    trustLevel: "evaluated",
    evaluationStatus: "passed",
    status: "active",
    priority: 100,
    modelExecution: false,
    toolExecution: false
  },
  {
    profileId: "approved-replan-result-analysis-generator",
    version: 1,
    adapterType: "deterministic",
    artifactType: "result-analysis",
    routes: ["replan"],
    requiredInputTypes: ["approved-experiment-proposal", "approved-replan-decision", "approved-research-brief", "candidate-version", "finding", "proposal-experiment-link", "replan-return", "researcher-confirmed-formal-result"],
    allowedOutputFields: ["analysisVersion", "runId", "proposalCandidateId", "proposalHash", "experimentResultId", "observedOutcome", "observedValue", "expectedValue", "tolerance", "deviation", "classification", "hypothesisImpact", "nextAction", "sourceRecordIds", "limitations", "status", "formalRecordWritten", "analysisHash", "authoritativeInputBinding", "sourceCandidateContentUsed"],
    generatorVersion: CANDIDATE_RESULT_ANALYSIS_REPLAN_GENERATOR_VERSION,
    verifierVersion: CANDIDATE_RESULT_ANALYSIS_REPLAN_VERIFIER_VERSION,
    trustLevel: "evaluated",
    evaluationStatus: "passed",
    status: "active",
    priority: 100,
    modelExecution: false,
    toolExecution: false
  },
  {
    profileId: "source-supported-result-analysis-regenerator",
    version: 1,
    adapterType: "deterministic",
    artifactType: "result-analysis",
    routes: ["retrieve"],
    requiredInputTypes: ["approved-experiment-proposal", "approved-retrieval-return", "candidate-version", "finding", "proposal-experiment-link", "researcher-confirmed-formal-result"],
    allowedOutputFields: ["analysisVersion", "runId", "proposalCandidateId", "proposalHash", "experimentResultId", "observedOutcome", "observedValue", "expectedValue", "tolerance", "deviation", "classification", "hypothesisImpact", "nextAction", "sourceRecordIds", "limitations", "status", "formalRecordWritten", "analysisHash", "authoritativeInputBinding", "sourceCandidateContentUsed", "additionalSourceSpanIds", "retrievalSupport"],
    generatorVersion: CANDIDATE_RESULT_ANALYSIS_REGENERATOR_VERSION,
    verifierVersion: CANDIDATE_RESULT_ANALYSIS_REGENERATION_VERIFIER_VERSION,
    trustLevel: "evaluated",
    evaluationStatus: "passed",
    status: "active",
    priority: 100,
    modelExecution: false,
    toolExecution: false
  }
]);

export function listCandidateGeneratorDefinitions() {
  return BASE_PROFILES.map((profile) => {
    const descriptor = { profileVersion: CANDIDATE_GENERATOR_PROFILE_VERSION, ...profile, routes: unique(profile.routes), requiredInputTypes: unique(profile.requiredInputTypes), allowedOutputFields: unique(profile.allowedOutputFields) };
    return Object.freeze({ ...descriptor, profileHash: hash(descriptor) });
  });
}

export function routeCandidateGenerator({ profiles, action, artifactType, requiredInputTypes = [] }) {
  if (!action?.id || !action.route || !artifactType) throw new Error("Candidate Generator routing input is invalid");
  const requestedInputs = unique(requiredInputTypes);
  const decisions = (profiles || []).map((profile) => {
    const reasons = [];
    if (profile.status !== "active") reasons.push("PROFILE_INACTIVE");
    if (profile.trustLevel !== "evaluated" || profile.evaluationStatus !== "passed") reasons.push("PROFILE_NOT_EVALUATED");
    if (profile.artifactType !== artifactType) reasons.push("ARTIFACT_TYPE_MISMATCH");
    if (!(profile.routes || []).includes(action.route)) reasons.push("ROUTE_MISMATCH");
    if (hash(unique(profile.requiredInputTypes || [])) !== hash(requestedInputs)) reasons.push("REQUIRED_INPUTS_MISMATCH");
    if (profile.modelExecution !== false || profile.toolExecution !== false) reasons.push("EXECUTION_BOUNDARY_MISMATCH");
    return { profileId: profile.profileId, profileVersion: Number(profile.version), profileHash: profile.profileHash, eligible: reasons.length === 0, reasonCodes: reasons, priority: Number(profile.priority || 0) };
  });
  const eligible = decisions.filter((decision) => decision.eligible).sort((left, right) => right.priority - left.priority || left.profileId.localeCompare(right.profileId));
  const ambiguous = eligible.length > 1 && eligible[0].priority === eligible[1].priority;
  const selected = ambiguous ? null : eligible[0] || null;
  const result = {
    routerVersion: CANDIDATE_GENERATOR_ROUTER_VERSION,
    actionId: action.id,
    route: action.route,
    artifactType,
    requiredInputTypes: requestedInputs,
    status: selected ? "selected" : "blocked",
    selectedProfileId: selected?.profileId || null,
    selectedProfileVersion: selected?.profileVersion || null,
    selectedProfileHash: selected?.profileHash || null,
    fallbackAllowed: false,
    reasonCodes: ambiguous ? ["AMBIGUOUS_TOP_PRIORITY_PROFILE"] : selected ? ["EXACT_EVALUATED_PROFILE_SELECTED"] : ["NO_EXACT_EVALUATED_PROFILE"],
    decisions
  };
  return { ...result, routingHash: hash(result) };
}
