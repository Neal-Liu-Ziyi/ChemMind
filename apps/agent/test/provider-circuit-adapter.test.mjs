import assert from "node:assert/strict";
import test from "node:test";
import {
  acquireProviderCircuitPermit,
  completeProviderCircuitRequest,
  DEFAULT_PROVIDER_CIRCUIT_POLICY,
  initialProviderCircuitState,
  OpenAICompatibleResponsesAdapter
} from "../src/index.mjs";

const outputSchema = {
  name: "fake-provider-output-v1",
  schema: { type: "object", properties: { answer: { type: "string" } }, required: ["answer"], additionalProperties: false }
};

test("Fake Provider harness opens, blocks, probes, and closes the Circuit", async () => {
  const scripted = [
    { ok: false, status: 429, body: { error: { message: "rate limited" } } },
    { ok: false, status: 503, body: { error: { message: "unavailable" } } },
    { ok: true, status: 200, body: { id: "resp-ok", output_text: JSON.stringify({ answer: "grounded" }), usage: { input_tokens: 10, output_tokens: 2 } } }
  ];
  let fetchCalls = 0;
  let credentialLoads = 0;
  const adapter = new OpenAICompatibleResponsesAdapter({
    baseUrl: "https://fake-provider.invalid/v1",
    model: "fake-model",
    enabled: true,
    credentialLoader: async () => {
      credentialLoads += 1;
      return "fake-secret";
    },
    egressAuthorizer: async () => {},
    fetchImplementation: async () => {
      const response = scripted[fetchCalls++];
      return { ok: response.ok, status: response.status, json: async () => response.body };
    }
  });
  const policy = { ...DEFAULT_PROVIDER_CIRCUIT_POLICY, failureThreshold: 2, baseOpenSeconds: 5 };
  let state = initialProviderCircuitState("fake-provider", "2026-08-27T00:00:00.000Z");

  for (const second of [0, 1]) {
    const permit = acquireProviderCircuitPermit({ state, policy, now: `2026-08-27T00:00:0${second}.000Z` });
    await assert.rejects(adapter.generate({ context: { runId: "RUN-FAKE" }, outputSchema }), (error) => {
      assert.equal(error.code, "MODEL_PROVIDER_REJECTED");
      state = completeProviderCircuitRequest({ state: permit.state, policy, outcome: "transient-failure", now: `2026-08-27T00:00:0${second}.500Z` });
      return true;
    });
  }
  assert.equal(state.state, "open");
  const blocked = acquireProviderCircuitPermit({ state, policy, now: "2026-08-27T00:00:03.000Z" });
  assert.equal(blocked.allowed, false);
  assert.equal(fetchCalls, 2);
  assert.equal(credentialLoads, 2);

  const probe = acquireProviderCircuitPermit({ state, policy, now: "2026-08-27T00:00:08.000Z" });
  const result = await adapter.generate({ context: { runId: "RUN-FAKE" }, outputSchema });
  state = completeProviderCircuitRequest({ state: probe.state, policy, outcome: "success", now: "2026-08-27T00:00:08.500Z" });
  assert.equal(result.output.answer, "grounded");
  assert.equal(state.state, "closed");
  assert.equal(fetchCalls, 3);
  assert.equal(credentialLoads, 3);
});
