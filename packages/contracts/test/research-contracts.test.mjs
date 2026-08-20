import assert from "node:assert/strict";
import test from "node:test";
import {
  ContractValidationError,
  validateEvidenceInput,
  validateProjectDeletionInput,
  validateProjectInput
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
