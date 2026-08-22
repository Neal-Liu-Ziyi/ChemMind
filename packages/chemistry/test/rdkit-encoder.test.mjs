import assert from "node:assert/strict";
import test from "node:test";

import {
  CHEMISTRY_ENCODING_PROFILE,
  MORGAN_FINGERPRINT_BITS,
  encodeMolecule,
  encodeReaction,
  getChemistryToolkitInfo,
} from "../src/rdkit-encoder.mjs";

test("reports the deterministic RDKit encoding profile", async () => {
  const info = await getChemistryToolkitInfo();
  assert.equal(info.toolkit, "RDKit");
  assert.match(info.toolkitVersion, /^\d{4}\.\d{2}\.\d+$/);
  assert.equal(info.encodingProfile, CHEMISTRY_ENCODING_PROFILE);
  assert.equal(info.fingerprintBits, MORGAN_FINGERPRINT_BITS);
});

test("canonicalizes a molecule without discarding salt, charge, or stereochemistry", async () => {
  const ethanol = await encodeMolecule("OCC");
  assert.equal(ethanol.status, "validated");
  assert.equal(ethanol.canonicalSmiles, "CCO");
  assert.equal(ethanol.morganFingerprint.length, MORGAN_FINGERPRINT_BITS);
  assert.ok(ethanol.descriptors.molecularWeight > 46);

  const salt = await encodeMolecule("[Na+].[Cl-]");
  assert.equal(salt.canonicalSmiles, "[Cl-].[Na+]");

  const stereochemical = await encodeMolecule("C[C@H](O)Cl");
  assert.match(stereochemical.canonicalSmiles, /@/);
});

test("returns an auditable invalid result instead of accepting malformed SMILES", async () => {
  const result = await encodeMolecule("C1CC");
  assert.equal(result.status, "invalid");
  assert.equal(result.canonicalSmiles, "");
  assert.equal(result.errorCode, "SMILES_PARSE_FAILED");
});

test("encodes the complete reaction and keeps invalid structures out of canonical output", async () => {
  const valid = await encodeReaction([
    { role: "reactant", name: "ethanol", smiles: "OCC" },
    { role: "catalyst", name: "palladium", smiles: "[Pd]" },
    { role: "product", name: "ethanal", smiles: "CC=O" },
  ]);
  assert.equal(valid.status, "validated");
  assert.equal(valid.canonicalReactionSmiles, "CCO>[Pd]>CC=O");

  const invalid = await encodeReaction([
    { role: "reactant", name: "broken", smiles: "C1CC" },
    { role: "product", name: "ethanol", smiles: "CCO" },
  ]);
  assert.equal(invalid.status, "invalid");
  assert.equal(invalid.canonicalReactionSmiles, "");
  assert.equal(invalid.invalidComponentCount, 1);
});
