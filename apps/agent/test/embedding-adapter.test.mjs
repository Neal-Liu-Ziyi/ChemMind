import assert from "node:assert/strict";
import test from "node:test";
import { DisabledEmbeddingAdapter, OllamaEmbeddingAdapter } from "../src/index.mjs";

test("Embedding adapters are disabled and egress-denied by default", async () => {
  await assert.rejects(new DisabledEmbeddingAdapter().embed(), (error) => error.code === "EMBEDDING_ADAPTER_DISABLED");
  const adapter = new OllamaEmbeddingAdapter({ model: "fixture", dimensions: 3, enabled: true });
  await assert.rejects(adapter.embed({ inputs: ["palladium catalyst"] }), (error) => error.code === "EMBEDDING_EGRESS_AUTHORIZATION_REQUIRED");
});

test("Ollama Adapter uses the current embed contract without silent truncation", async () => {
  let request;
  const adapter = new OllamaEmbeddingAdapter({
    model: "fixture-embedding-model",
    dimensions: 3,
    enabled: true,
    egressAuthorizer: async (input) => assert.equal(input.url, "http://127.0.0.1:11434/api/embed"),
    fetchImplementation: async (url, init) => {
      request = { url, body: JSON.parse(init.body) };
      return new Response(JSON.stringify({ model: "fixture-embedding-model", embeddings: [[3, 4, 0]], prompt_eval_count: 6, total_duration: 1000 }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
  });
  const result = await adapter.embed({ inputs: ["palladium catalyst"] });
  assert.equal(request.url, "http://127.0.0.1:11434/api/embed");
  assert.equal(request.body.truncate, false);
  assert.equal(request.body.dimensions, 3);
  assert.deepEqual(result.vectors[0], [0.6, 0.8, 0]);
  assert.equal(result.promptEvalCount, 6);
  assert.match(result.responseHash, /^sha256:/);
});

test("Ollama Adapter blocks secret-like input before local transmission", async () => {
  let called = false;
  const adapter = new OllamaEmbeddingAdapter({
    model: "fixture",
    dimensions: 3,
    enabled: true,
    egressAuthorizer: async () => {},
    fetchImplementation: async () => { called = true; return new Response("{}"); }
  });
  await assert.rejects(adapter.embed({ inputs: ["apiKey=sk-this-must-not-leave-context"] }), (error) => error.code === "EMBEDDING_INPUT_SECRET_BLOCKED");
  assert.equal(called, false);
});
