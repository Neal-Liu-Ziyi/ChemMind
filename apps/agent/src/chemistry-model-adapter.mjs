import crypto from "node:crypto";
import { scanForSensitiveData } from "./tool-proxy.mjs";

export const CHEMISTRY_MODEL_ADAPTER_VERSION = "molecular-transformer-forward-adapter-v1";

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, child]) => [key, stableValue(child)])
    );
  }
  return value;
}

function hash(value) {
  return `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableValue(value))).digest("hex")}`;
}

function validatedStructureList(value, field) {
  if (!Array.isArray(value) || !value.length || value.length > 100) {
    throw new Error(`${field} must contain 1-100 validated structures`);
  }
  return value.map((item) => {
    const normalized = String(item || "").trim();
    if (!normalized || normalized.length > 2000) throw new Error(`${field} contains an invalid structure`);
    return normalized;
  });
}

export class LocalMolecularTransformerAdapter {
  constructor({
    baseUrl = "http://127.0.0.1:8071",
    model = "molecular-transformer-forward",
    fetchImplementation = fetch,
    enabled = false,
    timeoutMs = 120_000
  } = {}) {
    const parsed = new URL(baseUrl);
    if (parsed.hostname !== "127.0.0.1" || !["http:", "https:"].includes(parsed.protocol)
      || parsed.username || parsed.password || parsed.search || parsed.hash) {
      throw new Error("Chemistry Model Adapter requires a credential-free literal 127.0.0.1 origin");
    }
    this.baseUrl = String(baseUrl).replace(/\/+$/, "");
    this.model = String(model || "").trim();
    this.fetchImplementation = fetchImplementation;
    this.enabled = enabled === true;
    this.timeoutMs = Number(timeoutMs);
  }

  status() {
    return {
      enabled: this.enabled,
      adapterVersion: CHEMISTRY_MODEL_ADAPTER_VERSION,
      protocol: "molecular-transformer-http-v1",
      operation: "forward-reaction-prediction",
      model: this.model,
      baseUrl: this.baseUrl,
      authority: "draft-only",
      formalRecordWrite: false,
      externalNetwork: false
    };
  }

  async predictProducts({ reactants, reagents = [], topK = 5, signal = null } = {}) {
    if (!this.enabled) throw new Error("Chemistry Model Adapter is disabled by feature flag");
    if (signal?.aborted) throw signal.reason || new Error("Chemistry Model request was cancelled");
    const canonicalReactants = validatedStructureList(reactants, "reactants");
    const canonicalReagents = Array.isArray(reagents) && reagents.length
      ? validatedStructureList(reagents, "reagents")
      : [];
    const boundedTopK = Number(topK);
    if (!Number.isInteger(boundedTopK) || boundedTopK < 1 || boundedTopK > 10) {
      throw new Error("Chemistry Model topK must be an integer from 1 to 10");
    }
    const input = {
      adapterVersion: CHEMISTRY_MODEL_ADAPTER_VERSION,
      operation: "forward-reaction-prediction",
      model: this.model,
      reactants: canonicalReactants,
      reagents: canonicalReagents,
      topK: boundedTopK
    };
    const scan = scanForSensitiveData(input);
    if (!scan.safe) throw new Error("Chemistry Model input contains sensitive data");
    const inputHash = hash(input);
    let response;
    try {
      const requestSignal = signal
        ? AbortSignal.any([signal, AbortSignal.timeout(this.timeoutMs)])
        : AbortSignal.timeout(this.timeoutMs);
      response = await this.fetchImplementation(`${this.baseUrl}/predict`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(input),
        signal: requestSignal
      });
    } catch (error) {
      if (signal?.aborted) throw signal.reason || error;
      throw new Error(`Chemistry Model request failed: ${error.message}`);
    }
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(`Chemistry Model rejected the request with HTTP ${response.status}`);
    if (!Array.isArray(body.predictions) || !body.predictions.length || body.predictions.length > boundedTopK) {
      throw new Error("Chemistry Model returned an invalid prediction list");
    }
    const predictions = body.predictions.map((prediction, index) => {
      const productSmiles = String(prediction.productSmiles || prediction.product_smiles || "").trim();
      const score = Number(prediction.score);
      if (!productSmiles || productSmiles.length > 4000 || !Number.isFinite(score) || score < 0 || score > 1) {
        throw new Error("Chemistry Model returned an invalid prediction");
      }
      return { rank: index + 1, productSmiles, score };
    });
    if (new Set(predictions.map((item) => item.productSmiles)).size !== predictions.length) {
      throw new Error("Chemistry Model returned duplicate product predictions");
    }
    const output = {
      adapterVersion: CHEMISTRY_MODEL_ADAPTER_VERSION,
      operation: "forward-reaction-prediction",
      model: body.model || this.model,
      inputHash,
      predictions,
      trainingDomainWarning: "Prediction applicability is limited by the model training data.",
      inferenceUsed: true,
      authority: "draft-only",
      formalRecordWrite: false
    };
    const outputScan = scanForSensitiveData(output);
    if (!outputScan.safe) throw new Error("Chemistry Model output contains sensitive data");
    return { ...output, outputHash: hash(output) };
  }
}

export function chemistryModelAdapterFeatureEnabled() {
  return String(process.env.AUTO_R_ENABLE_CHEMISTRY_MODEL_ADAPTER || "").toLowerCase() === "true";
}
