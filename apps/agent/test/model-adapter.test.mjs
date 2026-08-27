import assert from "node:assert/strict";
import test from "node:test";
import {
  DisabledModelAdapter,
  ModelAdapterError,
  OpenAICompatibleResponsesAdapter
} from "../src/index.mjs";

const outputSchema = {
  name: "retrieval-draft-v1",
  schema: { type: "object", properties: { answer: { type: "string" } }, required: ["answer"], additionalProperties: false }
};

test("ModelAdapter is disabled by default and never calls a provider", async () => {
  const adapter = new DisabledModelAdapter();
  assert.equal(adapter.status().enabled, false);
  await assert.rejects(adapter.generate({ context: {}, outputSchema }), (error) => {
    assert.equal(error.code, "MODEL_ADAPTER_DISABLED");
    return true;
  });
});

test("Responses Adapter sends safe structured-output requests and returns hashes", async () => {
  let captured;
  const adapter = new OpenAICompatibleResponsesAdapter({
    baseUrl: "https://provider.example/v1",
    model: "gpt-5.6-terra",
    enabled: true,
    credentialLoader: async () => "secret-not-returned",
    fetchImplementation: async (url, options) => {
      captured = { url, options, body: JSON.parse(options.body) };
      return { ok: true, status: 200, json: async () => ({ id: "resp-1", model: "gpt-5.6-terra", output_text: JSON.stringify({ answer: "draft" }), usage: { input_tokens: 12, output_tokens: 4 } }) };
    }
  });
  const result = await adapter.generate({
    context: { runId: "RUN-001", sourceSpanIds: ["LIT-001:p1"] },
    outputSchema,
    maxOutputTokens: 500,
    metadata: { runId: "RUN-001" }
  });
  assert.equal(captured.url, "https://provider.example/v1/responses");
  assert.equal(captured.body.store, false);
  assert.equal(captured.body.model, "gpt-5.6-terra");
  assert.equal(captured.body.text.format.type, "json_schema");
  assert.equal(result.output.answer, "draft");
  assert.match(result.requestHash, /^sha256:/);
  assert.match(result.responseHash, /^sha256:/);
  assert.equal(JSON.stringify(result).includes("secret-not-returned"), false);
});

test("Responses Adapter blocks secret-like Context and invalid model output", async () => {
  const adapter = new OpenAICompatibleResponsesAdapter({
    baseUrl: "https://provider.example/v1",
    model: "gpt-5.6-terra",
    enabled: true,
    credentialLoader: async () => "secret",
    fetchImplementation: async () => ({ ok: true, status: 200, json: async () => ({ id: "resp-2", output_text: "not json" }) })
  });
  await assert.rejects(adapter.generate({ context: { apiKey: "do-not-send" }, outputSchema }), (error) => error.code === "MODEL_CONTEXT_SECRET_BLOCKED");
  await assert.rejects(adapter.generate({ context: { runId: "RUN-001" }, outputSchema }), (error) => error.code === "MODEL_OUTPUT_INVALID_JSON");
  assert.ok(ModelAdapterError);
});

test("Responses Adapter fails closed when provider egress is not authorized", async () => {
  let fetchCalled = false;
  let credentialLoaded = false;
  const adapter = new OpenAICompatibleResponsesAdapter({
    baseUrl: "https://provider.example/v1",
    model: "gpt-5.6-terra",
    enabled: true,
    credentialLoader: async () => {
      credentialLoaded = true;
      return "secret";
    },
    egressAuthorizer: async () => {
      const error = new Error("not allowlisted");
      error.code = "EGRESS_NOT_ALLOWLISTED";
      throw error;
    },
    fetchImplementation: async () => {
      fetchCalled = true;
      return { ok: true, status: 200, json: async () => ({}) };
    }
  });
  await assert.rejects(adapter.generate({ context: { runId: "RUN-001" }, outputSchema }), (error) => error.code === "MODEL_EGRESS_BLOCKED");
  assert.equal(fetchCalled, false);
  assert.equal(credentialLoaded, false);
});
