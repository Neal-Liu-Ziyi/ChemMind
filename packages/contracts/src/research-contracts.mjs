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

function instant(value, field) {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) {
    throw new ContractValidationError(`${field} must be a valid date and time`, field);
  }
  return date.toISOString();
}

export function validateProjectInput(input = {}) {
  return {
    name: text(input.name, "name", { max: 120 }),
    objective: text(input.objective, "objective"),
    constraints: list(input.constraints, "constraints", { required: true }),
    successCriteria: list(input.successCriteria, "successCriteria", { required: true }),
    budgetNotes: text(input.budgetNotes, "budgetNotes", { required: false, max: 1000 }),
    safetyConstraints: list(input.safetyConstraints, "safetyConstraints", { required: true }),
    stopConditions: list(input.stopConditions, "stopConditions", { required: true })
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

  const confidence = Number(input.confidence);
  if (!Number.isFinite(confidence) || confidence < 0 || confidence > 1) {
    throw new ContractValidationError("confidence must be between 0 and 1", "confidence");
  }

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
