import assert from "node:assert/strict";
import test from "node:test";
import { registerConfiguredEmbeddingProfile } from "../src/services/embedding-profile-service.mjs";

const payload = {
  profileId: "ollama-qwen3-embedding-0.6b",
  expectedModel: "qwen3-embedding:0.6b",
  expectedDimensions: 1024,
  maxInputCharacters: 12000,
  reason: "Register the exact local model for source-grounded evaluation only.",
  idempotencyKey: "embedding-profile-register-test",
  researcherConfirmed: true
};

test("configured Ollama Profile registration pins metadata and probe hashes", async () => {
  const previous = {
    baseUrl: process.env.OLLAMA_EMBEDDING_BASE_URL,
    model: process.env.OLLAMA_EMBEDDING_MODEL,
    dimensions: process.env.OLLAMA_EMBEDDING_DIMENSIONS
  };
  process.env.OLLAMA_EMBEDDING_BASE_URL = "http://127.0.0.1:11434";
  process.env.OLLAMA_EMBEDDING_MODEL = payload.expectedModel;
  process.env.OLLAMA_EMBEDDING_DIMENSIONS = "1024";
  let storedInput;
  try {
    const result = await registerConfiguredEmbeddingProfile(payload, {
      fetchImplementation: async (url, init) => {
        if (url.endsWith("/api/tags")) {
          return new Response(JSON.stringify({ models: [{ name: payload.expectedModel, digest: "a".repeat(64), size: 639000000, details: { family: "qwen3", parameter_size: "0.6B", quantization_level: "Q8_0" } }] }), { status: 200, headers: { "Content-Type": "application/json" } });
        }
        assert.equal(url, "http://127.0.0.1:11434/api/embed");
        const body = JSON.parse(init.body);
        assert.equal(body.truncate, false);
        assert.equal(body.input[0], "ChemMind local embedding profile verification probe.");
        return new Response(JSON.stringify({ model: payload.expectedModel, embeddings: [[1, ...Array(1023).fill(0)]], prompt_eval_count: 10 }), { status: 200, headers: { "Content-Type": "application/json" } });
      },
      createProfileImplementation: async (input) => {
        storedInput = input;
        return { id: input.profileId, version: 1, contentHash: `sha256:${"b".repeat(64)}`, ...input };
      }
    });
    assert.equal(storedInput.status, "evaluation");
    assert.equal(storedInput.configuration.modelDigest, "a".repeat(64));
    assert.equal(storedInput.configuration.truncate, false);
    assert.equal(result.verification.dimensions, 1024);
    assert.equal(result.verification.researchDataUsed, false);
  } finally {
    if (previous.baseUrl == null) delete process.env.OLLAMA_EMBEDDING_BASE_URL; else process.env.OLLAMA_EMBEDDING_BASE_URL = previous.baseUrl;
    if (previous.model == null) delete process.env.OLLAMA_EMBEDDING_MODEL; else process.env.OLLAMA_EMBEDDING_MODEL = previous.model;
    if (previous.dimensions == null) delete process.env.OLLAMA_EMBEDDING_DIMENSIONS; else process.env.OLLAMA_EMBEDDING_DIMENSIONS = previous.dimensions;
  }
});

test("Profile registration rejects non-loopback Ollama origins", async () => {
  const previous = process.env.OLLAMA_EMBEDDING_BASE_URL;
  process.env.OLLAMA_EMBEDDING_BASE_URL = "https://example.com";
  try {
    await assert.rejects(registerConfiguredEmbeddingProfile(payload, {
      fetchImplementation: async () => { throw new Error("must not call"); },
      createProfileImplementation: async () => { throw new Error("must not write"); }
    }), /literal 127\.0\.0\.1/);
  } finally {
    if (previous == null) delete process.env.OLLAMA_EMBEDDING_BASE_URL; else process.env.OLLAMA_EMBEDDING_BASE_URL = previous;
  }
});
