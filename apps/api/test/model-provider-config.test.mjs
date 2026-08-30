import assert from "node:assert/strict";
import test from "node:test";
import {
  getAnthropicProviderStatus,
  getChemistryModelProviderStatus,
  getModelProviderStatus,
  loadAnthropicProviderCredential,
  loadModelProviderCredential
} from "../src/services/model-provider-config.mjs";

const settingNames = [
  "MODELING_AI_BASE_URL",
  "MODELING_AI_MODEL",
  "MODELING_AI_API_KEY",
  "MODELING_AI_KEYCHAIN_SERVICE",
  "MODELING_AI_KEYCHAIN_ACCOUNT",
  "ANTHROPIC_AI_BASE_URL",
  "ANTHROPIC_AI_MODEL",
  "ANTHROPIC_AI_API_KEY",
  "ANTHROPIC_AI_KEYCHAIN_SERVICE",
  "ANTHROPIC_AI_KEYCHAIN_ACCOUNT",
  "AUTO_R_ENABLE_ANTHROPIC_ADAPTER",
  "CHEMISTRY_MODEL_BASE_URL",
  "CHEMISTRY_MODEL_MODEL",
  "AUTO_R_ENABLE_CHEMISTRY_MODEL_ADAPTER"
];

async function withProviderEnvironment(values, work) {
  const previous = Object.fromEntries(settingNames.map((name) => [name, process.env[name]]));
  for (const name of settingNames) delete process.env[name];
  Object.assign(process.env, values);
  try {
    return await work();
  } finally {
    for (const name of settingNames) {
      if (previous[name] === undefined) delete process.env[name];
      else process.env[name] = previous[name];
    }
  }
}

test("model provider supports an environment credential without exposing it in status", () =>
  withProviderEnvironment({
    MODELING_AI_BASE_URL: "https://provider.example",
    MODELING_AI_MODEL: "test-model",
    MODELING_AI_API_KEY: "test-secret"
  }, async () => {
    const status = await getModelProviderStatus();
    assert.equal(status.status, "configured");
    assert.equal(status.keySource, "environment");
    assert.equal(status.model, "test-model");
    assert.equal("credential" in status, false);
    assert.equal(await loadModelProviderCredential(), "test-secret");
  }));

test("model provider remains unavailable without a credential source", () =>
  withProviderEnvironment({
    MODELING_AI_BASE_URL: "https://provider.example",
    MODELING_AI_MODEL: "test-model"
  }, async () => {
    const status = await getModelProviderStatus();
    assert.equal(status.status, "not-configured");
    assert.equal(status.keySource, null);
    await assert.rejects(loadModelProviderCredential(), /not configured/);
  }));

test("Anthropic provider configuration remains secret-free and independently gated", () =>
  withProviderEnvironment({
    ANTHROPIC_AI_BASE_URL: "https://api.anthropic.example/v1",
    ANTHROPIC_AI_MODEL: "claude-test",
    ANTHROPIC_AI_API_KEY: "anthropic-test-secret"
  }, async () => {
    const status = await getAnthropicProviderStatus();
    assert.equal(status.status, "configured");
    assert.equal(status.protocol, "anthropic-messages");
    assert.equal(status.keySource, "environment");
    assert.equal("credential" in status, false);
    assert.equal(await loadAnthropicProviderCredential(), "anthropic-test-secret");
  }));

test("Chemistry Model provider accepts only explicit loopback configuration", () =>
  withProviderEnvironment({
    CHEMISTRY_MODEL_BASE_URL: "http://127.0.0.1:8071",
    CHEMISTRY_MODEL_MODEL: "molecular-transformer-forward",
    AUTO_R_ENABLE_CHEMISTRY_MODEL_ADAPTER: "true"
  }, async () => {
    const status = await getChemistryModelProviderStatus();
    assert.equal(status.status, "configured");
    assert.equal(status.localOnly, true);
    assert.equal(status.executionEnabled, true);
    assert.equal(status.keySource, null);
  }));

test("Chemistry Model provider rejects remote configuration", () =>
  withProviderEnvironment({
    CHEMISTRY_MODEL_BASE_URL: "https://chemistry.example",
    CHEMISTRY_MODEL_MODEL: "molecular-transformer-forward",
    AUTO_R_ENABLE_CHEMISTRY_MODEL_ADAPTER: "true"
  }, async () => {
    const status = await getChemistryModelProviderStatus();
    assert.equal(status.status, "not-configured");
    assert.equal(status.baseUrl, null);
  }));
