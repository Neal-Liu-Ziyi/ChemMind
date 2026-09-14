import assert from "node:assert/strict";
import test from "node:test";
import {
  ContractValidationError,
  validateEvidenceDeletionInput,
  validateEvidenceInput,
  validateExperimentFeedbackInput,
  validateHypothesisEvidenceLinkInput,
  validateHypothesisInput,
  validateLiteratureDeletionInput,
  validateLiteratureEvidenceInput,
  validateLiteratureMetadata,
  validateModelingDatasetPreviewInput,
  validateModelingDatasetSnapshotInput,
  validateBaselineModelRunInput,
  validateLandscapeClaimInput,
  validateLandscapeClaimRevisionInput,
  validateOpportunityInput,
  validateOpportunityPromotionInput,
  validateOpportunityRevisionInput,
  validateOpportunityStatusInput,
  validateKnowledgeReturnInput,
  validateProjectDeletionInput,
  validateProjectInput,
  validateProjectRelationEndInput,
  validateProjectRelationInput,
  validateProgramDeletionInput,
  validateProgramInput,
  validateResearchBriefInput,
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

test("research brief contract normalizes a versioned researcher-gated mission", () => {
  const brief = validateResearchBriefInput({
    title: "  Ligand screen for higher yield  ",
    researchMode: "reaction-optimization",
    objective: "Increase isolated yield while preserving selectivity.",
    scope: "Aryl bromide substrates\nNickel catalysis",
    exclusions: ["No scale-up"],
    successCriteria: ["At least one condition reaches 80% yield"],
    resourceLimits: {
      maxLiteratureSources: 30,
      maxAgentSteps: 60,
      maxToolCalls: 120,
      maxRuntimeMinutes: 90
    },
    budgetNotes: "Use the local literature library first.",
    safetyBoundaries: ["No autonomous laboratory execution"],
    approvedSources: ["project-library", "program-library"],
    requestedOutputs: ["literature-review", "experiment-proposals"],
    informationCutoff: "2026-08-25T00:00:00.000Z",
    approvalPolicy: "researcher-gated",
    status: "ready-for-review",
    changeReason: "Initial V2 research mission.",
    researcherConfirmed: false
  });

  assert.equal(brief.title, "Ligand screen for higher yield");
  assert.deepEqual(brief.scope, ["Aryl bromide substrates", "Nickel catalysis"]);
  assert.equal(brief.resourceLimits.maxAgentSteps, 60);
  assert.equal(brief.status, "ready-for-review");
});

test("research brief approval and bounded enumerations are enforced", () => {
  const input = {
    title: "Mechanism study",
    researchMode: "mechanism",
    objective: "Discriminate between two catalytic pathways.",
    scope: ["Matched perturbation experiments"],
    exclusions: [],
    successCriteria: ["At least one hypothesis is discriminated"],
    resourceLimits: {
      maxLiteratureSources: 20,
      maxAgentSteps: 40,
      maxToolCalls: 80,
      maxRuntimeMinutes: 60
    },
    safetyBoundaries: ["Researcher approves every experiment"],
    approvedSources: ["project-library"],
    requestedOutputs: ["hypothesis-drafts", "experiment-proposals"],
    informationCutoff: "2026-08-25T00:00:00.000Z",
    status: "approved",
    changeReason: "Ready to execute."
  };

  assert.throws(() => validateResearchBriefInput(input), ContractValidationError);
  assert.equal(
    validateResearchBriefInput({ ...input, researcherConfirmed: true }).status,
    "approved"
  );
  assert.throws(
    () => validateResearchBriefInput({
      ...input,
      approvedSources: ["unrestricted-internet"],
      researcherConfirmed: true
    }),
    ContractValidationError
  );
});

test("research program contract keeps chemistry direction explicit", () => {
  assert.deepEqual(
    validateProgramInput({
      name: "  Selective C-N Coupling  ",
      description: "  Explore selective reaction conditions.  "
    }),
    {
      name: "Selective C-N Coupling",
      description: "Explore selective reaction conditions."
    }
  );
  assert.throws(() => validateProgramInput({}), ContractValidationError);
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

test("PDF evidence keeps unassessed confidence distinct from a recorded zero", () => {
  const input = {pageNumber: 2, quote: 'Concentrations were determined using external calibration.', title: 'Calibration method', summary: 'Reported analytical method', evidenceBasis: 'reported', observedAt: '2026-09-12T00:00:00Z', availableToSystemAt: '2026-09-12T00:00:00Z'};
  assert.equal(validateLiteratureEvidenceInput(input).confidence, null);
  assert.equal(validateLiteratureEvidenceInput({...input, confidence: null}).confidence, null);
  assert.equal(validateLiteratureEvidenceInput({...input, confidence: 0}).confidence, 0);
  assert.equal(validateLiteratureEvidenceInput({...input, confidence: 0.8}).confidence, 0.8);
  for (const confidence of [-0.1, 1.1, 'invalid']) assert.throws(() => validateLiteratureEvidenceInput({...input, confidence}), ContractValidationError);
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

test("evidence deletion requires explicit confirmation", () => {
  assert.deepEqual(validateEvidenceDeletionInput({ confirmed: true }), { confirmed: true });
  assert.throws(() => validateEvidenceDeletionInput({ confirmed: false }), ContractValidationError);
});

test("project deletion requires an explicit project name", () => {
  assert.equal(
    validateProjectDeletionInput({ confirmationName: "  Catalyst screen  " }).confirmationName,
    "Catalyst screen"
  );
  assert.throws(() => validateProjectDeletionInput({}), ContractValidationError);
});

test("research program deletion requires an explicit program name", () => {
  assert.equal(
    validateProgramDeletionInput({ confirmationName: "  Selective C-N Coupling  " }).confirmationName,
    "Selective C-N Coupling"
  );
  assert.throws(() => validateProgramDeletionInput({}), ContractValidationError);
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

test("experiment feedback separates reaction outcome from hypothesis impact", () => {
  const feedback = validateExperimentFeedbackInput({
    submissionKey: "result-submit-1",
    hypothesisOutcome: "supported",
    summary: "The predicted failure boundary was observed under the approved comparison.",
    evidenceConfidence: 0.86,
    researcherConfirmed: true,
    reaction: {
      title: "Approved boundary comparison",
      outcome: "failure",
      yieldPercent: 0,
      observedAt: "2026-08-22T01:00:00Z",
      availableToSystemAt: "2026-08-22T02:00:00Z",
      components: [
        { role: "reactant", name: "Substrate", smiles: "CCO" },
        { role: "product", name: "Target", smiles: "CC=O" }
      ]
    }
  });

  assert.equal(feedback.hypothesisOutcome, "supported");
  assert.equal(feedback.reaction.outcome, "failure");
  assert.equal(feedback.reaction.notes, feedback.summary);
  assert.equal(feedback.reaction.sourceEvidenceId, null);
  assert.throws(
    () => validateExperimentFeedbackInput({
      ...feedback,
      researcherConfirmed: false,
      reaction: feedback.reaction
    }),
    ContractValidationError
  );
});

test("literature metadata preserves document identity fields", () => {
  assert.deepEqual(
    validateLiteratureMetadata({
      title: "A traceable reaction study",
      doi: "10.1000/example",
      originalFilename: "reaction-study.pdf"
    }),
    {
      title: "A traceable reaction study",
      doi: "10.1000/example",
      originalFilename: "reaction-study.pdf"
    }
  );
});

test("literature evidence requires a page and source-derived basis", () => {
  const input = {
    pageNumber: 7,
    quote: "The desired product was obtained in high yield.",
    contextText: "Table 3 reports the selected reaction entry.",
    locatorLabel: "PDF p.7 | Table 3 | Entry 5",
    title: "High-yield literature example",
    summary: "The source reports a high-yield result under the selected conditions.",
    evidenceBasis: "reported",
    confidence: 0.85,
    observedAt: "2026-01-01T00:00:00Z",
    availableToSystemAt: "2026-01-02T00:00:00Z"
  };
  assert.equal(validateLiteratureEvidenceInput(input).pageNumber, 7);
  assert.throws(
    () => validateLiteratureEvidenceInput({ ...input, evidenceBasis: "observed" }),
    ContractValidationError
  );
});

test("literature deletion requires an explicit title", () => {
  assert.equal(
    validateLiteratureDeletionInput({ confirmationTitle: "  Source paper  " }).confirmationTitle,
    "Source paper"
  );
  assert.throws(() => validateLiteratureDeletionInput({}), ContractValidationError);
});

test("landscape claims require traceable supporting or opposing Evidence", () => {
  const claim = validateLandscapeClaimInput({
    claimType: "gap",
    title: "Unresolved ligand transferability",
    statement: "The available studies do not establish whether the ligand effect transfers.",
    evidenceLinks: [{
      evidenceId: "EVD-1",
      relationship: "supporting",
      rationale: "The source evaluates only one substrate family."
    }]
  });
  assert.equal(claim.claimType, "gap");
  assert.equal(claim.evidenceLinks.length, 1);
  assert.throws(
    () => validateLandscapeClaimInput({
      claimType: "gap",
      title: "Ungrounded gap",
      statement: "No source relationship was selected.",
      evidenceLinks: []
    }),
    ContractValidationError
  );
  const revision = validateLandscapeClaimRevisionInput({
    claimType: "gap",
    title: "Corrected transferability gap",
    statement: "The Evidence remains bounded to one substrate family.",
    changeReason: "Clarified the scope without changing the Evidence relationship."
  });
  assert.equal(revision.changeReason, "Clarified the scope without changing the Evidence relationship.");
  assert.throws(
    () => validateLandscapeClaimRevisionInput({
      claimType: "gap",
      title: "Missing reason",
      statement: "The content changed."
    }),
    ContractValidationError
  );
});

test("opportunity contracts preserve review status and promotion confirmation", () => {
  const opportunity = validateOpportunityInput({
    sourceClaimId: "LCL-1",
    title: "Test ligand transferability",
    researchQuestion: "Does the reported trend transfer to a second substrate class?",
    rationale: "A matched comparison would close the Landscape gap."
  });
  assert.equal(opportunity.sourceClaimId, "LCL-1");
  const revision = validateOpportunityRevisionInput({
    title: "Test transferability across two substrate classes",
    researchQuestion: "Does the reported trend persist across two controlled classes?",
    rationale: "The corrected design creates a matched comparison.",
    changeReason: "Expanded the comparison boundary before review."
  });
  assert.equal(revision.changeReason, "Expanded the comparison boundary before review.");
  assert.equal(validateOpportunityStatusInput({ status: "prioritized" }).status, "prioritized");
  assert.throws(
    () => validateOpportunityStatusInput({ status: "promote-now" }),
    ContractValidationError
  );
  const promotion = validateOpportunityPromotionInput({
    confirmationTitle: "Test ligand transferability",
    name: "Ligand transferability study",
    objective: opportunity.researchQuestion,
    constraints: ["One substrate class"],
    successCriteria: ["Matched comparison recorded"],
    safetyConstraints: ["Researcher review"],
    stopConditions: ["Evidence resolves the gap"]
  });
  assert.equal(promotion.confirmationTitle, opportunity.title);
});

test("project relation contract keeps inheritance selective and unique", () => {
  const relation = validateProjectRelationInput({
    relatedProjectId: "PRJ-SOURCE",
    relationshipType: "follow-up",
    inheritedRecords: [
      { recordType: "evidence", recordId: "EVD-1" },
      { recordType: "hypothesis", recordId: "HYP-1", sourceVersion: 2 }
    ],
    inheritanceRationale: "Carry forward only the records needed for the next study."
  });
  assert.equal(relation.inheritedRecords.length, 2);
  assert.equal(relation.inheritedRecords[1].sourceVersion, 2);
  assert.throws(
    () => validateProjectRelationInput({
      relatedProjectId: "PRJ-SOURCE",
      relationshipType: "follow-up",
      inheritedRecords: [{ recordType: "hypothesis", recordId: "HYP-1" }],
      inheritanceRationale: "A fixed source version is required."
    }),
    ContractValidationError
  );
  assert.throws(
    () => validateProjectRelationInput({
      relatedProjectId: "PRJ-SOURCE",
      relationshipType: "follow-up",
      inheritedRecords: [
        { recordType: "evidence", recordId: "EVD-1" },
        { recordType: "evidence", recordId: "EVD-1" }
      ],
      inheritanceRationale: "Duplicate selection."
    }),
    ContractValidationError
  );
  assert.equal(
    validateProjectRelationEndInput({ reason: "The planned comparison is complete." }).reason,
    "The planned comparison is complete."
  );
});

test("knowledge return requires researcher confirmation and a compatible target action", () => {
  const result = validateKnowledgeReturnInput({
    evidenceId: "EVD-RESULT",
    targetType: "landscape-claim",
    targetId: "LCL-GAP",
    action: "retire-claim",
    title: "Matched experiment resolves the gap",
    summary: "The approved result supplies the missing comparison.",
    researcherConfirmed: true
  });
  assert.equal(result.action, "retire-claim");
  assert.throws(
    () => validateKnowledgeReturnInput({
      ...result,
      targetType: "program",
      action: "close-opportunity",
      researcherConfirmed: true
    }),
    ContractValidationError
  );
  assert.throws(
    () => validateKnowledgeReturnInput({ ...result, researcherConfirmed: false }),
    ContractValidationError
  );
});

test("modeling dataset contract requires an explicit target, cutoff, and confirmation", () => {
  const input = {
    name: "Yield snapshot 01",
    previewHash:'a'.repeat(64),
    target: "yield-percent",
    informationCutoff: "2026-01-01T00:00:00.000Z",
    splitStrategy: "temporal-grouped",
    testFraction: 0.2,
    confirmed: true
  };
  assert.deepEqual(validateModelingDatasetSnapshotInput(input), input);
  assert.throws(()=>validateModelingDatasetSnapshotInput({...input,previewHash:undefined}),ContractValidationError);
  assert.equal(
    validateModelingDatasetPreviewInput({
      target: "outcome",
      informationCutoff: "2026-01-01T00:00:00.000Z"
    }).testFraction,
    0.2
  );
  assert.throws(
    () => validateModelingDatasetSnapshotInput({ ...input, confirmed: false }),
    ContractValidationError
  );
  assert.throws(
    () => validateModelingDatasetPreviewInput({ ...input, target: "selectivity" }),
    ContractValidationError
  );
  assert.throws(
    () => validateModelingDatasetPreviewInput({
      ...input,
      informationCutoff: "2999-01-01T00:00:00.000Z"
    }),
    ContractValidationError
  );
});

test("baseline model runs pin a snapshot, algorithm, seed, and regularization", () => {
  const input = {
    name: "Yield baseline 01",
    snapshotId: "MDS-001",
    algorithm: "ridge-regression",
    regularization: 1,
    randomSeed: 42,
    confirmed: true
  };
  assert.deepEqual(validateBaselineModelRunInput(input), input);
  assert.throws(
    () => validateBaselineModelRunInput({ ...input, algorithm: "random-forest" }),
    ContractValidationError
  );
  assert.throws(
    () => validateBaselineModelRunInput({ ...input, randomSeed: 1.5 }),
    ContractValidationError
  );
  assert.throws(
    () => validateBaselineModelRunInput({ ...input, confirmed: false }),
    ContractValidationError
  );
});
