import assert from "node:assert/strict";
import test from "node:test";
import {
  createRunChemistryModelEvaluationCase,
  createRunChemistryModelPrediction,
  executeRunChemistryModelEvaluationCase
} from "../src/services/chemistry-model-service.mjs";

const profile = {
  profileId: "molecular-transformer-test",
  version: 2,
  profileHash: `sha256:${"a".repeat(64)}`,
  providerKind: "chemistry-model",
  protocol: "molecular-transformer-http-v1",
  capabilities: ["forward-reaction-prediction"],
  researchModes: ["reaction-optimization", "reaction-discovery"],
  evaluationStatus: "unverified",
  currentDeployment: true,
  deploymentStatus: "available",
  modelRef: "molecular-transformer-test"
};
const detail = {
  run: {
    id: "RUN-1",
    projectId: "PRJ-1",
    researchMode: "reaction-discovery",
    status: "planned",
    verifiedState: { planApproved: true }
  }
};
const dependencies = {
  getRun: async () => detail,
  getRegistry: async () => ({ profiles: [profile] })
};

test("Chemistry Model evaluation canonicalizes every input and predicted product", async () => {
  let storedCase;
  const createdCase = await createRunChemistryModelEvaluationCase("RUN-1", {
    profileId: profile.profileId,
    profileVersion: 2,
    split: "held-out",
    reactants: ["OCC"],
    reagents: ["[Pd]"],
    expectedProductSmiles: ["CC=O"],
    reason: "Held-out forward prediction.",
    idempotencyKey: "case-1",
    researcherConfirmed: true
  }, {
    ...dependencies,
    createCase: async (input) => {
      storedCase = { id: "CASE-1", ...input };
      return { case: storedCase, created: true };
    }
  });
  assert.deepEqual(createdCase.case.reactants, ["CCO"]);
  assert.deepEqual(createdCase.case.expectedProductSmiles, ["CC=O"]);

  let storedPrediction;
  const evaluated = await executeRunChemistryModelEvaluationCase("RUN-1", "CASE-1", {
    reason: "Execute held-out forward prediction.",
    idempotencyKey: "run-1",
    topK: 1,
    researcherConfirmed: true
  }, {
    ...dependencies,
    getCase: async () => storedCase,
    adapter: {
      predictProducts: async () => ({
        adapterVersion: "molecular-transformer-forward-adapter-v1",
        model: "molecular-transformer-test",
        outputHash: `sha256:${"b".repeat(64)}`,
        predictions: [{ rank: 1, productSmiles: "O=CC", score: 0.9 }]
      })
    },
    createPrediction: async (input) => {
      storedPrediction = { id: "PRED-1", ...input };
      return { prediction: storedPrediction, created: true };
    },
    createRun: async (input) => ({ run: { id: "EVAL-1", ...input }, created: true })
  });
  assert.equal(storedPrediction.predictions[0].structureStatus, "validated");
  assert.equal(storedPrediction.predictions[0].canonicalProductSmiles, "CC=O");
  assert.equal(evaluated.run.status, "passed");
});

test("Unverified Chemistry Model Profile cannot produce ordinary Run predictions", async () => {
  await assert.rejects(
    createRunChemistryModelPrediction("RUN-1", {
      profileId: profile.profileId,
      profileVersion: 2,
      reactants: ["CCO"],
      reason: "Not yet eligible.",
      idempotencyKey: "prediction-blocked",
      researcherConfirmed: true
    }, dependencies),
    /passing held-out evaluation/
  );
  await assert.rejects(
    createRunChemistryModelEvaluationCase("RUN-1", {
      profileId: profile.profileId,
      profileVersion: profile.version,
      split: "held-out",
      reactants: ["CCO"],
      expectedProductSmiles: ["CC=O"],
      reason: "Disabled Profile must not evaluate.",
      idempotencyKey: "disabled-case",
      researcherConfirmed: true
    }, {
      ...dependencies,
      getRegistry: async () => ({
        profiles: [{ ...profile, currentDeployment: false, deploymentStatus: "unavailable" }]
      })
    }),
    /current available deployment/
  );
});
