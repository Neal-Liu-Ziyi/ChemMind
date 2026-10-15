import crypto from "node:crypto";
import { scanForSensitiveData, validateValueAgainstJsonSchema } from "./tool-proxy.mjs";

function providerRetryAfterMs(response){
 const value=response.headers?.get?.('retry-after');
 if(value==null)return 2000;
 const milliseconds=Number.isFinite(Number(value))?Number(value)*1000:Date.parse(value)-Date.now();
 return Number.isFinite(milliseconds)?Math.max(0,milliseconds):2000;
}

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, child]) => [key, stableValue(child)]));
  }
  return value;
}

function sha256(value) {
  return crypto.createHash("sha256").update(JSON.stringify(stableValue(value))).digest("hex");
}

export function estimateModelInputTokens({ context, outputSchema, tools = [], providerInputOverheadTokens = 0 }) {
  const characters = JSON.stringify({ context, outputSchema, tools }).length;
  return Math.ceil(characters / 4) + Number(providerInputOverheadTokens || 0);
}

function modelImageInputs(images) {
  if (!Array.isArray(images) || images.length > 4 || images.some((image) =>
    !['image/png','image/jpeg','image/webp'].includes(image.mediaType)
    || typeof image.data !== 'string' || image.data.length > 12_000_000
    || !/^[A-Za-z0-9+/]+={0,2}$/.test(image.data))) {
    throw new ModelAdapterError('Image input is invalid or exceeds the four-image limit', 'MODEL_IMAGE_INPUT_INVALID');
  }
  return images;
}

export class ModelAdapterError extends Error {
  constructor(message, code, details = {}) {
    super(message);
    this.name = "ModelAdapterError";
    this.code = code;
    this.details = details;
  }
}

export class DisabledModelAdapter {
  constructor(reason = "feature-flag-disabled") {
    this.reason = reason;
  }

  status() {
    return { enabled: false, protocol: "openai-responses", reason: this.reason };
  }

  async generate() {
    throw new ModelAdapterError(
      "ModelAdapter is disabled by feature flag; deterministic Harness fallback remains active",
      "MODEL_ADAPTER_DISABLED",
      { reason: this.reason }
    );
  }
}

export class OpenAICompatibleResponsesAdapter {
  constructor({ baseUrl, model, credentialLoader, fetchImplementation = fetch, egressAuthorizer = null, inputTokenOverhead = 0, enabled = false, timeoutMs = 120_000 }) {
    this.baseUrl = String(baseUrl || "").replace(/\/+$/, "");
    this.model = String(model || "").trim();
    this.credentialLoader = credentialLoader;
    this.fetchImplementation = fetchImplementation;
    this.egressAuthorizer = egressAuthorizer;
    this.inputTokenOverhead = Number(inputTokenOverhead || 0);
    this.enabled = enabled === true;
    this.timeoutMs = timeoutMs;
  }

  status() {
    return {
      enabled: this.enabled,
      protocol: "openai-responses",
      model: this.model || null,
      baseUrl: this.baseUrl || null,
      reason: this.enabled ? null : "feature-flag-disabled"
    };
  }

  async generate({ context, outputSchema, tools = [], maxOutputTokens = 2000, maxTotalTokens = null, reasoningEffort = "low", metadata = {}, signal = null, images = [], retainOverBudgetResult=false, promptCache=null, timeoutMs=this.timeoutMs }) {
    if (!this.enabled) throw new ModelAdapterError("ModelAdapter is disabled by feature flag", "MODEL_ADAPTER_DISABLED");
    if (signal?.aborted) {
      const reason = signal.reason;
      throw new ModelAdapterError(reason?.message || "Model request was cancelled", reason?.code || "MODEL_REQUEST_ABORTED", {
        modelExecutionStarted: false
      });
    }
    if (!this.baseUrl || !this.model) throw new ModelAdapterError("Model Provider configuration is incomplete", "MODEL_PROVIDER_INCOMPLETE");
    if (!outputSchema?.name || !outputSchema?.schema || typeof outputSchema.schema !== "object") {
      throw new ModelAdapterError("Model output Schema is required", "MODEL_OUTPUT_SCHEMA_REQUIRED");
    }
    const contextDlp = scanForSensitiveData(context);
    if (!contextDlp.safe) {
      throw new ModelAdapterError("Model context contains sensitive data", "MODEL_CONTEXT_SECRET_BLOCKED", { findings: contextDlp.findings });
    }
    const boundedOutputTokens = Number(maxOutputTokens);
    if (!Number.isInteger(boundedOutputTokens) || boundedOutputTokens < 1 || boundedOutputTokens > 2_000_000) {
      throw new ModelAdapterError("Model output token budget is invalid", "MODEL_OUTPUT_BUDGET_INVALID");
    }
    const boundedTotalTokens = maxTotalTokens == null ? null : Number(maxTotalTokens);
    if (boundedTotalTokens != null && (!Number.isInteger(boundedTotalTokens) || boundedTotalTokens < boundedOutputTokens)) {
      throw new ModelAdapterError("Model total token budget is invalid", "MODEL_TOTAL_BUDGET_INVALID");
    }
    const imageContent = modelImageInputs(images);
    const cacheKey=promptCache?.key;
    if(cacheKey!=null&&(typeof cacheKey!=='string'||!/^[a-zA-Z0-9:_-]{1,64}$/.test(cacheKey)))throw new ModelAdapterError('Invalid prompt cache key','MODEL_CACHE_KEY_INVALID');
    const {stablePrefix,...dynamic}=context;
    const explicitCache=!!cacheKey&&!!stablePrefix&&process.env.AUTO_R_ENABLE_EXPLICIT_PROMPT_CACHE==='true';
    const requestBody = {
      model: this.model,
      store: false,
      input: [...(stablePrefix?[{role:'user',content:[{type:'input_text',text:JSON.stringify(stableValue(stablePrefix)),...(explicitCache?{prompt_cache_breakpoint:{mode:'explicit'}}:{})}]}]:[]),{ role: "user", content: [{ type: "input_text", text: JSON.stringify(stablePrefix?dynamic:context) }, ...imageContent.map((image) => ({ type: 'input_image', image_url: `data:${image.mediaType};base64,${image.data}`, detail: 'high' }))] }],
      ...(cacheKey?{prompt_cache_key:cacheKey}:{}),
      ...(explicitCache?{prompt_cache_options:{mode:'explicit'}}:{}),
      text: { format: { type: "json_schema", name: outputSchema.name, strict: true, schema: outputSchema.schema } },
      max_output_tokens: boundedOutputTokens,
      reasoning: { effort: reasoningEffort },
      tools: Array.isArray(tools) ? tools : [],
      tool_choice: "auto",
      parallel_tool_calls: false,
      metadata: Object.fromEntries(Object.entries(metadata).slice(0, 16).map(([key, value]) => [String(key).slice(0, 64), String(value).slice(0, 512)]))
    };
    const requestHash = `sha256:${sha256(requestBody)}`;
    const estimatedInputTokens = estimateModelInputTokens({ context, outputSchema, tools, providerInputOverheadTokens: this.inputTokenOverhead }) + imageContent.length * 4096;
    if (boundedTotalTokens != null && estimatedInputTokens + boundedOutputTokens > boundedTotalTokens) {
      throw new ModelAdapterError("Compiled model context exceeds the Run token budget", "MODEL_CONTEXT_BUDGET_EXCEEDED", {
        estimatedInputTokens,
        maxOutputTokens: boundedOutputTokens,
        maxTotalTokens: boundedTotalTokens,
        requestHash,
        modelExecutionStarted: false,
        modelCallMetadata: {
          provider: "openai-compatible",
          protocol: "responses",
          model: this.model,
          requestHash,
          responseHash: null,
          usage: null,
          toolCalls: []
        }
      });
    }
    if (typeof this.egressAuthorizer === "function") {
      try {
        await this.egressAuthorizer({
          url: `${this.baseUrl}/responses`,
          method: "POST",
          dataClass: "model-context"
        });
      } catch (error) {
        throw new ModelAdapterError(`Model Provider egress was blocked: ${error.message}`, "MODEL_EGRESS_BLOCKED", {
          requestHash,
          causeCode: error.code || null
        });
      }
    }
    let credential;
    try {
      credential = await this.credentialLoader();
    } catch (error) {
      throw new ModelAdapterError(error.message, "MODEL_CREDENTIAL_UNAVAILABLE");
    }
    let response, body;
    try {
      if (signal?.aborted) {
        const reason = signal.reason;
        throw new ModelAdapterError(reason?.message || "Model request was cancelled", reason?.code || "MODEL_REQUEST_ABORTED", {
          requestHash,
          modelExecutionStarted: false
        });
      }
      const requestSignal = signal
        ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)])
        : AbortSignal.timeout(timeoutMs);
      response = await this.fetchImplementation(`${this.baseUrl}/responses`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${credential}` },
        body: JSON.stringify(requestBody),
        signal: requestSignal
      });
      body = await response.json();
    } catch (error) {
      if (error instanceof ModelAdapterError) throw error;
      if (signal?.aborted) {
        const reason = signal.reason;
        throw new ModelAdapterError(reason?.message || "Model Provider request was cancelled", reason?.code || "MODEL_REQUEST_ABORTED", {
          requestHash,
          modelExecutionStarted: true
        });
      }
      throw new ModelAdapterError(`Model Provider request failed: ${error.message}`, "MODEL_PROVIDER_REQUEST_FAILED", { requestHash, modelExecutionStarted: true });
    }
    if (!response.ok) {
      const providerMessage = String(body?.error?.message || body?.error || `HTTP ${response.status}`).slice(0, 500);
      const retryAfterMs=providerRetryAfterMs(response);
      throw new ModelAdapterError(`Model Provider rejected the request: ${providerMessage}`, "MODEL_PROVIDER_REJECTED", { requestHash, status: response.status, modelExecutionStarted: response.status!==429,...(response.status===429?{retryAfterMs}:{} ) });
    }
    const outputText = typeof body.output_text === "string"
      ? body.output_text
      : (body.output || []).flatMap((item) => item.content || []).find((item) => item.type === "output_text")?.text || "";
    if (!outputText) throw new ModelAdapterError("Model response did not contain structured output", "MODEL_OUTPUT_EMPTY", { requestHash, responseId: body.id || null, modelExecutionStarted: true });
    let output;
    try {
      output = JSON.parse(outputText);
    } catch {
      throw new ModelAdapterError("Model structured output is not valid JSON", "MODEL_OUTPUT_INVALID_JSON", { requestHash, responseId: body.id || null, modelExecutionStarted: true });
    }
    try {
      validateValueAgainstJsonSchema(output, outputSchema.schema, "model-output");
    } catch (error) {
      throw new ModelAdapterError("Model structured output failed local Schema validation", "MODEL_OUTPUT_SCHEMA_INVALID", {
        requestHash,
        responseId: body.id || null,
        modelExecutionStarted: true,
        causeCode: error.code || null
      });
    }
    const outputDlp = scanForSensitiveData(output);
    if (!outputDlp.safe) throw new ModelAdapterError("Model output contains sensitive data", "MODEL_OUTPUT_SECRET_BLOCKED", { findings: outputDlp.findings, requestHash, responseId: body.id || null, modelExecutionStarted: true });
    const result = {
      provider: "openai-compatible",
      protocol: "responses",
      model: body.model || this.model,
      responseId: body.id || null,
      requestHash,
      responseHash: `sha256:${sha256({ output, usage: body.usage || null, responseId: body.id || null })}`,
      output,
      usage: body.usage || null,
      toolCalls: (body.output || []).filter((item) => item.type === "function_call").map((item) => ({ callId: item.call_id, name: item.name, arguments: item.arguments }))
    };
    const actualInputTokens = Number(result.usage?.input_tokens || 0);
    const actualOutputTokens = Number(result.usage?.output_tokens || 0);
    if (boundedTotalTokens != null && actualInputTokens + actualOutputTokens > boundedTotalTokens) {
      const error=new ModelAdapterError("Model Provider usage exceeded the Run token budget", "MODEL_TOKEN_BUDGET_EXCEEDED", {
        usage: result.usage,
        maxTotalTokens: boundedTotalTokens,
        requestHash: result.requestHash,
        responseHash: result.responseHash,
        responseId: result.responseId,
        modelExecutionStarted: true,
        modelCallMetadata: { ...result, output: undefined }
      });
      if(retainOverBudgetResult)Object.defineProperty(error,'completedResult',{value:result});
      throw error;
    }
    return result;
  }
}

export class AnthropicMessagesAdapter {
  constructor({
    baseUrl = "https://api.anthropic.com/v1",
    model,
    credentialLoader,
    fetchImplementation = fetch,
    egressAuthorizer = null,
    inputTokenOverhead = 0,
    enabled = false,
    timeoutMs = 120_000,
    apiVersion = "2023-06-01"
  }) {
    this.baseUrl = String(baseUrl || "").replace(/\/+$/, "");
    this.model = String(model || "").trim();
    this.credentialLoader = credentialLoader;
    this.fetchImplementation = fetchImplementation;
    this.egressAuthorizer = egressAuthorizer;
    this.inputTokenOverhead = Number(inputTokenOverhead || 0);
    this.enabled = enabled === true;
    this.timeoutMs = timeoutMs;
    this.apiVersion = String(apiVersion || "2023-06-01");
  }

  status() {
    return {
      enabled: this.enabled,
      protocol: "anthropic-messages",
      model: this.model || null,
      baseUrl: this.baseUrl || null,
      reason: this.enabled ? null : "feature-flag-disabled"
    };
  }

  async generate({
    context,
    outputSchema,
    tools = [],
    maxOutputTokens = 2000,
    maxTotalTokens = null,
    metadata = {},
    signal = null,
    images = [],
    retainOverBudgetResult = false,
    timeoutMs = this.timeoutMs
  }) {
    if (!this.enabled) throw new ModelAdapterError("Anthropic Adapter is disabled by feature flag", "MODEL_ADAPTER_DISABLED");
    if (signal?.aborted) {
      const reason = signal.reason;
      throw new ModelAdapterError(reason?.message || "Model request was cancelled", reason?.code || "MODEL_REQUEST_ABORTED", { modelExecutionStarted: false });
    }
    if (!this.baseUrl || !this.model) throw new ModelAdapterError("Anthropic Provider configuration is incomplete", "MODEL_PROVIDER_INCOMPLETE");
    if (!outputSchema?.name || !outputSchema?.schema || typeof outputSchema.schema !== "object") {
      throw new ModelAdapterError("Model output Schema is required", "MODEL_OUTPUT_SCHEMA_REQUIRED");
    }
    if (tools.length) {
      throw new ModelAdapterError("Anthropic Adapter Tool execution is not evaluated for this boundary", "MODEL_TOOLS_NOT_SUPPORTED");
    }
    const contextDlp = scanForSensitiveData(context);
    if (!contextDlp.safe) throw new ModelAdapterError("Model context contains sensitive data", "MODEL_CONTEXT_SECRET_BLOCKED", { findings: contextDlp.findings });
    const boundedOutputTokens = Number(maxOutputTokens);
    if (!Number.isInteger(boundedOutputTokens) || boundedOutputTokens < 1 || boundedOutputTokens > 2_000_000) {
      throw new ModelAdapterError("Model output token budget is invalid", "MODEL_OUTPUT_BUDGET_INVALID");
    }
    const boundedTotalTokens = maxTotalTokens == null ? null : Number(maxTotalTokens);
    const imageContent = modelImageInputs(images);
    const estimatedInputTokens = estimateModelInputTokens({
      context,
      outputSchema,
      tools: [],
      providerInputOverheadTokens: this.inputTokenOverhead
    }) + imageContent.length * 4096;
    if (boundedTotalTokens != null && estimatedInputTokens + boundedOutputTokens > boundedTotalTokens) {
      throw new ModelAdapterError("Compiled model context exceeds the Run token budget", "MODEL_CONTEXT_BUDGET_EXCEEDED", {
        estimatedInputTokens,
        maxOutputTokens: boundedOutputTokens,
        maxTotalTokens: boundedTotalTokens,
        modelExecutionStarted: false
      });
    }
    const outputToolName = `emit_${String(outputSchema.name).replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 48)}`;
    const requestBody = {
      model: this.model,
      max_tokens: boundedOutputTokens,
      messages: [{
        role: "user",
        content: [{ type: "text", text: JSON.stringify(context) }, ...imageContent.map((image) => ({ type: 'image', source: { type: 'base64', media_type: image.mediaType, data: image.data } }))]
      }],
      tools: [{
        name: outputToolName,
        description: "Return the exact structured result for local verification.",
        input_schema: outputSchema.schema
      }],
      tool_choice: { type: "tool", name: outputToolName },
      metadata: {
        user_id: `auto-r-${sha256(Object.fromEntries(Object.entries(metadata).slice(0, 16)))}`.slice(0, 128)
      }
    };
    const requestHash = `sha256:${sha256(requestBody)}`;
    if (typeof this.egressAuthorizer === "function") {
      try {
        await this.egressAuthorizer({ url: `${this.baseUrl}/messages`, method: "POST", dataClass: "model-context" });
      } catch (error) {
        throw new ModelAdapterError(`Anthropic Provider egress was blocked: ${error.message}`, "MODEL_EGRESS_BLOCKED", { requestHash, causeCode: error.code || null });
      }
    }
    let credential;
    try {
      credential = await this.credentialLoader();
    } catch (error) {
      throw new ModelAdapterError(error.message, "MODEL_CREDENTIAL_UNAVAILABLE");
    }
    let response, body;
    try {
      const requestSignal = signal
        ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)])
        : AbortSignal.timeout(timeoutMs);
      response = await this.fetchImplementation(`${this.baseUrl}/messages`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-api-key": credential,
          "anthropic-version": this.apiVersion
        },
        body: JSON.stringify(requestBody),
        signal: requestSignal
      });
      body = await response.json();
    } catch (error) {
      if (signal?.aborted) {
        const reason = signal.reason;
        throw new ModelAdapterError(reason?.message || "Anthropic Provider request was cancelled", reason?.code || "MODEL_REQUEST_ABORTED", { requestHash, modelExecutionStarted: true });
      }
      throw new ModelAdapterError(`Anthropic Provider request failed: ${error.message}`, "MODEL_PROVIDER_REQUEST_FAILED", { requestHash, modelExecutionStarted: true });
    }
    if (!response.ok) {
      const providerMessage = String(body?.error?.message || body?.error || `HTTP ${response.status}`).slice(0, 500);
      throw new ModelAdapterError(`Anthropic Provider rejected the request: ${providerMessage}`, "MODEL_PROVIDER_REJECTED", {
        requestHash,
        status: response.status,
        modelExecutionStarted: response.status!==429,
        ...(response.status===429?{retryAfterMs:providerRetryAfterMs(response)}:{})
      });
    }
    const toolUse = (body.content || []).find((item) => item.type === "tool_use" && item.name === outputToolName);
    if (!toolUse || !toolUse.input || typeof toolUse.input !== "object") {
      throw new ModelAdapterError("Anthropic response did not contain the required structured tool output", "MODEL_OUTPUT_EMPTY", {
        requestHash,
        responseId: body.id || null,
        modelExecutionStarted: true
      });
    }
    try {
      validateValueAgainstJsonSchema(toolUse.input, outputSchema.schema, "model-output");
    } catch (error) {
      throw new ModelAdapterError("Anthropic structured output failed local Schema validation", "MODEL_OUTPUT_SCHEMA_INVALID", {
        requestHash,
        responseId: body.id || null,
        modelExecutionStarted: true,
        causeCode: error.code || null
      });
    }
    const outputDlp = scanForSensitiveData(toolUse.input);
    if (!outputDlp.safe) throw new ModelAdapterError("Model output contains sensitive data", "MODEL_OUTPUT_SECRET_BLOCKED", { findings: outputDlp.findings, requestHash, responseId: body.id || null, modelExecutionStarted: true });
    const result = {
      provider: "anthropic",
      protocol: "messages",
      model: body.model || this.model,
      responseId: body.id || null,
      requestHash,
      responseHash: `sha256:${sha256({ output: toolUse.input, usage: body.usage || null, responseId: body.id || null })}`,
      output: toolUse.input,
      usage: body.usage || null,
      toolCalls: []
    };
    const actualInputTokens = Number(result.usage?.input_tokens || 0);
    const actualOutputTokens = Number(result.usage?.output_tokens || 0);
    if (boundedTotalTokens != null && actualInputTokens + actualOutputTokens > boundedTotalTokens) {
      const error=new ModelAdapterError("Anthropic Provider usage exceeded the Run token budget", "MODEL_TOKEN_BUDGET_EXCEEDED", {
        usage: result.usage,
        maxTotalTokens: boundedTotalTokens,
        requestHash: result.requestHash,
        responseHash: result.responseHash,
        responseId: result.responseId,
        modelExecutionStarted: true,
        modelCallMetadata: { ...result, output: undefined }
      });
      if(retainOverBudgetResult)Object.defineProperty(error,'completedResult',{value:result});
      throw error;
    }
    return result;
  }
}

export function modelAdapterFeatureEnabled() {
  return String(process.env.AUTO_R_ENABLE_MODEL_ADAPTER || "").toLowerCase() === "true";
}
