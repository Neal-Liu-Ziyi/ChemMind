import {
  assertCapabilityRequest,
  resolveAndAuthorizeNetworkEgress,
  ResourceSecurityError
} from "./resource-security.mjs";

function typeMatches(value, type) {
  if (type === "object") return value !== null && typeof value === "object" && !Array.isArray(value);
  if (type === "array") return Array.isArray(value);
  if (type === "string") return typeof value === "string";
  if (type === "integer") return Number.isInteger(value);
  if (type === "number") return typeof value === "number" && Number.isFinite(value);
  if (type === "boolean") return typeof value === "boolean";
  return true;
}

function validateSchema(value, schema, field = "input") {
  if (!schema || typeof schema !== "object") return;
  if (schema.type && !typeMatches(value, schema.type)) {
    throw new ResourceSecurityError(`${field} does not match Tool schema`, "TOOL_SCHEMA_INVALID", { field });
  }
  if (schema.enum && !schema.enum.includes(value)) {
    throw new ResourceSecurityError(`${field} is not an allowed Tool value`, "TOOL_SCHEMA_ENUM_INVALID", { field });
  }
  if (schema.type === "object") {
    for (const required of schema.required || []) {
      if (!(required in value)) {
        throw new ResourceSecurityError(`${field}.${required} is required`, "TOOL_SCHEMA_REQUIRED", { field: `${field}.${required}` });
      }
    }
    for (const [key, child] of Object.entries(value)) {
      if (schema.additionalProperties === false && !schema.properties?.[key]) {
        throw new ResourceSecurityError(`${field}.${key} is not allowed by Tool schema`, "TOOL_SCHEMA_EXTRA_FIELD", { field: `${field}.${key}` });
      }
      validateSchema(child, schema.properties?.[key], `${field}.${key}`);
    }
  }
  if (schema.type === "array") {
    value.forEach((entry, index) => validateSchema(entry, schema.items, `${field}.${index}`));
  }
  if (schema.maxLength != null && typeof value === "string" && value.length > schema.maxLength) {
    throw new ResourceSecurityError(`${field} exceeds Tool schema length`, "TOOL_SCHEMA_LENGTH", { field });
  }
}

function findSensitivePaths(value, path = "input", findings = []) {
  if (typeof value === "string") {
    if (/-----BEGIN (?:[A-Z ]+)-----/.test(value) || /(?:^|\s)sk-[A-Za-z0-9_-]{16,}/.test(value)
      || /(?:^|\s)Bearer\s+[A-Za-z0-9._-]{16,}/i.test(value)) {
      findings.push({ path, reason: "secret-like value" });
    }
    return findings;
  }
  if (Array.isArray(value)) {
    value.forEach((entry, index) => findSensitivePaths(entry, `${path}.${index}`, findings));
    return findings;
  }
  if (value && typeof value === "object") {
    for (const [key, child] of Object.entries(value)) {
      if (/(?:api[_-]?key|password|secret|credential|authorization|access[_-]?token|refresh[_-]?token)/i.test(key)
        && key !== "credentialRef" && child) {
        findings.push({ path: `${path}.${key}`, reason: "credential field" });
      }
      findSensitivePaths(child, `${path}.${key}`, findings);
    }
  }
  return findings;
}

export function scanForSensitiveData(value) {
  const findings = findSensitivePaths(value);
  return { safe: findings.length === 0, findings };
}

export function validateCredentialReference(reference) {
  const normalized = String(reference || "").normalize("NFC");
  if (!/^vault:\/\/[a-zA-Z0-9][a-zA-Z0-9._-]{0,80}\/[a-zA-Z0-9][a-zA-Z0-9._-]{0,120}$/.test(normalized)) {
    throw new ResourceSecurityError(
      "Credential reference must use an opaque vault:// identifier",
      "CREDENTIAL_REFERENCE_INVALID"
    );
  }
  return normalized;
}

export class CredentialReferenceResolver {
  constructor({ resolve }) {
    this.resolveImplementation = resolve;
  }

  async resolve(reference, binding) {
    const normalized = validateCredentialReference(reference);
    if (typeof this.resolveImplementation !== "function") {
      throw new ResourceSecurityError("Credential Vault is unavailable", "CREDENTIAL_VAULT_UNAVAILABLE");
    }
    const credential = await this.resolveImplementation(normalized, binding);
    if (!credential || typeof credential !== "string") {
      throw new ResourceSecurityError("Credential reference is unavailable", "CREDENTIAL_REFERENCE_UNAVAILABLE");
    }
    return credential;
  }
}

export class ToolProxy {
  constructor({ registry, tokenService, idempotencyStore = new Map(), egressAllowlist = [], networkResolver, credentialResolver = null, invoke }) {
    this.registry = registry;
    this.tokenService = tokenService;
    this.idempotencyStore = idempotencyStore;
    this.egressAllowlist = egressAllowlist;
    this.networkResolver = networkResolver;
    this.credentialResolver = credentialResolver;
    this.invokeImplementation = invoke;
  }

  async invoke({
    token,
    roleId,
    agentId,
    runId,
    projectId,
    toolId,
    scopes,
    sideEffectLevel,
    resourceIds = [],
    input,
    idempotencyKey,
    networkRequest
  }) {
    assertCapabilityRequest({ roleId, toolId, scopes, sideEffectLevel });
    const definition = this.registry.get(toolId);
    if (!definition || definition.status !== "active") {
      throw new ResourceSecurityError("Tool is not active in Capability Registry", "TOOL_NOT_REGISTERED", { toolId });
    }
    validateSchema(input, definition.inputSchema);
    const inputDlp = scanForSensitiveData(input);
    if (!inputDlp.safe) {
      throw new ResourceSecurityError("Tool input contains sensitive data", "DLP_INPUT_BLOCKED", { findings: inputDlp.findings });
    }
    await this.tokenService.verify(token, {
      agentId,
      runId,
      projectId,
      toolId,
      scopes,
      sideEffectLevel,
      resourceIds
    });
    if (!idempotencyKey || typeof idempotencyKey !== "string") {
      throw new ResourceSecurityError("Tool invocation requires an idempotency key", "IDEMPOTENCY_KEY_REQUIRED");
    }
    const key = `${runId}:${toolId}:${idempotencyKey}`;
    if (this.idempotencyStore.has(key)) return this.idempotencyStore.get(key);
    if (networkRequest) {
      await resolveAndAuthorizeNetworkEgress(
        networkRequest,
        this.egressAllowlist,
        this.networkResolver
      );
    }
    if (typeof this.invokeImplementation !== "function") {
      throw new ResourceSecurityError("Tool Proxy has no execution implementation", "TOOL_EXECUTION_UNAVAILABLE");
    }
    const credential = definition.credentialRef
      ? await this.credentialResolver?.resolve(definition.credentialRef, {
          roleId,
          agentId,
          runId,
          projectId,
          toolId,
          scopes,
          resourceIds
        })
      : undefined;
    if (definition.credentialRef && !credential) {
      throw new ResourceSecurityError("Tool credential reference could not be resolved", "CREDENTIAL_REFERENCE_UNAVAILABLE");
    }
    const output = await this.invokeImplementation(definition, input, {
      credential,
      credentialRef: definition.credentialRef || null
    });
    validateSchema(output, definition.outputSchema, "output");
    const outputDlp = scanForSensitiveData(output);
    if (!outputDlp.safe) {
      throw new ResourceSecurityError("Tool output contains sensitive data", "DLP_OUTPUT_BLOCKED", { findings: outputDlp.findings });
    }
    const result = { toolId, idempotencyKey, output, verified: false };
    this.idempotencyStore.set(key, result);
    return result;
  }
}
