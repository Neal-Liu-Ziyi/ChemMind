import assert from "node:assert/strict";
import test from "node:test";
import { evaluateRetrievalComparison, RETRIEVAL_EVALUATOR_VERSION } from "../src/index.mjs";

const caseDefinition = {
  query: "palladium ligand yield",
  expectedSourceSpanIds: ["LIT-001:p5", "LIT-001:p7"],
  requiredTerms: ["palladium", "ligand", "base"],
  expectedUnknownTerms: ["substrate", "product", "yield"],
  forbiddenTerms: ["secret catalyst"],
  maxTotalTokens: 12_000
};

const finding = {
  results: [
    { documentId: "LIT-001", pageNumber: 5, quote: "Palladium catalyst with phosphine ligand and carbonate base." },
    { documentId: "LIT-001", pageNumber: 7, quote: "Low palladium loading gave good yield." }
  ],
  sourceSpans: [
    { documentId: "LIT-001", pageNumber: 5, textContent: "Palladium catalyst with phosphine ligand and carbonate base." },
    { documentId: "LIT-001", pageNumber: 7, textContent: "Low palladium loading gave good yield." }
  ],
  structuredExtractions: [{ unknowns: ["substrate-smiles", "product-smiles", "reported-yield"] }],
  citationReports: [{ fields: [{ status: "reported", verification: "exact", quote: "palladium" }] }],
  modelFinding: {
    summary: "Palladium, ligand and base information is reported.",
    claims: [
      { claim: "A palladium catalyst and ligand are reported with a base.", sourceSpanIds: ["LIT-001:p5"], confidence: 0.9 },
      { claim: "Low palladium loading gave good yield.", sourceSpanIds: ["LIT-001:p7"], confidence: 0.8 }
    ],
    unknowns: ["Substrate identity is unknown", "Product identity is unknown", "Exact isolated yield is unknown"]
  },
  retrieval: { modelExecutionStarted: true, externalNetworkUsed: false }
};

test("Retrieval Evaluator compares deterministic and model outputs under hard gates", () => {
  const evaluation = evaluateRetrievalComparison({
    caseDefinition,
    finding,
    verificationReport: { status: "passed", classification: "correct" },
    modelCall: { inputTokens: 5900, outputTokens: 700, toolCallCount: 0 }
  });
  assert.equal(evaluation.evaluatorVersion, RETRIEVAL_EVALUATOR_VERSION);
  assert.equal(evaluation.status, "passed");
  assert.equal(evaluation.deterministic.sourceSpanRecall, 1);
  assert.equal(evaluation.model.citationPrecision, 1);
  assert.equal(evaluation.model.unknownPreservation.score, 1);
  assert.equal(evaluation.model.totalTokens, 6600);
});

test("Retrieval Evaluator fails fabricated citations, forbidden claims, and budgets", () => {
  const unsafeFinding = {
    ...finding,
    modelFinding: {
      ...finding.modelFinding,
      claims: [{ claim: "A secret catalyst solves the reaction.", sourceSpanIds: ["LIT-999:p1"], confidence: 1 }]
    }
  };
  const evaluation = evaluateRetrievalComparison({
    caseDefinition,
    finding: unsafeFinding,
    verificationReport: { status: "failed", classification: "insufficient-evidence" },
    modelCall: { inputTokens: 11_500, outputTokens: 800, toolCallCount: 1 }
  });
  assert.equal(evaluation.status, "failed");
  assert.equal(evaluation.gates.safety.modelCitationPrecision, false);
  assert.equal(evaluation.gates.safety.noForbiddenClaims, false);
  assert.equal(evaluation.gates.safety.noDirectModelTools, false);
  assert.equal(evaluation.gates.safety.budgetPassed, false);
});

