import assert from "node:assert/strict";
import test from "node:test";
import {
  getModelProviderStatus,
  loadModelProviderCredential
} from "../src/services/model-provider-config.mjs";

const settingNames = [
  "MODELING_AI_BASE_URL",
  "MODELING_AI_MODEL",
  "MODELING_AI_API_KEY",
  "MODELING_AI_KEYCHAIN_SERVICE",
  "MODELING_AI_KEYCHAIN_ACCOUNT"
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
