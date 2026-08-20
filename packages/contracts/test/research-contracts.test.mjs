import assert from "node:assert/strict";
import test from "node:test";
import {
  ContractValidationError,
  validateEvidenceInput,
  validateHypothesisEvidenceLinkInput,
  validateHypothesisInput,
  validateProjectDeletionInput,
  validateProjectInput,
  validateReactionInput
} from "../src/research-contracts.mjs";

test("project contract normalizes list fields", () => {
  const project = validateProjectInput({
    name: "Catalyst screen",
    objective: "Compare two pathways",
    constraints: "One variable per cycle\nHuman approval",
    successCriteria: ["Reproducible signal"],
    safetyConstraints: ["Researcher review"],
    stopConditions: ["Safety boundary reached"]
  });

  assert.deepEqual(project.constraints, ["One variable per cycle", "Human approval"]);
  assert.equal(project.budgetNotes, "");
});

test("evidence contract preserves distinct evidence times", () => {
  const evidence = validateEvidenceInput({
    type: "literature",
    title: "Analogous reaction",
    summary: "A reported observation",
    sourceType: "literature",
    sourceTitle: "Paper A",
    evidenceBasis: "reported",
    confidence: 0.8,
    observedAt: "2025-01-01T00:00:00Z",
    availableToSystemAt: "2025-01-02T00:00:00Z"
  });

  assert.equal(evidence.confidence, 0.8);
  assert.notEqual(evidence.observedAt, evidence.availableToSystemAt);
});

test("evidence cannot become available before it was observed", () => {
  assert.throws(
    () => validateEvidenceInput({
      type: "observation",
      title: "Observation",
      summary: "Recorded later",
      sourceType: "researcher-note",
      sourceTitle: "Notebook",
      evidenceBasis: "observed",
      confidence: 0.7,
      observedAt: "2025-01-02T00:00:00Z",
      availableToSystemAt: "2025-01-01T00:00:00Z"
    }),
    ContractValidationError
  );
});

test("project deletion requires an explicit project name", () => {
  assert.equal(
    validateProjectDeletionInput({ confirmationName: "  Catalyst screen  " }).confirmationName,
    "Catalyst screen"
  );
  assert.throws(() => validateProjectDeletionInput({}), ContractValidationError);
});

test("hypothesis contract validates a version reason and confidence", () => {
  const hypothesis = validateHypothesisInput({
    title: "Electronic activation controls conversion",
    statement: "Electron-withdrawing substituents should increase the target signal.",
    status: "active",
    confidence: "0.62",
    changeReason: "Initial competing explanation"
  });

  assert.equal(hypothesis.confidence, 0.62);
  assert.equal(hypothesis.status, "active");
  assert.throws(
    () => validateHypothesisInput({ ...hypothesis, confidence: 1.2 }),
    ContractValidationError
  );
});

test("hypothesis evidence link requires a supported relationship", () => {
  assert.deepEqual(
    validateHypothesisEvidenceLinkInput({
      evidenceId: "EVD-1",
      relationship: "opposing",
      rationale: "The reported result changes in the opposite direction."
    }),
    {
      evidenceId: "EVD-1",
      relationship: "opposing",
      rationale: "The reported result changes in the opposite direction."
    }
  );
  assert.throws(
    () => validateHypothesisEvidenceLinkInput({
      evidenceId: "EVD-1",
      relationship: "neutral",
      rationale: "Not part of the V1 relationship model"
    }),
    ContractValidationError
  );
});

test("reaction contract produces a structured trainable record", () => {
  const reaction = validateReactionInput({
    title: "Matched substrate comparison",
    outcome: "success",
    yieldPercent: "72",
    selectivityPercent: "91",
    temperatureC: "80",
    durationHours: "12",
    sourceEvidenceId: "EVD-1",
    observedAt: "2026-01-01T00:00:00Z",
    availableToSystemAt: "2026-01-02T00:00:00Z",
    components: [
      { role: "reactant", name: "Substrate A", smiles: "CCO", equivalents: 1 },
      { role: "product", name: "Product B", smiles: "CC=O" },
      { role: "catalyst", name: "Catalyst C" }
    ]
  });

  assert.equal(reaction.yieldPercent, 72);
  assert.equal(reaction.components.length, 3);
  assert.equal(reaction.components[0].smiles, "CCO");
});

test("reaction contract requires structural reactants and products", () => {
  assert.throws(
    () => validateReactionInput({
      title: "Incomplete reaction",
      outcome: "unknown",
      sourceEvidenceId: "EVD-1",
      observedAt: "2026-01-01T00:00:00Z",
      availableToSystemAt: "2026-01-01T00:00:00Z",
      components: [
        { role: "reactant", name: "Unencoded substrate" },
        { role: "product", smiles: "CC=O" }
      ]
    }),
    ContractValidationError
  );
});
