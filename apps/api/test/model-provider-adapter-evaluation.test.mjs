import assert from "node:assert/strict";
import test from "node:test";
import { evaluateModelProviderAdapter } from "../src/services/model-adapter-service.mjs";

const profile = {
  profileId: "provider-test",
  version: 2,
  profileHash: `sha256:${"a".repeat(64)}`,
  providerKind: "general-llm",
  protocol: "anthropic-messages",
  modelRef: "claude-test",
  endpointHash: `sha256:${"b".repeat(64)}`,
  deploymentStatus: "available",
  evaluationStatus: "unverified",
  currentDeployment: true
};

test("Fixed Provider Adapter probe persists only hashes and upgrades the Profile", async () => {
  let storedInput;
  let registryCalls = 0;
  const result = await evaluateModelProviderAdapter(profile.profileId, 2, {
    reason: "Evaluate fixed structured output.",
    idempotencyKey: "provider-probe-1",
    researcherConfirmed: true
  }, {
    getExisting: async () => null,
    getRegistry: async () => {
      registryCalls += 1;
      return {
        profiles: registryCalls === 1
          ? [profile]
          : [profile, { ...profile, version: 3, evaluationStatus: "limited" }]
      };
    },
    adapter: {
      generate: async () => ({
        requestHash: "sha256:request",
        responseHash: "sha256:response",
        usage: { input_tokens: 8, output_tokens: 2 },
        output: { probeId: "auto-r-provider-probe-v1", status: "ok" }
      })
    },
    acquireProviderRequest: async () => ({ allowed: true }),
    completeProviderRequest: async () => {},
    createEvaluation: async (input) => {
      storedInput = input;
      return { evaluation: { id: "MPE-1", ...input }, created: true };
    }
  });
  assert.equal(result.evaluation.status, "passed");
  assert.equal(result.upgradedProfile.version, 3);
  assert.equal(Object.hasOwn(storedInput, "output"), false);
  assert.equal(storedInput.requestHash, "sha256:request");
  assert.equal(storedInput.responseHash, "sha256:response");
});

test("Provider Adapter probe requires researcher confirmation before Provider access", async () => {
  let providerCalled = false;
  await assert.rejects(
    evaluateModelProviderAdapter(profile.profileId, 2, {
      reason: "Missing confirmation.",
      idempotencyKey: "provider-probe-blocked",
      researcherConfirmed: false
    }, {
      adapter: { generate: async () => { providerCalled = true; } }
    }),
    /Researcher confirmation/
  );
  assert.equal(providerCalled, false);
});
