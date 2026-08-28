import crypto from "node:crypto";
import { normalizeEmbeddingVector } from "./embedding-runtime.mjs";
import { scanForSensitiveData } from "./tool-proxy.mjs";

function stableHash(value) {
  return `sha256:${crypto.createHash("sha256").update(JSON.stringify(value)).digest("hex")}`;
}

export class EmbeddingAdapterError extends Error {
  constructor(message, code, details = {}) {
    super(message);
    this.name = "EmbeddingAdapterError";
    this.code = code;
    this.details = details;
  }
}

export class DisabledEmbeddingAdapter {
  constructor(reason = "feature-flag-disabled") {
    this.reason = reason;
  }

  status() {
    return { enabled: false, adapter: "disabled", reason: this.reason };
  }

  async embed() {
    throw new EmbeddingAdapterError("Embedding Adapter is disabled", "EMBEDDING_ADAPTER_DISABLED", { reason: this.reason });
  }
}

export class OllamaEmbeddingAdapter {
  constructor({ baseUrl = "http://127.0.0.1:11434", model, dimensions, enabled = false, fetchImplementation = fetch, egressAuthorizer = null, timeoutMs = 60_000 }) {
    this.baseUrl = String(baseUrl || "").replace(/\/+$/, "");
    this.model = String(model || "").trim();
    this.dimensions = Number(dimensions);
    this.enabled = enabled === true;
    this.fetchImplementation = fetchImplementation;
    this.egressAuthorizer = egressAuthorizer;
    this.timeoutMs = timeoutMs;
  }

  status() {
    return {
      enabled: this.enabled,
      adapter: "ollama",
      baseUrl: this.baseUrl || null,
      model: this.model || null,
      dimensions: Number.isInteger(this.dimensions) ? this.dimensions : null,
      reason: this.enabled ? null : "feature-flag-disabled"
    };
  }

  async inspectModel({ signal = null } = {}) {
    if (!this.enabled) throw new EmbeddingAdapterError("Ollama Embedding Adapter is disabled", "EMBEDDING_ADAPTER_DISABLED");
    if (!this.baseUrl || !this.model || !Number.isInteger(this.dimensions) || this.dimensions < 2 || this.dimensions > 4096) {
      throw new EmbeddingAdapterError("Ollama Embedding configuration is incomplete", "EMBEDDING_ADAPTER_INCOMPLETE");
    }
    if (typeof this.egressAuthorizer !== "function") {
      throw new EmbeddingAdapterError("Ollama local egress has not been authorized by the Harness", "EMBEDDING_EGRESS_AUTHORIZATION_REQUIRED");
    }
    const url = `${this.baseUrl}/api/tags`;
    await this.egressAuthorizer({ url, method: "GET", dataClass: "embedding-model-metadata" });
    let response;
    try {
      const requestSignal = signal
        ? AbortSignal.any([signal, AbortSignal.timeout(this.timeoutMs)])
        : AbortSignal.timeout(this.timeoutMs);
      response = await this.fetchImplementation(url, { method: "GET", signal: requestSignal });
    } catch (error) {
      throw new EmbeddingAdapterError(`Ollama model inspection failed: ${error.message}`, "EMBEDDING_PROVIDER_REQUEST_FAILED");
    }
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new EmbeddingAdapterError(`Ollama model inspection returned HTTP ${response.status}`, "EMBEDDING_PROVIDER_REJECTED", { status: response.status });
    const model = (body.models || []).find((item) => item.name === this.model || item.model === this.model);
    if (!model) throw new EmbeddingAdapterError("Configured Ollama Embedding model is not installed", "EMBEDDING_MODEL_NOT_INSTALLED", { model: this.model });
    const digest = String(model.digest || "").toLowerCase();
    if (!/^[a-f0-9]{64}$/.test(digest)) throw new EmbeddingAdapterError("Ollama model manifest digest is invalid", "EMBEDDING_MODEL_DIGEST_INVALID");
    return {
      model: this.model,
      digest,
      sizeBytes: Number(model.size || 0),
      modifiedAt: model.modified_at || null,
      family: model.details?.family || null,
      parameterSize: model.details?.parameter_size || null,
      quantizationLevel: model.details?.quantization_level || null,
      metadataHash: stableHash({ model: this.model, digest, size: model.size || 0, details: model.details || {} })
    };
  }

  async embed({ inputs, signal = null }) {
    if (!this.enabled) throw new EmbeddingAdapterError("Ollama Embedding Adapter is disabled", "EMBEDDING_ADAPTER_DISABLED");
    if (!this.baseUrl || !this.model || !Number.isInteger(this.dimensions) || this.dimensions < 2 || this.dimensions > 4096) {
      throw new EmbeddingAdapterError("Ollama Embedding configuration is incomplete", "EMBEDDING_ADAPTER_INCOMPLETE");
    }
    if (!Array.isArray(inputs) || !inputs.length || inputs.length > 32
        || inputs.some((input) => typeof input !== "string" || !input.trim() || input.length > 100000)) {
      throw new EmbeddingAdapterError("Ollama Embedding inputs are invalid", "EMBEDDING_INPUT_INVALID");
    }
    const dlp = scanForSensitiveData(inputs);
    const inlineFindings = inputs.flatMap((input, index) =>
      /(?:api[_-]?key|password|secret|credential|authorization|access[_-]?token|refresh[_-]?token)\s*[:=]\s*\S+/i.test(input)
        ? [{ path: `inputs.${index}`, reason: "inline credential assignment" }]
        : []);
    const findings = [...dlp.findings, ...inlineFindings];
    if (findings.length) throw new EmbeddingAdapterError("Embedding input contains secret-like data", "EMBEDDING_INPUT_SECRET_BLOCKED", { findings });
    if (signal?.aborted) throw new EmbeddingAdapterError("Embedding request was cancelled", "EMBEDDING_REQUEST_ABORTED", { modelExecutionStarted: false });
    const requestBody = { model: this.model, input: inputs, truncate: false, dimensions: this.dimensions };
    const requestHash = stableHash(requestBody);
    if (typeof this.egressAuthorizer !== "function") {
      throw new EmbeddingAdapterError("Ollama local egress has not been authorized by the Harness", "EMBEDDING_EGRESS_AUTHORIZATION_REQUIRED", { requestHash });
    }
    await this.egressAuthorizer({ url: `${this.baseUrl}/api/embed`, method: "POST", dataClass: "embedding-input" });
    let response;
    try {
      const requestSignal = signal
        ? AbortSignal.any([signal, AbortSignal.timeout(this.timeoutMs)])
        : AbortSignal.timeout(this.timeoutMs);
      response = await this.fetchImplementation(`${this.baseUrl}/api/embed`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(requestBody),
        signal: requestSignal
      });
    } catch (error) {
      if (signal?.aborted) throw new EmbeddingAdapterError("Embedding request was cancelled", "EMBEDDING_REQUEST_ABORTED", { requestHash, modelExecutionStarted: true });
      throw new EmbeddingAdapterError(`Ollama Embedding request failed: ${error.message}`, "EMBEDDING_PROVIDER_REQUEST_FAILED", { requestHash, modelExecutionStarted: true });
    }
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new EmbeddingAdapterError(`Ollama rejected the Embedding request: ${String(body?.error || `HTTP ${response.status}`).slice(0, 500)}`, "EMBEDDING_PROVIDER_REJECTED", { requestHash, status: response.status, modelExecutionStarted: true });
    }
    if (!Array.isArray(body.embeddings) || body.embeddings.length !== inputs.length) {
      throw new EmbeddingAdapterError("Ollama returned an invalid Embedding count", "EMBEDDING_PROVIDER_OUTPUT_INVALID", { requestHash, modelExecutionStarted: true });
    }
    let vectors;
    try {
      vectors = body.embeddings.map((vector) => normalizeEmbeddingVector(vector, this.dimensions).vector);
    } catch (error) {
      throw new EmbeddingAdapterError(`Ollama returned an invalid Embedding vector: ${error.message}`, "EMBEDDING_PROVIDER_OUTPUT_INVALID", { requestHash, modelExecutionStarted: true });
    }
    const result = {
      provider: "ollama",
      model: body.model || this.model,
      dimensions: this.dimensions,
      vectors,
      promptEvalCount: Number(body.prompt_eval_count || 0),
      totalDurationNanoseconds: Number(body.total_duration || 0),
      requestHash
    };
    return { ...result, responseHash: stableHash(result) };
  }
}
