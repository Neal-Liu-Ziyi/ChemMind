import assert from "node:assert/strict";
import test from "node:test";
import {
  buildModelingDatasetPreview,
  MODELING_DATASET_SCHEMA_VERSION,
  MODELING_FEATURE_PROFILE
} from "../src/modeling-dataset.mjs";

const at = (day) => `2026-01-${String(day).padStart(2, "0")}T00:00:00.000Z`;

test('preview fingerprints bind rows, source versions and split settings deterministically',()=>{
 const source=sourceFor([reaction('R1',1)]),configuration={target:'yield-percent',informationCutoff:at(4),splitStrategy:'temporal-grouped',testFraction:0.2};
 const original=buildModelingDatasetPreview(source,configuration).previewHash;
 assert.match(original,/^[a-f0-9]{64}$/);assert.equal(buildModelingDatasetPreview(structuredClone(source),configuration).previewHash,original);
 for(const mutate of [s=>{s.reactions[0].yieldPercent=75;},s=>{s.evidence[0].sourceFingerprint='new-source-version';},s=>{s.evidence[0].sourceAvailable=false;}]){const changed=structuredClone(source);mutate(changed);assert.notEqual(buildModelingDatasetPreview(changed,configuration).previewHash,original);}
 assert.notEqual(buildModelingDatasetPreview(source,{...configuration,testFraction:0.3}).previewHash,original);
});

test('unavailable sources and inferred targets are excluded without exposing target features',()=>{
 const configuration={target:'yield-percent',informationCutoff:at(4),splitStrategy:'temporal-grouped',testFraction:0.2};
 for(const [patch,code] of [[{sourceAvailable:false},'SOURCE_EVIDENCE_UNAVAILABLE'],[{evidenceBasis:'inferred'},'SOURCE_EVIDENCE_NOT_MEASURED'],[{evidenceBasis:'unknown'},'SOURCE_EVIDENCE_NOT_MEASURED']]){
  const source=sourceFor([reaction('R1',1)]);Object.assign(source.evidence[0],patch);
  const row=buildModelingDatasetPreview(source,configuration).rows[0];
  assert.equal(row.eligibilityStatus,'excluded');assert.ok(row.exclusionReasons.some(r=>r.code===code));assert.equal(row.targetValue,null);assert.deepEqual(row.features,{});
 }
});

function reaction(id, day, {
  supersedesReactionId = null,
  revisionNumber = 1,
  outcome = "success",
  yieldPercent = 80
} = {}) {
  return {
    id,
    title: `Reaction ${id}`,
    revisionNumber,
    supersedesReactionId,
    sourceEvidenceId: `E-${id}`,
    observedAt: at(day),
    availableToSystemAt: at(day),
    outcome,
    yieldPercent,
    temperatureC: 25,
    durationHours: 2
  };
}

function sourceFor(reactions, canonicalByReaction = {}) {
  const components = reactions.flatMap((item) => [
    {
      id: `C-${item.id}-R`, reactionId: item.id, position: 0, role: "reactant",
      name: "Reactant", smiles: "CCO", amountValue: 1, amountUnit: "mmol", equivalents: 1
    },
    {
      id: `C-${item.id}-P`, reactionId: item.id, position: 1, role: "product",
      name: "Product", smiles: "CC=O", amountValue: null, amountUnit: "", equivalents: null
    }
  ]);
  return {
    reactions,
    evidence: reactions.map((item) => ({
      id: item.sourceEvidenceId,
      title: `Evidence ${item.id}`,
      availableToSystemAt: item.availableToSystemAt
    })),
    components,
    reactionEncodings: reactions.map((item) => ({
      id: `RSE-${item.id}`,
      reactionId: item.id,
      status: "validated",
      canonicalReactionSmiles: canonicalByReaction[item.id] || `CCO>>CC=O.${item.id}`,
      toolkit: "RDKit",
      toolkitVersion: "2025.03.4",
      encodingProfile: "auto-r-rdkit-v1",
      createdAt: item.availableToSystemAt
    })),
    componentEncodings: components.map((component) => ({
      id: `CSE-${component.id}`,
      componentId: component.id,
      status: "validated",
      canonicalSmiles: component.smiles,
      descriptors: { molecularWeight: 46.07 },
      morganFingerprint: "01".repeat(1024),
      createdAt: reactions.find((item) => item.id === component.reactionId).availableToSystemAt
    }))
  };
}

test("builds deterministic temporal groups without target leakage", () => {
  const reactions = [reaction("R1", 1), reaction("R2", 2), reaction("R3", 3)];
  const preview = buildModelingDatasetPreview(
    sourceFor(reactions, { R1: "CCO>>CC=O", R2: "CCO>>CC=O", R3: "CCN>>CC=N" }),
    {
      target: "yield-percent",
      informationCutoff: at(4),
      splitStrategy: "temporal-grouped",
      testFraction: 0.2
    }
  );

  assert.equal(preview.schemaVersion, MODELING_DATASET_SCHEMA_VERSION);
  assert.equal(preview.featureProfile, MODELING_FEATURE_PROFILE);
  assert.deepEqual(preview.metrics, {
    totalCount: 3,
    includedCount: 3,
    excludedCount: 0,
    groupCount: 2,
    trainCount: 2,
    testCount: 1,
    splitReady: true
  });
  assert.equal(preview.rows[0].groupKey, preview.rows[1].groupKey);
  assert.equal(preview.rows[0].partition, "train");
  assert.equal(preview.rows[1].partition, "train");
  assert.equal(preview.rows[2].partition, "test");
  assert.equal(preview.rows[0].targetValue, 80);
  assert.equal("yieldPercent" in preview.rows[0].features, false);
  assert.equal("outcome" in preview.rows[0].features, false);
});

test("selects the Reaction revision that was current at the cutoff", () => {
  const first = reaction("R1", 1);
  const revision = reaction("R2", 5, {
    supersedesReactionId: "R1",
    revisionNumber: 2,
    yieldPercent: 85
  });
  const preview = buildModelingDatasetPreview(sourceFor([first, revision]), {
    target: "yield-percent",
    informationCutoff: at(3),
    splitStrategy: "temporal-grouped",
    testFraction: 0.2
  });

  assert.equal(preview.metrics.includedCount, 1);
  assert.equal(preview.rows.find((row) => row.sourceReactionId === "R1").eligibilityStatus, "included");
  const futureRevision = preview.rows.find((row) => row.sourceReactionId === "R2");
  assert.equal(futureRevision.eligibilityStatus, "excluded");
  assert.deepEqual(futureRevision.exclusionReasons.map((reason) => reason.code), [
    "REACTION_AFTER_CUTOFF",
    "SOURCE_EVIDENCE_AFTER_CUTOFF",
    "ENCODING_MISSING_AT_CUTOFF",
    "COMPONENT_ENCODING_MISSING"
  ]);
  assert.deepEqual(futureRevision.features, {});
  assert.equal(futureRevision.targetValue, null);
});

test("keeps invalid chemistry and missing targets as explicit exclusions", () => {
  const missingYield = reaction("R1", 1, { yieldPercent: null });
  const source = sourceFor([missingYield]);
  source.reactionEncodings[0] = {
    ...source.reactionEncodings[0],
    status: "invalid",
    canonicalReactionSmiles: ""
  };
  const preview = buildModelingDatasetPreview(source, {
    target: "yield-percent",
    informationCutoff: at(2),
    splitStrategy: "temporal-grouped",
    testFraction: 0.2
  });

  assert.equal(preview.status, "insufficient-split");
  assert.equal(preview.metrics.includedCount, 0);
  assert.deepEqual(preview.rows[0].exclusionReasons.map((reason) => reason.code), [
    "ENCODING_INVALID",
    "YIELD_TARGET_MISSING"
  ]);
});

test("keeps a single reaction group in training and reports that evaluation is not ready", () => {
  const source = sourceFor([reaction("R1", 1)]);

  const preview = buildModelingDatasetPreview(source, {
    target: "yield-percent",
    informationCutoff: at(2),
    testFraction: 0.2
  });

  assert.equal(preview.metrics.includedCount, 1);
  assert.equal(preview.metrics.trainCount, 1);
  assert.equal(preview.metrics.testCount, 0);
  assert.equal(preview.metrics.splitReady, false);
  assert.equal(preview.rows[0].partition, "train");
  assert.equal(preview.status, "insufficient-split");
});
