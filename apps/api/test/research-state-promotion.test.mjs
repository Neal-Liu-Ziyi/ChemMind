import assert from "node:assert/strict";
import test from "node:test";
import { buildPromotedReactionComponents } from "../src/repositories/research-state-repository.mjs";

test("Promotion components preserve structures and use explicit empty measurement fields", () => {
  const components = buildPromotedReactionComponents({
    components: {
      substrates: [{ rawSmiles: "Brc1ccccc1" }],
      products: [{ rawSmiles: "c1ccc(-c2ccccc2)cc1" }]
    },
    conditions: {
      catalysts: [],
      ligands: ["PPh3"],
      solvents: ["water"],
      bases: ["K2CO3"]
    }
  });
  assert.deepEqual(components.map((component) => component.role), ["reactant", "product", "ligand", "solvent", "base"]);
  assert.equal(components[0].smiles, "Brc1ccccc1");
  assert.equal(components[1].smiles, "c1ccc(-c2ccccc2)cc1");
  assert.ok(components.every((component) => component.amountValue === null && component.amountUnit === "" && component.equivalents === null));
});
