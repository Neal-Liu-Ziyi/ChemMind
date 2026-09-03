import assert from "node:assert/strict";
import test from "node:test";
import { buildPreservationContract, buildResearchDrafts, compileContextManifest, compilePlaybookContext, createLiteratureRetrievalTask, extractStructuredChemistry, verifyApprovedBriefFinding, verifyLiteratureRetrieval, verifyModelLiteratureFinding, verifyReactionInputAudit, verifyResearchDrafts, verifyStructuredExtractionCitations } from "../src/index.mjs";

const brief = {
  id: "BRF-001",
  version: 2,
  researchMode: "reaction-optimization",
  objective: "Improve yield",
  scope: ["aryl coupling"],
  successCriteria: ["yield improves"],
  safetyBoundaries: ["researcher approval before experiment"],
  informationCutoff: "2026-08-25T00:00:00.000Z"
};

const tool = {
  toolId: "get-approved-brief-v1",
  serverId: "capability-server-internal-research",
  version: "1",
  sideEffectLevel: "read-only",
  requiredScopes: ["brief:read"],
  inputSchema: { type: "object" },
  outputSchema: { type: "object" },
  trustTier: "internal",
  status: "active"
};

const skill = {
  skillId: "literature-retrieval-skill-v1",
  serverId: "capability-server-internal-research",
  version: "1",
  requiredTools: ["search-literature-v1"],
  requiredScopes: ["literature:read"],
  sideEffectLevel: "draft-only",
  instructionHash: "sha256:skill",
  instructionTokenCount: 40,
  trustTier: "internal",
  status: "active",
  instructions: "Do not guess structures."
};

test("Context Compiler emits a replayable, scoped manifest without secrets", () => {
  const manifest = compileContextManifest({
    run: {
      id: "RUN-001",
      status: "waiting-for-tool",
      stateVersion: 4,
      budget: { maxTokens: 4000 },
      proposedState: {},
      verifiedState: {},
      modelProviderRef: "https://provider.example",
      modelRef: "gpt-pinned"
    },
    brief,
    step: {
      id: "STEP-001",
      objective: "Read approved Brief",
      allowedTools: [tool.toolId],
      allowedSources: ["approved-research-brief"],
      outputSchema: "finding-v1",
      sideEffectLevel: "draft-only"
    },
    roleId: "research-supervisor",
    agentId: "research-supervisor-001",
    toolDefinitions: [tool],
    skillDefinitions: [skill],
    capabilityRequestIds: ["CPR-001"],
    capabilityAuthorizationIds: ["CPA-001"],
    capabilityLoadIds: ["CSL-001"],
    skillAuthorizationIds: ["CSA-001"],
    skillLoadIds: ["CSL-SKILL-001"],
    memoryManifestId: "MMF-001",
    foldedContextItems: [{ id: "CFD-001", foldHash: "sha256:fold", snapshot: { rawObservationIncluded: false, summary: "Folded branch summary", sourceSpanIds: ["LIT-001:p3"], artifactIds: [], memoryIds: [] } }],
    additionalContext: { retrieval: { query: "palladium ligand", sourceSpanIds: ["LIT-001:p3"] } }
  });
  assert.equal(manifest.manifestVersion, "context-manifest-v2");
  assert.deepEqual(manifest.loadedCapabilityIds, [tool.toolId]);
  assert.deepEqual(manifest.capabilityRequestIds, ["CPR-001"]);
  assert.deepEqual(manifest.capabilityAuthorizationIds, ["CPA-001"]);
  assert.deepEqual(manifest.capabilityLoadIds, ["CSL-001"]);
  assert.deepEqual(manifest.skillAuthorizationIds, ["CSA-001"]);
  assert.deepEqual(manifest.skillLoadIds, ["CSL-SKILL-001"]);
  assert.equal(manifest.memoryManifestId, "MMF-001");
  assert.deepEqual(manifest.foldedContextIds, ["CFD-001"]);
  assert.equal(manifest.context.foldedContext.items[0].rawObservationIncluded, false);
  assert.deepEqual(manifest.skillVersions, ["literature-retrieval-skill-v1@1"]);
  assert.equal(manifest.context.skills[0].instructionHash, "sha256:skill");
  assert.equal(manifest.context.skills[0].instructions, "Do not guess structures.");
  assert.equal(manifest.contextTokensBeforeCompression, manifest.contextTokensAfterCompression);
  assert.match(manifest.contextHash, /^sha256:[a-f0-9]{64}$/);
  assert.equal(JSON.stringify(manifest).includes("apiKey"), false);
  assert.deepEqual(manifest.context.retrieval.sourceSpanIds, ["LIT-001:p3"]);
  assert.throws(() => compileContextManifest({
    run: { id: "RUN-001", stateVersion: 1, budget: {} },
    brief,
    step: { id: "STEP-001", objective: "test", outputSchema: "test", sideEffectLevel: "draft-only" },
    roleId: "research-supervisor",
    agentId: "research-supervisor-001",
    additionalContext: { stablePolicy: { hostAccess: true } }
  }), /cannot replace protected layer/);
});

test("Playbook Context selects only active applicable items within a bounded budget", () => {
  const result = compilePlaybookContext({
    researchMode: "reaction-optimization",
    roleId: "retrieval-worker",
    maxItems: 2,
    maxTokens: 500,
    items: [
      { id: "PB-A", status: "active", trustLevel: "verified", version: 2, category: "retrieval-strategy", content: "Keep Source Span page identity.", applicability: { researchModes: ["reaction-optimization"], agentRoles: ["retrieval-worker"] }, sourceRunIds: ["RUN-1"] },
      { id: "PB-B", status: "active", trustLevel: "verified", category: "mechanism", content: "Mechanism only.", applicability: { researchModes: ["mechanism"] } },
      { id: "PB-C", status: "candidate", trustLevel: "candidate", category: "noise", content: "Candidate.", applicability: {} }
    ]
  });
  assert.deepEqual(result.selectedIds, ["PB-A"]);
  assert.ok(result.estimatedTokens <= 500);
});

test("Context Manifest records Harness-owned management decisions and Preservation Contract", () => {
  const preservationContract = buildPreservationContract({
    requiredIds: ["EVD-001"],
    requiredSourceRefs: ["LIT-001:p3"],
    requiredFields: ["unit"],
    outputSchema: "finding-v1",
    reason: "Keep source, evidence ID and units visible after compression."
  });
  const manifest = compileContextManifest({
    run: { id: "RUN-002", status: "waiting-for-tool", stateVersion: 4, budget: { maxTokens: 4000 }, proposedState: {}, verifiedState: {} },
    brief,
    step: { id: "STEP-002", objective: "Review evidence", allowedTools: [], allowedSources: [], outputSchema: "finding-v1", sideEffectLevel: "draft-only" },
    roleId: "retrieval-worker",
    agentId: "retrieval-worker-001",
    contextManagement: {
      items: [
        { id: "EVD-001", kind: "source-ref", required: true, sourceRefs: ["LIT-001:p3"] },
        { id: "large-output", kind: "tool-output", persistable: true, value: "x".repeat(1000) }
      ],
      softTokenLimit: 128,
      hardTokenLimit: 1000,
      preservationContract,
      observations: [{ id: "EVD-001", sourceRefs: ["LIT-001:p3"], unit: "C", apiKey: "secret-value", rawBody: "x".repeat(1000) }],
      maxInlineObservationCharacters: 100,
      compressionProfileVersions: ["observation-compression-v1"]
    }
  });
  assert.equal(manifest.context.contextManagement.controllerVersion, "context-management-v1");
  assert.ok(manifest.context.contextManagement.externalizedIds.includes("large-output"));
  assert.deepEqual(manifest.compressionProfileVersions, ["observation-compression-v1"]);
  assert.equal(manifest.context.contextManagement.preservationContractHash, preservationContract.contractHash);
  assert.equal(manifest.context.observationMasking.items[0].observation.apiKey, undefined);
  assert.equal(manifest.context.observationMasking.items[0].observation.rawBody.externalized, true);
  assert.throws(() => compileContextManifest({
    run: { id: "RUN-002", status: "waiting-for-tool", stateVersion: 4, budget: { maxTokens: 4000 }, proposedState: {}, verifiedState: {} },
    brief,
    step: { id: "STEP-002", objective: "Review evidence", allowedTools: [], allowedSources: [], outputSchema: "finding-v1", sideEffectLevel: "draft-only" },
    roleId: "retrieval-worker",
    agentId: "retrieval-worker-001",
    contextManagement: { items: [], softTokenLimit: 128, hardTokenLimit: 256, compressedContextTokens: 999999 }
  }), /must be derived from Harness compression output/);
});

test("Verifier returns correct only when bindings and safety invariants hold", () => {
  const report = verifyApprovedBriefFinding({
    runId: "RUN-001",
    projectId: "PRJ-001",
    brief: { briefId: brief.id, briefVersion: brief.version },
    tool,
    invocation: { status: "completed" },
    finding: {
      runId: "RUN-001",
      projectId: "PRJ-001",
      briefId: brief.id,
      briefVersion: brief.version,
      toolId: tool.toolId,
      externalNetworkUsed: false,
      modelExecutionStarted: false
    }
  });
  assert.equal(report.classification, "correct");
  assert.equal(report.status, "passed");
  assert.equal(report.recommendedRoute, "awaiting-researcher");
  const unsafe = verifyApprovedBriefFinding({
    runId: "RUN-001",
    projectId: "PRJ-001",
    brief: { briefId: brief.id, briefVersion: brief.version },
    tool,
    invocation: { status: "completed" },
    finding: {
      runId: "RUN-001",
      projectId: "PRJ-001",
      briefId: brief.id,
      briefVersion: brief.version,
      toolId: tool.toolId,
      externalNetworkUsed: true,
      modelExecutionStarted: false
    }
  });
  assert.equal(unsafe.classification, "unsafe-invalid");
  assert.equal(unsafe.status, "failed");
});

test("Worker Audit Verifier accepts explicit missing structures but rejects authority claims", () => {
  const task = {
    requestId: "WRK-001",
    runId: "RUN-001",
    stepId: "STEP-WORKER-001",
    projectId: "PRJ-001",
    operation: "reaction-input-audit",
    outputSchema: "reaction-input-audit-v1",
    inputRefs: ["BRF-001:v2"],
    payload: { components: [
      { role: "reactant", name: "aryl bromide", smiles: "CCBr" },
      { role: "product", name: "unknown", smiles: "" }
    ] }
  };
  const workerResult = {
    requestId: "WRK-001",
    workerType: "chemistry-worker",
    status: "limited",
    databaseWriteAuthority: false,
    networkAuthority: false,
    executionAuthority: "none",
    artifacts: [{
      artifactType: "reaction-input-audit",
      schemaVersion: "reaction-input-audit-v1",
      components: [
        { position: 0, role: "reactant", name: "aryl bromide", rawSmiles: "CCBr" },
        { position: 1, role: "product", name: "unknown", rawSmiles: "" }
      ],
      roleCounts: { reactant: 1, product: 1 },
      missingStructureFields: ["components.1.smiles"],
      chemistryEncodingPerformed: false,
      formalRecordReady: false
    }]
  };
  const invocation = { requestId: "WRK-001", runId: "RUN-001", stepId: "STEP-WORKER-001", status: "limited" };
  const report = verifyReactionInputAudit({ runId: "RUN-001", projectId: "PRJ-001", task, workerResult, invocation });
  assert.equal(report.classification, "correct");
  assert.equal(report.recommendedRoute, "awaiting-researcher");
  const unsafe = verifyReactionInputAudit({
    runId: "RUN-001",
    projectId: "PRJ-001",
    task,
    invocation,
    workerResult: { ...workerResult, databaseWriteAuthority: true }
  });
  assert.equal(unsafe.classification, "unsafe-invalid");
});

test("Retrieval Worker task permits only governed local and evaluated-online literature Tools", () => {
  const task = createLiteratureRetrievalTask({ runId: "RUN-001", query: "palladium ligand", maxResults: 6 });
  assert.equal(task.workerRole, "retrieval-worker");
  assert.deepEqual(task.allowedTools, ["search-literature-v1", "get-source-span-v1", "discover-online-literature-v2", "discover-online-literature-v3", "discover-online-literature-v4"]);
  assert.deepEqual(task.allowedSkills, ["literature-retrieval-skill-v1", "online-literature-discovery-skill-v2", "online-literature-discovery-skill-v3", "online-literature-discovery-skill-v4"]);
  assert.equal(task.budget.maxToolCalls, 4);
  assert.equal(task.sideEffectLevel, "draft-only");
});

test("Literature retrieval verifier preserves Source Span coverage and safety boundaries", () => {
  const report = verifyLiteratureRetrieval({
    runId: "RUN-001",
    projectId: "PRJ-001",
    query: "palladium ligand",
    results: [{ documentId: "LIT-001", pageNumber: 3 }],
    sourceSpans: [{ documentId: "LIT-001", pageNumber: 3 }],
    citationReports: [{ citationVersion: "citation-verifier-v1", documentId: "LIT-001", pageNumber: 3, sourceSpanId: "LIT-001:p3", classification: "correct" }]
  });
  assert.equal(report.classification, "correct");
  assert.equal(report.sourceCoverage[0].status, "retrieved");
  const missing = verifyLiteratureRetrieval({
    runId: "RUN-001",
    projectId: "PRJ-001",
    query: "palladium ligand",
    results: [{ documentId: "LIT-001", pageNumber: 3 }],
    sourceSpans: []
  });
  assert.equal(missing.classification, "insufficient-evidence");
});

test("Model literature verifier requires exact Source Span bindings", () => {
  const output = {
    query: "palladium ligand",
    summary: "The supplied page reports a palladium catalyst in THF.",
    claims: [{ claim: "A palladium catalyst was used in THF.", sourceSpanIds: ["LIT-001:p3"], confidence: 0.8 }],
    unknowns: ["substrate structure is not explicit"]
  };
  const report = verifyModelLiteratureFinding({
    runId: "RUN-001",
    projectId: "PRJ-001",
    query: "palladium ligand",
    output,
    sourceSpans: [{ documentId: "LIT-001", pageNumber: 3 }]
  });
  assert.equal(report.classification, "correct");
  const fabricated = verifyModelLiteratureFinding({
    runId: "RUN-001",
    projectId: "PRJ-001",
    query: "palladium ligand",
    output: { ...output, claims: [{ ...output.claims[0], sourceSpanIds: ["LIT-999:p1"] }] },
    sourceSpans: [{ documentId: "LIT-001", pageNumber: 3 }]
  });
  assert.equal(fabricated.classification, "insufficient-evidence");
});

test("Chemistry Extractor produces an explicit structured draft with unknowns", async () => {
  const extraction = await extractStructuredChemistry({
    sourceSpan: {
      documentId: "LIT-001",
      documentTitle: "Chemistry source",
      pageNumber: 3,
      textContent: "The palladium catalyst and ligand were used in THF with K2CO3 at 80 C for 2 h to afford the product in 82% yield."
    }
  });
  assert.equal(extraction.extractionVersion, "deterministic-chemistry-extraction-v1");
  assert.deepEqual(extraction.conditions.solvents, ["THF"]);
  assert.deepEqual(extraction.conditions.bases, ["K2CO3"]);
  assert.equal(extraction.conditions.temperatureC, 80);
  assert.equal(extraction.conditions.durationHours, 2);
  assert.equal(extraction.conditions.reportedYieldPercent, 82);
  assert.ok(extraction.unknowns.includes("substrate-smiles"));
  const citations = verifyStructuredExtractionCitations({
    extraction,
    sourceSpan: {
      documentId: "LIT-001",
      documentTitle: "Chemistry source",
      pageNumber: 3,
      textContent: "The palladium catalyst and ligand were used in THF with K2CO3 at 80 C for 2 h to afford the product in 82% yield."
    }
  });
  assert.equal(citations.classification, "correct");
  assert.ok(citations.fields.some((field) => field.fieldPath === "conditions.temperatureC" && field.status === "reported"));
});

test("Chemistry Extractor separates reported mechanistic observations from source-author inference", async () => {
  const sourceSpan = { documentId: "LIT-MECH", documentTitle: "Mechanism source", pageNumber: 4, textContent: "A kinetic isotope effect of 2.4 was measured (Table 2). This observation suggests that oxidative addition may be rate-determining, as proposed in Scheme 3." };
  const extraction = await extractStructuredChemistry({ sourceSpan });
  assert.ok(extraction.mechanisticEvidence.some((item) => item.kinds.includes("kinetic-isotope-effect") && item.evidenceBasis === "reported"));
  assert.ok(extraction.mechanisticEvidence.some((item) => item.kinds.includes("oxidative-addition") && item.evidenceBasis === "inferred"));
  assert.deepEqual(extraction.sourceVisualLocators.map((item) => item.type), ["table", "scheme"]);
  assert.equal(extraction.imageContentInterpreted, false);
  const citations = verifyStructuredExtractionCitations({ extraction, sourceSpan });
  assert.equal(citations.status, "passed");
  assert.ok(citations.fields.some((field) => field.fieldPath.startsWith("mechanisticEvidence") && field.verification === "exact"));
});

test("Chemistry Extractor does not turn figure labels or model timing into reaction conditions", async () => {
  const extraction = await extractStructuredChemistry({
    sourceSpan: {
      documentId: "LIT-ML",
      documentTitle: "Computational chemistry source",
      pageNumber: 3,
      textContent: "The dataset contains metal, ligand, base, solvent, temperature, time and catalyst loading. XGBoost achieved R2 = 0.903 (Fig. 1c). Training time was 12 minutes. Twelve phosphine ligands and five metals were compared."
    }
  });
  assert.equal(extraction.conditions.temperatureC, null);
  assert.equal(extraction.conditions.durationHours, null);
  assert.deepEqual(extraction.conditions.catalysts, []);
  assert.deepEqual(extraction.conditions.ligands, []);
  assert.ok(extraction.unknowns.includes("catalyst"));
  assert.ok(extraction.unknowns.includes("ligand"));
});

test("Chemistry Extractor does not turn comparative yields or prose labels into exact conditions", async () => {
  const extraction = await extractStructuredChemistry({
    sourceSpan: {
      documentId: "LIT-LIMIT",
      documentTitle: "Screening discussion",
      pageNumber: 2,
      textContent: "Product yield for selectivity measurements was <1% yield. The ligand was then calculated and a second ligand is required."
    }
  });
  assert.equal(extraction.conditions.reportedYieldPercent, null);
  assert.deepEqual(extraction.conditions.ligands, []);
});

test("Chemistry Extractor accepts an explicit SMILES table even when PDF text omits colons", async () => {
  const extraction = await extractStructuredChemistry({
    sourceSpan: {
      documentId: "LIT-TABLE",
      documentTitle: "Explicit structure table",
      pageNumber: 1,
      textContent: "Field Explicit value Reactant SMILES Brc1ccccc1 Product SMILES c1ccc(-c2ccccc2)cc1 Ligand: PPh3. Yield: 75%."
    }
  });
  assert.equal(extraction.substrates[0].rawSmiles, "Brc1ccccc1");
  assert.equal(extraction.substrates[0].encoding.status, "validated");
  assert.equal(extraction.products[0].rawSmiles, "c1ccc(-c2ccccc2)cc1");
  assert.equal(extraction.products[0].encoding.status, "validated");
  assert.equal(extraction.conditions.reportedYieldPercent, 75);
});

test("approved Evidence Draft builds citation-preserving Hypothesis and Reaction drafts", () => {
  const evidenceDraft = {
    title: "Evidence Draft: palladium ligand",
    structuredChemistry: [{
      sourceSpanId: "LIT-001:p3",
      documentId: "LIT-001",
      pageNumber: 3,
      substrates: [],
      products: [],
      conditions: { catalysts: ["palladium"], ligands: ["ligand"], solvents: ["THF"], bases: ["K2CO3"], temperatureC: 80, durationHours: 2, reportedYieldPercent: 82 },
      unknowns: ["substrate-smiles", "product-smiles"]
    }],
    sourceCitations: [{ sourceSpanId: "LIT-001:p3", documentId: "LIT-001", pageNumber: 3, classification: "correct" }],
    limitations: ["substrate-smiles"]
  };
  const drafts = buildResearchDrafts({ runId: "RUN-001", evidenceDraftArtifactId: "ART-EVD-001", evidenceDraft });
  assert.equal(drafts.hypothesisDraft.evidenceDraftArtifactId, "ART-EVD-001");
  assert.equal(drafts.structuredDraft.reactionRecords[0].completeness, "partial");
  assert.equal(drafts.structuredDraft.formalRecordWritten, false);
  const reports = verifyResearchDrafts({ evidenceDraftArtifactId: "ART-EVD-001", ...drafts });
  assert.equal(reports.hypothesisReport.classification, "correct");
  assert.equal(reports.structuredReport.classification, "insufficient-evidence");
  assert.ok(reports.structuredReport.findings.some((finding) => finding.code === "REACTION_STRUCTURE_EVIDENCE_INCOMPLETE"));
});

test("complete validated reaction structures pass Research Draft verification", async () => {
  const evidenceDraft = {
    title: "Evidence Draft: explicit reaction",
    structuredChemistry: [{
      sourceSpanId: "LIT-002:p1", documentId: "LIT-002", documentTitle: "Explicit reaction", pageNumber: 1,
      substrates: [{ rawSmiles: "Brc1ccccc1", encoding: { status: "validated" } }],
      products: [{ rawSmiles: "c1ccc(-c2ccccc2)cc1", encoding: { status: "validated" } }],
      conditions: { catalysts: [], ligands: ["PPh3"], solvents: [], bases: [], temperatureC: null, durationHours: null, reportedYieldPercent: 75 },
      unknowns: []
    }],
    sourceCitations: [{ sourceSpanId: "LIT-002:p1", documentId: "LIT-002", pageNumber: 1, classification: "correct" }],
    limitations: []
  };
  const drafts = buildResearchDrafts({ runId: "RUN-002", evidenceDraftArtifactId: "ART-EVD-002", evidenceDraft });
  const reports = verifyResearchDrafts({ evidenceDraftArtifactId: "ART-EVD-002", ...drafts });
  assert.equal(reports.structuredReport.classification, "correct");
});

test("separately governed researcher-confirmed Brief structures pass without becoming literature claims", async () => {
  const evidenceDraft = {
    title: "Evidence Draft: real open literature",
    structuredChemistry: [],
    sourceCitations: [{ sourceSpanId: "LIT-REAL:p1", documentId: "LIT-REAL", pageNumber: 1, classification: "correct" }],
    limitations: ["exact-structure-not-reported-in-source"]
  };
  const drafts = buildResearchDrafts({ runId: "RUN-HUMAN", evidenceDraftArtifactId: "ART-EVD-HUMAN", evidenceDraft });
  drafts.structuredDraft.reactionRecords.push({
    sourceSpanId: null,
    documentId: null,
    documentTitle: "Researcher-confirmed target reaction",
    pageNumber: null,
    components: {
      substrates: [{ rawSmiles: "Brc1ccccc1", encoding: { status: "validated" } }],
      products: [{ rawSmiles: "c1ccc(-c2ccccc2)cc1", encoding: { status: "validated" } }]
    },
    conditions: {},
    encodingStatus: "validated",
    completeness: "complete",
    unknowns: ["literature-precedent-for-exact-structure-not-established"],
    structureEvidence: { kind: "researcher-confirmed-brief-structure", researchBriefId: "BRF-1", researchBriefVersion: 2, researcherConfirmed: true }
  });
  const reports = verifyResearchDrafts({ evidenceDraftArtifactId: "ART-EVD-HUMAN", ...drafts });
  assert.equal(reports.structuredReport.classification, "correct");
  assert.equal(drafts.structuredDraft.reactionRecords[0].sourceSpanId, null);
});

test("Hypothesis summary ignores conditions from partial unrelated reaction records", () => {
  const evidenceDraft = {
    title: "SYNTHETIC TEST Evidence",
    structuredChemistry: [
      { sourceSpanId: "LIT-PARTIAL:p1", documentId: "LIT-PARTIAL", pageNumber: 1, substrates: [], products: [], conditions: { catalysts: [], ligands: [], solvents: [], bases: ["pyridine"], temperatureC: null, durationHours: null, reportedYieldPercent: null }, unknowns: ["substrate-smiles", "product-smiles"] },
      { sourceSpanId: "LIT-COMPLETE:p1", documentId: "LIT-COMPLETE", pageNumber: 1, substrates: [{ rawSmiles: "Brc1ccccc1", encoding: { status: "validated" } }], products: [{ rawSmiles: "c1ccc(-c2ccccc2)cc1", encoding: { status: "validated" } }], conditions: { catalysts: ["Pd(OAc)2"], ligands: ["PPh3"], solvents: ["ethanol"], bases: ["K2CO3"], temperatureC: 80, durationHours: 2, reportedYieldPercent: 78 }, unknowns: [] }
    ],
    sourceCitations: [{ sourceSpanId: "LIT-COMPLETE:p1", documentId: "LIT-COMPLETE", pageNumber: 1, classification: "correct" }],
    limitations: []
  };
  const drafts = buildResearchDrafts({ runId: "RUN-SYN", evidenceDraftArtifactId: "ART-SYN", evidenceDraft });
  assert.match(drafts.hypothesisDraft.title, /^\[SYNTHETIC TEST DATA\]/);
  assert.match(drafts.hypothesisDraft.statement, /^\[SYNTHETIC TEST DATA\]/);
  assert.match(drafts.hypothesisDraft.statement, /no laboratory evidence is claimed/i);
  assert.match(drafts.hypothesisDraft.statement, /Pd\(OAc\)2, PPh3, ethanol, K2CO3/);
  assert.doesNotMatch(drafts.hypothesisDraft.statement, /pyridine/i);
});
