export const WORKER_PROTOCOL_VERSION = "worker-protocol-v1";
export const WORKER_TASK_STATUSES = Object.freeze(["completed", "limited", "failed"]);

export class WorkerContractValidationError extends Error {
  constructor(message, field) {
    super(message);
    this.name = "WorkerContractValidationError";
    this.field = field;
  }
}

function text(value, field, { required = true, max = 4000 } = {}) {
  const normalized = String(value ?? "").trim();
  if (required && !normalized) throw new WorkerContractValidationError(`${field} is required`, field);
  if (normalized.length > max) throw new WorkerContractValidationError(`${field} must be ${max} characters or fewer`, field);
  return normalized;
}

function stringList(value, field, maxItems = 50) {
  if (!Array.isArray(value)) throw new WorkerContractValidationError(`${field} must be an array`, field);
  if (value.length > maxItems) throw new WorkerContractValidationError(`${field} contains too many values`, field);
  const normalized = value.map((entry, index) => text(entry, `${field}.${index}`, { max: 500 }));
  if (new Set(normalized).size !== normalized.length) throw new WorkerContractValidationError(`${field} cannot contain duplicates`, field);
  return normalized;
}

function object(value, field) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new WorkerContractValidationError(`${field} must be an object`, field);
  return value;
}

function integer(value, field, min, max) {
  const normalized = Number(value);
  if (!Number.isInteger(normalized) || normalized < min || normalized > max) throw new WorkerContractValidationError(`${field} must be between ${min} and ${max}`, field);
  return normalized;
}

export function validateWorkerTaskEnvelope(input = {}) {
  const informationCutoff = new Date(input.informationCutoff);
  if (!Number.isFinite(informationCutoff.getTime())) throw new WorkerContractValidationError("informationCutoff must be a valid timestamp", "informationCutoff");
  const payload = object(input.payload, "payload");
  if (JSON.stringify(payload).length > 250_000) throw new WorkerContractValidationError("payload exceeds the Worker input budget", "payload");
  return {
    protocolVersion: input.protocolVersion === WORKER_PROTOCOL_VERSION
      ? WORKER_PROTOCOL_VERSION
      : (() => { throw new WorkerContractValidationError("protocolVersion is not supported", "protocolVersion"); })(),
    requestId: text(input.requestId, "requestId", { max: 240 }),
    runId: text(input.runId, "runId", { max: 240 }),
    runStateVersion: integer(input.runStateVersion, "runStateVersion", 1, 1_000_000),
    stepId: text(input.stepId, "stepId", { max: 240 }),
    contextManifestId: text(input.contextManifestId, "contextManifestId", { required: false, max: 240 }) || null,
    projectId: text(input.projectId, "projectId", { max: 240 }),
    agentId: text(input.agentId, "agentId", { max: 240 }),
    roleId: text(input.roleId, "roleId", { max: 120 }),
    workerType: text(input.workerType, "workerType", { max: 120 }),
    operation: text(input.operation, "operation", { max: 120 }),
    inputRefs: stringList(input.inputRefs ?? [], "inputRefs"),
    allowedCapabilities: stringList(input.allowedCapabilities ?? [], "allowedCapabilities"),
    informationCutoff: informationCutoff.toISOString(),
    payload,
    budget: {
      maxDurationMs: integer(input.budget?.maxDurationMs ?? 30_000, "budget.maxDurationMs", 100, 900_000),
      maxOutputBytes: integer(input.budget?.maxOutputBytes ?? 500_000, "budget.maxOutputBytes", 1024, 10_000_000)
    },
    outputSchema: text(input.outputSchema, "outputSchema", { max: 200 }),
    sideEffectLevel: input.sideEffectLevel === "read-only" || input.sideEffectLevel === "draft-only"
      ? input.sideEffectLevel
      : (() => { throw new WorkerContractValidationError("sideEffectLevel is not permitted for a Worker", "sideEffectLevel"); })()
  };
}

export function validateWorkerResult(input = {}, expected = {}) {
  const status = text(input.status, "status", { max: 40 });
  if (!WORKER_TASK_STATUSES.includes(status)) throw new WorkerContractValidationError("status is not supported", "status");
  const requestId = text(input.requestId, "requestId", { max: 240 });
  if (expected.requestId && requestId !== expected.requestId) throw new WorkerContractValidationError("requestId does not match the Worker Task", "requestId");
  const workerType = text(input.workerType, "workerType", { max: 120 });
  if (expected.workerType && workerType !== expected.workerType) throw new WorkerContractValidationError("workerType does not match the Worker Task", "workerType");
  const outputSchema = text(input.outputSchema, "outputSchema", { max: 200 });
  if (expected.outputSchema && outputSchema !== expected.outputSchema) throw new WorkerContractValidationError("outputSchema does not match the Worker Task", "outputSchema");
  const artifacts = Array.isArray(input.artifacts) ? input.artifacts.map((entry, index) => object(entry, `artifacts.${index}`)) : [];
  const observations = Array.isArray(input.observations) ? input.observations.map((entry, index) => object(entry, `observations.${index}`)) : [];
  const uncertainties = Array.isArray(input.uncertainties) ? input.uncertainties.map((entry, index) => text(entry, `uncertainties.${index}`, { max: 2000 })) : [];
  if (artifacts.length > 100 || observations.length > 200 || uncertainties.length > 100) throw new WorkerContractValidationError("Worker result contains too many records", "result");
  return {
    protocolVersion: input.protocolVersion === WORKER_PROTOCOL_VERSION
      ? WORKER_PROTOCOL_VERSION
      : (() => { throw new WorkerContractValidationError("protocolVersion is not supported", "protocolVersion"); })(),
    requestId,
    workerType,
    workerVersion: text(input.workerVersion, "workerVersion", { max: 120 }),
    outputSchema,
    status,
    artifacts,
    observations,
    uncertainties,
    metrics: object(input.metrics ?? {}, "metrics"),
    error: input.error == null ? null : object(input.error, "error")
  };
}

const REACTION_COMPONENT_ROLES = new Set([
  "reactant", "product", "reagent", "catalyst", "ligand",
  "base", "additive", "solvent"
]);

export function validateReactionInputAuditInput(input = {}) {
  if (!Array.isArray(input.components)) throw new WorkerContractValidationError("components must be an array", "components");
  if (input.components.length > 200) throw new WorkerContractValidationError("components contains too many records", "components");
  const components = input.components.map((component, index) => {
    const normalized = object(component, `components.${index}`);
    const role = text(normalized.role, `components.${index}.role`, { max: 40 });
    if (!REACTION_COMPONENT_ROLES.has(role)) throw new WorkerContractValidationError(`components.${index}.role is not supported`, `components.${index}.role`);
    return {
      role,
      name: text(normalized.name, `components.${index}.name`, { required: false, max: 500 }),
      smiles: text(normalized.smiles, `components.${index}.smiles`, { required: false, max: 4000 })
    };
  });
  return {
    expectedRunStateVersion: integer(input.expectedRunStateVersion, "expectedRunStateVersion", 1, 1_000_000),
    components,
    reason: text(input.reason, "reason", { max: 2000 }),
    idempotencyKey: text(input.idempotencyKey, "idempotencyKey", { max: 240 })
  };
}
