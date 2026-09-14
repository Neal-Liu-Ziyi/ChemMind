export const EVIDENCE_TYPES = Object.freeze([
  "literature",
  "success",
  "failure",
  "unknown",
  "observation"
]);

export const SOURCE_TYPES = Object.freeze([
  "literature",
  "experiment",
  "dataset",
  "researcher-note",
  "instrument",
  "system"
]);

export const EVIDENCE_BASES = Object.freeze(["reported", "observed", "inferred"]);

export const HYPOTHESIS_STATUSES = Object.freeze([
  "active",
  "leading",
  "weakened",
  "retired"
]);

export const HYPOTHESIS_EVIDENCE_RELATIONSHIPS = Object.freeze([
  "supporting",
  "opposing",
  "context"
]);

export const REACTION_OUTCOMES = Object.freeze([
  "success",
  "failure",
  "inconclusive",
  "unknown"
]);

export const REACTION_COMPONENT_ROLES = Object.freeze([
  "reactant",
  "product",
  "reagent",
  "catalyst",
  "ligand",
  "base",
  "additive",
  "solvent"
]);

export const LITERATURE_EVIDENCE_BASES = Object.freeze(["reported", "inferred"]);

export const LANDSCAPE_CLAIM_TYPES = Object.freeze([
  "theme",
  "known-result",
  "competing-approach",
  "conflict",
  "gap",
  "constraint"
]);

export const LANDSCAPE_EVIDENCE_RELATIONSHIPS = Object.freeze([
  "supporting",
  "opposing"
]);

export const OPPORTUNITY_STATUSES = Object.freeze([
  "draft",
  "under-review",
  "prioritized",
  "promoted-to-project",
  "closed"
]);

export const PROJECT_RELATIONSHIP_TYPES = Object.freeze([
  "parent",
  "child",
  "follow-up",
  "parallel"
]);

export const INHERITED_RECORD_TYPES = Object.freeze([
  "evidence",
  "hypothesis",
  "reaction"
]);

export const KNOWLEDGE_RETURN_TARGET_TYPES = Object.freeze([
  "program",
  "landscape-claim",
  "opportunity"
]);

export const KNOWLEDGE_RETURN_ACTIONS = Object.freeze([
  "none",
  "retire-claim",
  "close-opportunity"
]);

export const MODELING_TARGETS = Object.freeze(["yield-percent", "outcome"]);
export const MODELING_SPLIT_STRATEGIES = Object.freeze(["temporal-grouped"]);
export const BASELINE_MODEL_ALGORITHMS = Object.freeze([
  "ridge-regression",
  "multinomial-logistic-regression"
]);
export const HYPOTHESIS_RESULT_OUTCOMES = Object.freeze([
  "supported",
  "contradicted",
  "inconclusive"
]);

export const RESEARCH_MODES = Object.freeze([
  "reaction-optimization",
  "reaction-discovery",
  "mechanism"
]);

export const RESEARCH_BRIEF_STATUSES = Object.freeze([
  "draft",
  "ready-for-review",
  "approved"
]);

export const RESEARCH_BRIEF_SOURCE_SCOPES = Object.freeze([
  "project-library",
  "program-library",
  "researcher-upload",
  "open-access-web",
  "licensed-provider"
]);

export const RESEARCH_BRIEF_OUTPUTS = Object.freeze([
  "literature-review",
  "structured-reaction-records",
  "evidence-drafts",
  "hypothesis-drafts",
  "experiment-proposals",
  "result-analysis"
]);

export const RESEARCH_BRIEF_APPROVAL_POLICIES = Object.freeze([
  "researcher-gated"
]);

export class ContractValidationError extends Error {
  constructor(message, field) {
    super(message);
    this.name = "ContractValidationError";
    this.field = field;
  }
}

function text(value, field, { required = true, max = 4000 } = {}) {
  const normalized = String(value ?? "").trim();
  if (required && !normalized) {
    throw new ContractValidationError(`${field} is required`, field);
  }
  if (normalized.length > max) {
    throw new ContractValidationError(`${field} must be ${max} characters or fewer`, field);
  }
  return normalized;
}

function choice(value, field, allowed) {
  const normalized = text(value, field, { max: 80 });
  if (!allowed.includes(normalized)) {
    throw new ContractValidationError(`${field} is not supported`, field);
  }
  return normalized;
}

function list(value, field, { required = false, maxItems = 30 } = {}) {
  const entries = Array.isArray(value)
    ? value
    : String(value ?? "").split(/\r?\n/);
  const normalized = entries.map((entry) => String(entry).trim()).filter(Boolean);
  if (required && !normalized.length) {
    throw new ContractValidationError(`${field} requires at least one entry`, field);
  }
  if (normalized.length > maxItems) {
    throw new ContractValidationError(`${field} must contain ${maxItems} entries or fewer`, field);
  }
  if (normalized.some((entry) => entry.length > 500)) {
    throw new ContractValidationError(`${field} entries must be 500 characters or fewer`, field);
  }
  return normalized;
}

function choiceList(value, field, allowed, options = {}) {
  const normalized = list(value, field, options);
  const unique = [...new Set(normalized)];
  if (unique.length !== normalized.length) {
    throw new ContractValidationError(`${field} must not contain duplicates`, field);
  }
  const unsupported = unique.find((entry) => !allowed.includes(entry));
  if (unsupported) {
    throw new ContractValidationError(`${field} contains an unsupported value`, field);
  }
  return unique;
}

function instant(value, field) {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) {
    throw new ContractValidationError(`${field} must be a valid date and time`, field);
  }
  return date.toISOString();
}

function probability(value, field) {
  const normalized = Number(value);
  if (!Number.isFinite(normalized) || normalized < 0 || normalized > 1) {
    throw new ContractValidationError(`${field} must be between 0 and 1`, field);
  }
  return normalized;
}

function confirmed(value, field) {
  if (value !== true) {
    throw new ContractValidationError(`${field} must be confirmed`, field);
  }
  return true;
}

function optionalNumber(value, field, { min, max } = {}) {
  if (value === "" || value == null) return null;
  const normalized = Number(value);
  if (!Number.isFinite(normalized)) {
    throw new ContractValidationError(`${field} must be a number`, field);
  }
  if (min != null && normalized < min) {
    throw new ContractValidationError(`${field} must be at least ${min}`, field);
  }
  if (max != null && normalized > max) {
    throw new ContractValidationError(`${field} must be at most ${max}`, field);
  }
  return normalized;
}

function integer(value, field, { min, max } = {}) {
  const normalized = Number(value);
  if (!Number.isInteger(normalized)) {
    throw new ContractValidationError(`${field} must be an integer`, field);
  }
  if (min != null && normalized < min) {
    throw new ContractValidationError(`${field} must be at least ${min}`, field);
  }
  if (max != null && normalized > max) {
    throw new ContractValidationError(`${field} must be at most ${max}`, field);
  }
  return normalized;
}

function reactionComponent(input, index) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new ContractValidationError("components entries must be objects", `components.${index}`);
  }
  const role = choice(input.role, `components.${index}.role`, REACTION_COMPONENT_ROLES);
  const name = text(input.name, `components.${index}.name`, { required: false, max: 240 });
  const smiles = text(input.smiles, `components.${index}.smiles`, { required: false, max: 2000 });
  if (["reactant", "product"].includes(role) && !smiles) {
    throw new ContractValidationError(
      `${role} components require a SMILES value`,
      `components.${index}.smiles`
    );
  }
  if (!name && !smiles) {
    throw new ContractValidationError(
      "components require a name or SMILES value",
      `components.${index}`
    );
  }
  return {
    role,
    name,
    smiles,
    amountValue: optionalNumber(input.amountValue, `components.${index}.amountValue`, { min: 0 }),
    amountUnit: text(input.amountUnit, `components.${index}.amountUnit`, { required: false, max: 40 }),
    equivalents: optionalNumber(input.equivalents, `components.${index}.equivalents`, { min: 0 })
  };
}

export function validateProjectInput(input = {}) {
  return {
    programId: text(input.programId, "programId", { required: false, max: 120 }),
    name: text(input.name, "name", { max: 120 }),
    objective: text(input.objective, "objective", { required: false }),
    constraints: list(input.constraints, "constraints"),
    successCriteria: list(input.successCriteria, "successCriteria"),
    budgetNotes: text(input.budgetNotes, "budgetNotes", { required: false, max: 1000 }),
    safetyConstraints: list(input.safetyConstraints, "safetyConstraints"),
    stopConditions: list(input.stopConditions, "stopConditions")
  };
}

export function validateResearchBriefInput(input = {}) {
  const informationCutoff = instant(input.informationCutoff, "informationCutoff");
  if (new Date(informationCutoff).getTime() > Date.now() + 60_000) {
    throw new ContractValidationError(
      "informationCutoff cannot be in the future",
      "informationCutoff"
    );
  }
  if (!input.resourceLimits || typeof input.resourceLimits !== "object"
      || Array.isArray(input.resourceLimits)) {
    throw new ContractValidationError("resourceLimits must be an object", "resourceLimits");
  }
  const status = choice(
    input.status ?? "draft",
    "status",
    RESEARCH_BRIEF_STATUSES
  );
  const researcherConfirmed = input.researcherConfirmed === true;
  if (status === "approved" && !researcherConfirmed) {
    throw new ContractValidationError(
      "researcherConfirmed is required before a Research Brief can be approved",
      "researcherConfirmed"
    );
  }
  return {
    title: text(input.title, "title", { max: 200 }),
    researchMode: choice(input.researchMode, "researchMode", RESEARCH_MODES),
    objective: text(input.objective, "objective", { max: 8000 }),
    scope: list(input.scope, "scope", { required: true, maxItems: 40 }),
    exclusions: list(input.exclusions, "exclusions", { maxItems: 40 }),
    successCriteria: list(input.successCriteria, "successCriteria", {
      required: true,
      maxItems: 40
    }),
    resourceLimits: {
      maxLiteratureSources: integer(
        input.resourceLimits.maxLiteratureSources,
        "resourceLimits.maxLiteratureSources",
        { min: 1, max: 500 }
      ),
      maxAgentSteps: integer(
        input.resourceLimits.maxAgentSteps,
        "resourceLimits.maxAgentSteps",
        { min: 1, max: 1000 }
      ),
      maxToolCalls: integer(
        input.resourceLimits.maxToolCalls,
        "resourceLimits.maxToolCalls",
        { min: 1, max: 5000 }
      ),
      maxRuntimeMinutes: integer(
        input.resourceLimits.maxRuntimeMinutes,
        "resourceLimits.maxRuntimeMinutes",
        { min: 1, max: 10080 }
      )
    },
    budgetNotes: text(input.budgetNotes, "budgetNotes", { required: false, max: 2000 }),
    safetyBoundaries: list(input.safetyBoundaries, "safetyBoundaries", {
      required: true,
      maxItems: 40
    }),
    approvedSources: choiceList(
      input.approvedSources,
      "approvedSources",
      RESEARCH_BRIEF_SOURCE_SCOPES,
      { required: true, maxItems: RESEARCH_BRIEF_SOURCE_SCOPES.length }
    ),
    requestedOutputs: choiceList(
      input.requestedOutputs,
      "requestedOutputs",
      RESEARCH_BRIEF_OUTPUTS,
      { required: true, maxItems: RESEARCH_BRIEF_OUTPUTS.length }
    ),
    informationCutoff,
    approvalPolicy: choice(
      input.approvalPolicy ?? "researcher-gated",
      "approvalPolicy",
      RESEARCH_BRIEF_APPROVAL_POLICIES
    ),
    status,
    changeReason: text(input.changeReason, "changeReason", { max: 2000 }),
    researcherConfirmed
  };
}

export function validateProgramInput(input = {}) {
  return {
    name: text(input.name, "name", { max: 120 }),
    description: text(input.description, "description", { required: false, max: 2000 })
  };
}

export function validateProgramDeletionInput(input = {}) {
  return {
    confirmationName: text(input.confirmationName, "confirmationName", { max: 120 })
  };
}

export function validateProjectDeletionInput(input = {}) {
  return {
    confirmationName: text(input.confirmationName, "confirmationName", { max: 120 })
  };
}

export function validateEvidenceInput(input = {}) {
  const observedAt = instant(input.observedAt, "observedAt");
  const availableToSystemAt = instant(input.availableToSystemAt, "availableToSystemAt");
  if (new Date(availableToSystemAt) < new Date(observedAt)) {
    throw new ContractValidationError(
      "availableToSystemAt cannot be earlier than observedAt",
      "availableToSystemAt"
    );
  }

  const confidence = input.confidence == null ? null : probability(input.confidence, "confidence");

  return {
    type: choice(input.type, "type", EVIDENCE_TYPES),
    title: text(input.title, "title", { max: 240 }),
    summary: text(input.summary, "summary", { max: 8000 }),
    sourceType: choice(input.sourceType, "sourceType", SOURCE_TYPES),
    sourceTitle: text(input.sourceTitle, "sourceTitle", { max: 500 }),
    sourceLocator: text(input.sourceLocator, "sourceLocator", { required: false, max: 1000 }),
    evidenceBasis: choice(input.evidenceBasis, "evidenceBasis", EVIDENCE_BASES),
    confidence,
    observedAt,
    availableToSystemAt,
    provenance: input.provenance && typeof input.provenance === "object" ? input.provenance : {}
  };
}

export function validateEvidenceDeletionInput(input = {}) {
  return {
    confirmed: confirmed(input.confirmed, "confirmed")
  };
}


export function validateHypothesisInput(input = {}) {
  return {
    title: text(input.title, "title", { max: 180 }),
    statement: text(input.statement, "statement", { max: 8000 }),
    status: choice(input.status ?? "active", "status", HYPOTHESIS_STATUSES),
    confidence: input.confidence == null ? null : probability(input.confidence, "confidence"),
    changeReason: text(input.changeReason, "changeReason", { max: 2000 })
  };
}

export function validateHypothesisEvidenceLinkInput(input = {}) {
  return {
    evidenceId: text(input.evidenceId, "evidenceId", { max: 200 }),
    relationship: choice(
      input.relationship,
      "relationship",
      HYPOTHESIS_EVIDENCE_RELATIONSHIPS
    ),
    rationale: text(input.rationale, "rationale", { max: 2000 })
  };
}

export function validateReactionInput(input = {}) {
  const observedAt = instant(input.observedAt, "observedAt");
  const availableToSystemAt = instant(input.availableToSystemAt, "availableToSystemAt");
  if (new Date(availableToSystemAt) < new Date(observedAt)) {
    throw new ContractValidationError(
      "availableToSystemAt cannot be earlier than observedAt",
      "availableToSystemAt"
    );
  }

  if (!Array.isArray(input.components) || !input.components.length) {
    throw new ContractValidationError("components requires at least one entry", "components");
  }
  if (input.components.length > 40) {
    throw new ContractValidationError("components must contain 40 entries or fewer", "components");
  }
  const components = input.components.map(reactionComponent);
  for (const requiredRole of ["reactant", "product"]) {
    if (!components.some((component) => component.role === requiredRole)) {
      throw new ContractValidationError(
        `components requires at least one ${requiredRole}`,
        "components"
      );
    }
  }

  return {
    title: text(input.title, "title", { max: 240 }),
    outcome: choice(input.outcome, "outcome", REACTION_OUTCOMES),
    yieldPercent: optionalNumber(input.yieldPercent, "yieldPercent", { min: 0, max: 100 }),
    selectivityPercent: optionalNumber(input.selectivityPercent, "selectivityPercent", { min: 0, max: 100 }),
    temperatureC: optionalNumber(input.temperatureC, "temperatureC", { min: -273.15, max: 1000 }),
    durationHours: optionalNumber(input.durationHours, "durationHours", { min: 0 }),
    notes: text(input.notes, "notes", { required: false, max: 8000 }),
    sourceEvidenceId: text(input.sourceEvidenceId, "sourceEvidenceId", { max: 200 }),
    observedAt,
    availableToSystemAt,
    components
  };
}

export function validateExperimentFeedbackInput(input = {}) {
  const reaction = validateReactionInput({
    ...(input.reaction || {}),
    notes: input.summary,
    sourceEvidenceId: "pending-experiment-evidence"
  });
  return {
    submissionKey: text(input.submissionKey, "submissionKey", { max: 200 }),
    hypothesisOutcome: choice(
      input.hypothesisOutcome,
      "hypothesisOutcome",
      HYPOTHESIS_RESULT_OUTCOMES
    ),
    summary: text(input.summary, "summary", { max: 8000 }),
    evidenceConfidence: probability(input.evidenceConfidence, "evidenceConfidence"),
    researcherConfirmed: confirmed(input.researcherConfirmed, "researcherConfirmed"),
    reaction: {
      ...reaction,
      sourceEvidenceId: null
    }
  };
}

export function validateModelingDatasetPreviewInput(input = {}) {
  const informationCutoff = instant(input.informationCutoff, "informationCutoff");
  if (new Date(informationCutoff).getTime() > Date.now() + 60_000) {
    throw new ContractValidationError(
      "informationCutoff cannot be in the future",
      "informationCutoff"
    );
  }
  return {
    target: choice(input.target, "target", MODELING_TARGETS),
    informationCutoff,
    splitStrategy: choice(
      input.splitStrategy ?? "temporal-grouped",
      "splitStrategy",
      MODELING_SPLIT_STRATEGIES
    ),
    testFraction: optionalNumber(input.testFraction ?? 0.2, "testFraction", {
      min: 0.1,
      max: 0.5
    })
  };
}

export function validateModelingDatasetSnapshotInput(input = {}) {
  if(typeof input.previewHash!=='string'||!/^[a-f0-9]{64}$/.test(input.previewHash))throw new ContractValidationError('请先预览当前数据集，再确认冻结。','previewHash');
  return {
    name: text(input.name, "name", { max: 160 }),
    previewHash:input.previewHash,
    ...validateModelingDatasetPreviewInput(input),
    confirmed: confirmed(input.confirmed, "confirmed")
  };
}

export function validateBaselineModelRunInput(input = {}) {
  return {
    name: text(input.name, "name", { max: 160 }),
    snapshotId: text(input.snapshotId, "snapshotId", { max: 200 }),
    algorithm: choice(input.algorithm, "algorithm", BASELINE_MODEL_ALGORITHMS),
    regularization: optionalNumber(input.regularization ?? 1, "regularization", {
      min: 0.0001,
      max: 100
    }),
    randomSeed: integer(input.randomSeed ?? 20260822, "randomSeed", {
      min: 1,
      max: 2147483646
    }),
    confirmed: confirmed(input.confirmed, "confirmed")
  };
}

export function validateLiteratureMetadata(input = {}) {
  return {
    title: text(input.title, "title", { max: 500 }),
    doi: text(input.doi, "doi", { required: false, max: 300 }),
    originalFilename: text(input.originalFilename, "originalFilename", { max: 255 })
  };
}

export function validateLiteratureDeletionInput(input = {}) {
  return {
    confirmationTitle: text(input.confirmationTitle, "confirmationTitle", { max: 500 })
  };
}

export function validateLiteratureEvidenceInput(input = {}) {
  const observedAt = instant(input.observedAt, "observedAt");
  const availableToSystemAt = instant(input.availableToSystemAt, "availableToSystemAt");
  if (new Date(availableToSystemAt) < new Date(observedAt)) {
    throw new ContractValidationError(
      "availableToSystemAt cannot be earlier than observedAt",
      "availableToSystemAt"
    );
  }
  const pageNumber = Number(input.pageNumber);
  if (!Number.isInteger(pageNumber) || pageNumber < 1) {
    throw new ContractValidationError("pageNumber must be a positive integer", "pageNumber");
  }
  return {
    pageNumber,
    quote: text(input.quote, "quote", { max: 8000 }),
    contextText: text(input.contextText, "contextText", { required: false, max: 12000 }),
    locatorLabel: text(input.locatorLabel, "locatorLabel", { required: false, max: 1000 }),
    title: text(input.title, "title", { max: 240 }),
    summary: text(input.summary, "summary", { max: 8000 }),
    evidenceBasis: choice(
      input.evidenceBasis ?? "reported",
      "evidenceBasis",
      LITERATURE_EVIDENCE_BASES
    ),
    confidence: input.confidence == null ? null : probability(input.confidence, "confidence"),
    observedAt,
    availableToSystemAt
  };
}

function validateLandscapeEvidenceLink(input, index) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new ContractValidationError(
      "evidenceLinks entries must be objects",
      `evidenceLinks.${index}`
    );
  }
  return {
    evidenceId: text(input.evidenceId, `evidenceLinks.${index}.evidenceId`, { max: 200 }),
    relationship: choice(
      input.relationship,
      `evidenceLinks.${index}.relationship`,
      LANDSCAPE_EVIDENCE_RELATIONSHIPS
    ),
    rationale: text(input.rationale, `evidenceLinks.${index}.rationale`, { max: 2000 })
  };
}

export function validateLandscapeClaimInput(input = {}) {
  if (!Array.isArray(input.evidenceLinks) || !input.evidenceLinks.length) {
    throw new ContractValidationError(
      "evidenceLinks requires at least one supporting or opposing Evidence record",
      "evidenceLinks"
    );
  }
  if (input.evidenceLinks.length > 30) {
    throw new ContractValidationError(
      "evidenceLinks must contain 30 entries or fewer",
      "evidenceLinks"
    );
  }
  const evidenceLinks = input.evidenceLinks.map(validateLandscapeEvidenceLink);
  const uniqueLinks = new Set(
    evidenceLinks.map((link) => `${link.evidenceId}:${link.relationship}`)
  );
  if (uniqueLinks.size !== evidenceLinks.length) {
    throw new ContractValidationError(
      "evidenceLinks cannot repeat the same Evidence relationship",
      "evidenceLinks"
    );
  }
  return {
    claimType: choice(input.claimType, "claimType", LANDSCAPE_CLAIM_TYPES),
    title: text(input.title, "title", { max: 240 }),
    statement: text(input.statement, "statement", { max: 8000 }),
    evidenceLinks
  };
}

export function validateLandscapeClaimRevisionInput(input = {}) {
  return {
    claimType: choice(input.claimType, "claimType", LANDSCAPE_CLAIM_TYPES),
    title: text(input.title, "title", { max: 240 }),
    statement: text(input.statement, "statement", { max: 8000 }),
    changeReason: text(input.changeReason, "changeReason", { max: 2000 })
  };
}

export function validateOpportunityInput(input = {}) {
  return {
    sourceClaimId: text(input.sourceClaimId, "sourceClaimId", { max: 200 }),
    title: text(input.title, "title", { max: 240 }),
    researchQuestion: text(input.researchQuestion, "researchQuestion", { max: 8000 }),
    rationale: text(input.rationale, "rationale", { max: 8000 })
  };
}

export function validateOpportunityRevisionInput(input = {}) {
  return {
    title: text(input.title, "title", { max: 240 }),
    researchQuestion: text(input.researchQuestion, "researchQuestion", { max: 8000 }),
    rationale: text(input.rationale, "rationale", { max: 8000 }),
    changeReason: text(input.changeReason, "changeReason", { max: 2000 })
  };
}

export function validateOpportunityStatusInput(input = {}) {
  return {
    status: choice(input.status, "status", OPPORTUNITY_STATUSES),
    note: text(input.note, "note", { required: false, max: 2000 })
  };
}

export function validateOpportunityPromotionInput(input = {}) {
  const project = validateProjectInput(input);
  return {
    ...project,
    confirmationTitle: text(input.confirmationTitle, "confirmationTitle", { max: 240 })
  };
}

function validateInheritedRecord(input, index) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new ContractValidationError("inheritedRecords entries must be objects", `inheritedRecords.${index}`);
  }
  const recordType = choice(
    input.recordType,
    `inheritedRecords.${index}.recordType`,
    INHERITED_RECORD_TYPES
  );
  let sourceVersion = null;
  if (recordType === "hypothesis") {
    sourceVersion = Number(input.sourceVersion);
    if (!Number.isInteger(sourceVersion) || sourceVersion < 1) {
      throw new ContractValidationError(
        `inheritedRecords.${index}.sourceVersion must identify a fixed Hypothesis version`,
        `inheritedRecords.${index}.sourceVersion`
      );
    }
  } else if (input.sourceVersion != null) {
    throw new ContractValidationError(
      `inheritedRecords.${index}.sourceVersion is only valid for Hypotheses`,
      `inheritedRecords.${index}.sourceVersion`
    );
  }
  return {
    recordType,
    recordId: text(input.recordId, `inheritedRecords.${index}.recordId`, { max: 200 }),
    sourceVersion
  };
}

export function validateProjectRelationInput(input = {}) {
  const inheritedRecords = Array.isArray(input.inheritedRecords)
    ? input.inheritedRecords.map(validateInheritedRecord)
    : [];
  if (inheritedRecords.length > 100) {
    throw new ContractValidationError(
      "inheritedRecords must contain 100 entries or fewer",
      "inheritedRecords"
    );
  }
  const uniqueRecords = new Set(
    inheritedRecords.map((record) => `${record.recordType}:${record.recordId}`)
  );
  if (uniqueRecords.size !== inheritedRecords.length) {
    throw new ContractValidationError(
      "inheritedRecords cannot contain duplicate records",
      "inheritedRecords"
    );
  }
  return {
    relatedProjectId: text(input.relatedProjectId, "relatedProjectId", { max: 200 }),
    relationshipType: choice(
      input.relationshipType,
      "relationshipType",
      PROJECT_RELATIONSHIP_TYPES
    ),
    inheritedRecords,
    inheritanceRationale: inheritedRecords.length
      ? text(input.inheritanceRationale, "inheritanceRationale", { max: 2000 })
      : text(input.inheritanceRationale, "inheritanceRationale", { required: false, max: 2000 })
  };
}

export function validateProjectRelationEndInput(input = {}) {
  return {
    reason: text(input.reason, "reason", { max: 2000 })
  };
}

export function validateKnowledgeReturnInput(input = {}) {
  const targetType = choice(
    input.targetType ?? "program",
    "targetType",
    KNOWLEDGE_RETURN_TARGET_TYPES
  );
  const action = choice(input.action ?? "none", "action", KNOWLEDGE_RETURN_ACTIONS);
  const targetId = text(input.targetId, "targetId", {
    required: targetType !== "program",
    max: 200
  });
  const validAction = targetType === "program"
    ? action === "none"
    : targetType === "landscape-claim"
      ? ["none", "retire-claim"].includes(action)
      : ["none", "close-opportunity"].includes(action);
  if (!validAction) {
    throw new ContractValidationError("action does not match the selected targetType", "action");
  }
  return {
    evidenceId: text(input.evidenceId, "evidenceId", { max: 200 }),
    targetType,
    targetId: targetType === "program" ? null : targetId,
    action,
    title: text(input.title, "title", { max: 240 }),
    summary: text(input.summary, "summary", { max: 8000 }),
    researcherConfirmed: confirmed(input.researcherConfirmed, "researcherConfirmed")
  };
}
