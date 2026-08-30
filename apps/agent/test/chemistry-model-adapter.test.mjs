import assert from "node:assert/strict";
import test from "node:test";
import { LocalMolecularTransformerAdapter } from "../src/index.mjs";

test("Local Molecular Transformer Adapter is loopback-only, bounded and draft-only", async () => {
  let captured;
  const adapter = new LocalMolecularTransformerAdapter({
    baseUrl: "http://127.0.0.1:8071",
    model: "molecular-transformer-test",
    enabled: true,
    fetchImplementation: async (url, options) => {
      captured = { url, body: JSON.parse(options.body) };
      return {
        ok: true,
        status: 200,
        json: async () => ({
          model: "molecular-transformer-test",
          predictions: [
            { product_smiles: "CC=O", score: 0.9 },
            { product_smiles: "CCO", score: 0.1 }
          ]
        })
      };
    }
  });
  const result = await adapter.predictProducts({
    reactants: ["CCO"],
    reagents: ["[Pd]"],
    topK: 2
  });
  assert.equal(captured.url, "http://127.0.0.1:8071/predict");
  assert.equal(captured.body.operation, "forward-reaction-prediction");
  assert.equal(result.predictions[0].productSmiles, "CC=O");
  assert.equal(result.authority, "draft-only");
  assert.equal(result.formalRecordWrite, false);
  assert.match(result.inputHash, /^sha256:/);
  assert.match(result.outputHash, /^sha256:/);
});

test("Local Molecular Transformer Adapter rejects remote origins and malformed predictions", async () => {
  assert.throws(
    () => new LocalMolecularTransformerAdapter({ baseUrl: "https://chemistry.example" }),
    /127\.0\.0\.1/
  );
  const adapter = new LocalMolecularTransformerAdapter({
    enabled: true,
    fetchImplementation: async () => ({
      ok: true,
      status: 200,
      json: async () => ({ predictions: [{ product_smiles: "CC=O", score: 2 }] })
    })
  });
  await assert.rejects(
    adapter.predictProducts({ reactants: ["CCO"], topK: 1 }),
    /invalid prediction/
  );
});
