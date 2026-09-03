import assert from "node:assert/strict";
import test from "node:test";
import {
  AgentContractValidationError,
  validateAgentRunInput,
  validateApprovalDecisionInput,
  validateRequirementDecisionInput,
  validateScientificRunHandoffInput,
  validateArtifactInput,
  validateKillSwitchInput,
  validateSecurityScopeRevocationInput,
  validateLiteratureRetrievalInput,
  validateRetrievalEvaluationCaseInput,
  validateResearchDraftPromotionInput,
  validateResearcherReactionStructureInput,
  validateRecoveryDecisionInput,
  validateDeadLetterRequeueInput,
  validateCapabilityRequestInput,
  validateCapabilityEvaluationCaseInput,
  validateCapabilityEvaluationRunInput,
  validateCapabilityEvaluationSetInput,
  validateCapabilityDeploymentDecisionInput,
  validateCapabilityFallbackDecisionInput,
  validateOnlineLiteratureSearchInput,
  validateOnlineLiteratureCandidateDecisionInput,
  validateOnlineLiteratureAcquisitionInput,
  validateRecoveryJobCancellationInput,
  validateRunCancellationInput,
  validateTaskEnvelope,
  validateMemoryCandidateInput,
  validateMemoryAccessGrantInput,
  validateMemoryPromotionInput,
  validateMemoryVerificationInput,
  validateUserPreferenceInput,
  validateConversationBriefApprovalInput,
  validateConversationPlanDiscoveryInput,
  validateConversationRequestInput,
  validateConversationRetrievalInput,
  validateConversationWorkflowAdvanceInput,
  validateTeamCancellationInput,
  validateTeamExecutionInput,
  validateTeamRetryInput,
  validateMemoryLifecycleInput,
  validateMemoryRelationInput,
  validateMemoryManifestInput,
  validateMemoryManifestDecisionInput,
  validateEmbeddingProfileDecisionInput,
  validatePromptDeploymentDecisionInput,
  validatePromptEvaluationInput,
  validateEnvironmentObservationRequestInput,
  validateProgramGraphLandscapeCreateInput,
  validateProgramGraphLandscapeDecisionInput,
  validateVectorIndexProfileInput,
  validateVectorIndexDeploymentDecisionInput,
  validateEmbeddingProfileRegistrationInput,
  validateEmbeddingEvaluationInput,
  validateEmbeddingEvaluationCaseInput,
  validateEmbeddingEvaluationSetInput,
  validateGraphNodeInput,
  validateGraphEdgeInput,
  validateGraphQueryInput,
  validateGraphEvaluationCaseInput,
  validateGraphEvaluationRunInput,
  validateContextProcessEvaluationCaseInput,
  validateContextProcessEvaluationRunInput,
  validateCompressionProfileInput,
  validateContextCompressionRecordInput,
  validateCompressionEvaluationCaseInput,
  validateCompressionEvaluationRunInput,
  validateCompressionEvaluationSetInput,
  validateCompressionProfileDecisionInput,
  validateCompressionDivergenceInput,
  validateCompressionGuidelineDecisionInput,
  validateCompressionProfileDriftInput,
  validateCompressionProfileRollbackInput,
  validateResearchStateSnapshotInput,
  validateConversationCompactionInput,
  validateObservedFailureInput,
  validateEpisodeEvaluationCaseInput,
  validateEpisodeEvaluationRunInput,
  validateEpisodeEvaluationSetInput,
  validatePlaybookCandidateInput,
  validatePlaybookFeedbackInput,
  validateProgramExperienceCandidateInput,
  validateCandidateCreateInput,
  validateCandidateVerificationInput,
  validateCandidateRevisionInput,
  validateCandidateRetrievalActionInput,
  validateCandidateRegenerationActionInput,
  validateCandidateReplanActionInput,
  validateCandidateReplanDecisionInput,
  validateCandidateReplanGenerationInput,
  validateCandidateCriticalGenerationInput,
  validateCandidateFindingCloseInput,
  validateExperimentProposalInput,
  validateExperimentProposalDesignInput,
  validateResultAnalysisInput,
  validateAgenticRetrievalPlanInput
} from "../src/agent-contracts.mjs";

test("researcher reaction structure confirmation is version-bound and explicit", () => {
  const input = validateResearcherReactionStructureInput({
    artifactId: "ART-STRUCTURE",
    expectedArtifactVersion: 1,
    expectedRunStateVersion: 7,
    reactants: [{ name: "4-bromoanisole", smiles: "COc1ccc(Br)cc1" }, { name: "phenylboronic acid", smiles: "OB(O)c1ccccc1" }],
    products: [{ name: "4-methoxybiphenyl", smiles: "COc1ccc(-c2ccccc2)cc1" }],
    reason: "Confirm the planned target structures separately from literature-reported conditions.",
    researcherConfirmed: true
  });
  assert.equal(input.reactants.length, 2);
  assert.throws(() => validateResearcherReactionStructureInput({ ...input, researcherConfirmed: false }), AgentContractValidationError);
});

test("Context process evaluation is immutable, held-out, and researcher-confirmed", () => {
  const evaluationCase = validateContextProcessEvaluationCaseInput({
    name: "Held-out Context replay quality",
    split: "held-out",
    baselineContextManifestId: "CTX-BASE",
    evaluatedContextManifestId: "CTX-EVALUATED",
    checkpointId: "CCP-1",
    expectedRequiredIds: ["MEM-1", "CFD-1"],
    expectedSourceRefs: ["LIT:p1"],
    allowedContextIds: ["MEM-1", "CFD-1"],
    allowedSourceRefs: ["LIT:p1"],
    expectedFoldIds: ["CFD-1"],
    thresholds: { minRequiredIdRecall: 1, minSourceRecall: 1, minTokenReductionRatio: 0.5 },
    requireMaskingEvidence: true,
    reason: "Measure the frozen Context trajectory without external execution.",
    idempotencyKey: "context-process-case-1",
    researcherConfirmed: true
  });
  assert.equal(evaluationCase.split, "held-out");
  assert.equal(evaluationCase.thresholds.minTokenReductionRatio, 0.5);
  assert.equal(validateContextProcessEvaluationRunInput({ reason: "Replay the immutable Case.", idempotencyKey: "context-process-run-1", researcherConfirmed: true }).researcherConfirmed, true);
  assert.throws(() => validateContextProcessEvaluationCaseInput({ ...evaluationCase, split: "calibration" }), AgentContractValidationError);
  assert.throws(() => validateContextProcessEvaluationCaseInput({ ...evaluationCase, allowedContextIds: ["CFD-1"] }), AgentContractValidationError);
  assert.throws(() => validateContextProcessEvaluationRunInput({ reason: "No confirmation", idempotencyKey: "context-process-run-2" }), AgentContractValidationError);
});

test("Compression Profiles are short, versionable, and cannot claim direct eligibility", () => {
  const profile = validateCompressionProfileInput({
    profileId: "literature-observation",
    profileType: "observation",
    agentRole: "retrieval-worker",
    observationType: "literature",
    guidelines: ["Keep exact Source Span IDs and reported numeric conditions.", "Externalize raw page bodies after hashing."],
    preservedInvariantTypes: ["required-id", "source-ref", "numeric-unit", "auth-reference", "guardrail"],
    removedCategories: ["display-format", "duplicate-passage"],
    preservationContractVersion: "context-preservation-v1",
    reason: "Register a candidate deterministic Profile for held-out evaluation.",
    idempotencyKey: "compression-profile-1",
    researcherConfirmed: true
  });
  assert.equal(profile.profileType, "observation");
  assert.equal(validateContextCompressionRecordInput({ profileId: profile.profileId, profileVersion: 1, contextManifestId: "CTX-1", compressionType: "observation", reason: "Bind the Harness result.", idempotencyKey: "compression-record-1", researcherConfirmed: true }).profileVersion, 1);
  assert.throws(() => validateCompressionProfileInput({ ...profile, profileId: "Bad Profile" }), AgentContractValidationError);
  assert.throws(() => validateCompressionProfileInput({ ...profile, guidelines: [] }), AgentContractValidationError);
  assert.throws(() => validateContextCompressionRecordInput({ profileId: profile.profileId, profileVersion: 1, contextManifestId: "CTX-1", compressionType: "observation", reason: "Missing confirmation", idempotencyKey: "compression-record-2" }), AgentContractValidationError);
});

test("Compression held-out evaluation requires complete frozen invariants and separate eligibility", () => {
  const conclusionHash = `sha256:${"a".repeat(64)}`;
  const evaluationCase = validateCompressionEvaluationCaseInput({
    profileId: "literature-observation",
    profileVersion: 1,
    compressionRecordId: "CMPR-1",
    benchmarkKey: "suzuki-condition-a",
    name: "Held-out literature compression",
    split: "held-out",
    expectedRequiredIds: ["ART-1"],
    expectedSourceRefs: ["LIT:p1"],
    numericUnitFacts: [{ value: 80, unit: "C" }],
    negativeEvidence: ["No conversion."],
    requiredCredentialRefs: ["vault://provider/model"],
    requiredScopes: ["literature-search"],
    loginRequired: false,
    guardrailTerms: ["researcher-gated"],
    outcomeEvidenceRefs: ["ART-1", "CTX-1"],
    allowedCompressedScalarValues: ["ART-1", "LIT:p1", "80", "C", "No conversion.", "vault://provider/model", "literature-search", "false", "researcher-gated"],
    baselineOutcome: { taskSucceeded: true, processScore: 1, conclusionHash },
    compressedOutcome: { taskSucceeded: true, processScore: 1, conclusionHash },
    thresholds: { minTokenReductionRatio: 0.5 },
    reason: "Freeze the full invariant and outcome labels.",
    idempotencyKey: "compression-case-1",
    researcherConfirmed: true
  });
  assert.equal(evaluationCase.numericUnitFacts[0].value, "80");
  assert.equal(validateCompressionEvaluationRunInput({ reason: "Replay the Case.", idempotencyKey: "compression-run-1", researcherConfirmed: true }).researcherConfirmed, true);
  assert.equal(validateCompressionEvaluationSetInput({ profileId: evaluationCase.profileId, profileVersion: 1, caseIds: ["CPC-1", "CPC-2"], thresholdPolicy: { minHeldOutCases: 2 }, reason: "Require distinct held-out Cases.", idempotencyKey: "compression-set-1", researcherConfirmed: true }).caseIds.length, 2);
  assert.equal(validateCompressionProfileDecisionInput({ evaluationSetId: "CPSET-1", decision: "eligible", expectedProfileContentHash: conclusionHash, expectedSetHash: `sha256:${"b".repeat(64)}`, reason: "Approve only the exact passing Set.", idempotencyKey: "compression-decision-1", researcherConfirmed: true }).decision, "eligible");
  assert.throws(() => validateCompressionEvaluationCaseInput({ ...evaluationCase, allowedCompressedScalarValues: ["ART-1"] }), AgentContractValidationError);
  assert.throws(() => validateCompressionEvaluationSetInput({ profileId: evaluationCase.profileId, profileVersion: 1, caseIds: ["CPC-1"], reason: "Too small.", idempotencyKey: "compression-set-2", researcherConfirmed: true }), AgentContractValidationError);
});

test("Compression failure learning is bounded and requires exact-hash researcher selection", () => {
  assert.equal(validateCompressionDivergenceInput({ maxCandidates: 3, reason: "Classify one failed held-out Case.", idempotencyKey: "divergence-1", researcherConfirmed: true }).maxCandidates, 3);
  assert.equal(validateCompressionGuidelineDecisionInput({ decision: "selected", expectedCandidateHash: `sha256:${"c".repeat(64)}`, expectedParentProfileHash: `sha256:${"d".repeat(64)}`, reason: "Select one bounded guideline candidate.", idempotencyKey: "guideline-decision-1", researcherConfirmed: true }).decision, "selected");
  assert.throws(() => validateCompressionDivergenceInput({ maxCandidates: 4, reason: "Too many.", idempotencyKey: "divergence-2", researcherConfirmed: true }), AgentContractValidationError);
  assert.throws(() => validateCompressionGuidelineDecisionInput({ decision: "selected", expectedCandidateHash: "bad", expectedParentProfileHash: "bad", reason: "Bad hashes.", idempotencyKey: "guideline-decision-2", researcherConfirmed: true }), AgentContractValidationError);
});

test("Compression drift and rollback require matched Sets, Checkpoint and exact hashes", () => {
  assert.equal(validateCompressionProfileDriftInput({ parentSetId: "CPSET-1", candidateSetId: "CPSET-2", thresholds: { minMatchedBenchmarks: 2 }, reason: "Compare matched held-out benchmarks.", idempotencyKey: "drift-1", researcherConfirmed: true }).thresholds.minMatchedBenchmarks, 2);
  const rollback = validateCompressionProfileRollbackInput({ targetProfileVersion: 1, driftEvaluationId: "CPDR-1", runId: "RUN-1", checkpointId: "CCP-1", expectedCurrentProfileHash: `sha256:${"1".repeat(64)}`, expectedTargetProfileHash: `sha256:${"2".repeat(64)}`, expectedDriftHash: `sha256:${"3".repeat(64)}`, expectedCheckpointHash: `sha256:${"4".repeat(64)}`, reason: "Rollback to the last eligible Profile under a raw-free Checkpoint.", idempotencyKey: "rollback-1", researcherConfirmed: true });
  assert.equal(rollback.targetProfileVersion, 1);
  assert.throws(() => validateCompressionProfileDriftInput({ parentSetId: "CPSET-1", candidateSetId: "CPSET-2", thresholds: { minMatchedBenchmarks: 1 }, reason: "Too few.", idempotencyKey: "drift-2", researcherConfirmed: true }), AgentContractValidationError);
});

test("Research State and Conversation Compaction inputs contain only bindings and hashes", () => {
  assert.equal(validateResearchStateSnapshotInput({ checkpointId: "CCP-1", reason: "Rebuild the state from authoritative ledgers.", idempotencyKey: "research-state-1", researcherConfirmed: true }).checkpointId, "CCP-1");
  const compaction = validateConversationCompactionInput({ researchStateSnapshotId: "RSS-1", checkpointId: "CCP-1", contextManifestId: "CTX-1", providerProfileId: "configured-general-llm", providerSessionRef: "session-reference-1", providerCompactionRef: "compaction-reference-1", summaryHash: `sha256:${"5".repeat(64)}`, tokensBefore: 10000, tokensAfter: 2000, reason: "Record a continuation-only provider compaction receipt.", idempotencyKey: "compaction-1", researcherConfirmed: true });
  assert.equal(compaction.tokensAfter, 2000);
  assert.throws(() => validateConversationCompactionInput({ ...compaction, summaryHash: "raw summary" }), AgentContractValidationError);
});

test("Observed Failure input is state-bound and evidence-only", () => {
  const failure = validateObservedFailureInput({ expectedRunStateVersion: 4, stepId: "STEP-1", executionSource: "worker", errorCode: "WORKER_RESULT_SCHEMA_INVALID", observed: "Worker returned the wrong schema.", expected: "A schema-valid Worker result.", errorDetails: { harnessAdequate: false, alternativeExplanations: ["Worker version drift"] }, evidence: { workerInvocationIds: ["WINV-1"], contextManifestIds: ["CTX-1"] }, strategy: { operation: "reaction-input-audit" }, maxRecoveryAttempts: 1, researcherConfirmed: true });
  assert.deepEqual(failure.evidence.workerInvocationIds, ["WINV-1"]);
  assert.equal(failure.executionSource, "worker");
  assert.throws(() => validateObservedFailureInput({ ...failure, researcherConfirmed: false }), AgentContractValidationError);
});

test("H0-H4 Episode evaluation requires five packages and multi-Case Sets", () => {
  const episodePackageIds = ["H0", "H1", "H2", "H3", "H4"].map((level) => `EPI-${level}`);
  assert.equal(validateEpisodeEvaluationCaseInput({ name: "Fixed harness ladder", episodePackageIds, reason: "Compare H0-H4.", idempotencyKey: "episode-case-1", researcherConfirmed: true }).episodePackageIds.length, 5);
  assert.equal(validateEpisodeEvaluationRunInput({ reason: "Replay.", idempotencyKey: "episode-run-1", researcherConfirmed: true }).researcherConfirmed, true);
  assert.equal(validateEpisodeEvaluationSetInput({ caseIds: ["HEC-1", "HEC-2"], minCases: 2, reason: "Aggregate two tasks.", idempotencyKey: "episode-set-1", researcherConfirmed: true }).minCases, 2);
  assert.throws(() => validateEpisodeEvaluationSetInput({ caseIds: ["HEC-1", "HEC-1"], minCases: 2, reason: "Duplicate.", idempotencyKey: "episode-set-duplicate", researcherConfirmed: true }), AgentContractValidationError);
  assert.throws(() => validateEpisodeEvaluationCaseInput({ name: "Incomplete", episodePackageIds: episodePackageIds.slice(0, 4), reason: "bad", idempotencyKey: "bad", researcherConfirmed: true }), AgentContractValidationError);
});

test("agent run contract pins a Brief version, instruction, idempotency, and bounded budget", () => {
  const run = validateAgentRunInput({
    researchBriefId: "BRF-001",
    researchBriefVersion: 2,
    workflowProtocolId: "reaction-optimization-v1",
    runInstruction: "Prepare a bounded reaction optimization plan.",
    idempotencyKey: "run-request-001",
    budget: { maxTokens: 12000, maxToolCalls: 20, maxDurationSeconds: 900, maxSteps: 20 }
  });
  assert.equal(run.workflowProtocolId, "reaction-optimization-v1");
  assert.equal(run.harnessLevel, "H4");
  assert.throws(
    () => validateAgentRunInput({ ...run, workflowProtocolId: undefined }),
    AgentContractValidationError
  );
  assert.equal(run.researchBriefVersion, 2);
  assert.throws(
    () => validateAgentRunInput({ ...run, budget: { ...run.budget, maxSteps: 0 } }),
    AgentContractValidationError
  );
  assert.equal(validateCapabilityRequestInput({
    stepId: "STEP-001",
    agentId: "retrieval-worker-001",
    roleId: "retrieval-worker",
    expectedRunStateVersion: 4,
    serverDomain: "research-runtime",
    capability: "search chemistry literature",
    operation: "search",
    target: "approved Program PDF pages",
    requiredInputs: ["query"],
    expectedOutput: "source spans with citations",
    requiredScopes: ["literature:read"],
    sideEffectLevel: "read-only",
    privacyScope: "project",
    latencyClass: "interactive",
    reason: "Lexical literature retrieval is required for this Step.",
    maxCandidates: 2,
    schemaTokenBudget: 500,
    idempotencyKey: "capability-request-001"
  }).maxCandidates, 2);
  assert.throws(
    () => validateCapabilityRequestInput({ requiredScopes: [] }),
    AgentContractValidationError
  );
  assert.deepEqual(validateDeadLetterRequeueInput({
    checkpointId: "CHK-001",
    expectedRunStateVersion: 9,
    reason: "Resume one abandoned delivery from the verified recovery boundary.",
    researcherConfirmed: true
  }), {
    checkpointId: "CHK-001",
    expectedRunStateVersion: 9,
    reason: "Resume one abandoned delivery from the verified recovery boundary.",
    researcherConfirmed: true
  });
  assert.throws(
    () => validateDeadLetterRequeueInput({ checkpointId: "CHK-001", expectedRunStateVersion: 9, reason: "No confirmation" }),
    AgentContractValidationError
  );
});

test("Capability evaluation, deployment, fallback and online literature inputs are researcher-gated", () => {
  const evaluationCase = validateCapabilityEvaluationCaseInput({
    resourceType: "tool",
    resourceId: "discover-online-literature-v2",
    resourceVersion: "1",
    name: "Suzuki held-out discovery",
    split: "held-out",
    definition: { query: "Suzuki coupling catalyst", queryPrivacy: "public" },
    reason: "Freeze a public held-out scholarly query.",
    idempotencyKey: "capability-case-1",
    researcherConfirmed: true
  });
  assert.equal(evaluationCase.split, "held-out");
  assert.equal(validateCapabilityEvaluationRunInput({ reason: "Execute the fixed Case.", idempotencyKey: "capability-run-1", researcherConfirmed: true }).researcherConfirmed, true);
  assert.equal(validateCapabilityEvaluationSetInput({ resourceType: "tool", resourceId: "discover-online-literature-v2", resourceVersion: "1", evaluationRunIds: ["RUN-1", "RUN-2"], reason: "Evaluate both held-out cases.", idempotencyKey: "capability-set-1", researcherConfirmed: true }).evaluationRunIds.length, 2);
  assert.equal(validateCapabilityDeploymentDecisionInput({ evaluationSetId: "SET-1", expectedResourceHash: "sha256:resource", expectedSetHash: "sha256:set", action: "activate", reason: "Activate the exact passing Tool.", idempotencyKey: "capability-decision-1", researcherConfirmed: true }).action, "activate");
  assert.equal(validateCapabilityFallbackDecisionInput({ requestId: "REQ-1", resourceType: "tool", primaryResourceId: "primary", fallbackResourceId: "fallback", primaryEvaluationSetId: "SET-1", fallbackEvaluationSetId: "SET-2", decision: "allow", expectedRequestHash: "sha256:request", reason: "Allow only the exact evaluated fallback.", idempotencyKey: "fallback-1", researcherConfirmed: true }).decision, "allow");
  assert.deepEqual(validateOnlineLiteratureSearchInput({ expectedRunStateVersion: 4, query: "Suzuki coupling palladium ligand", queryPrivacy: "public", providers: ["crossref", "openalex"], maxResults: 8, reason: "Search public scholarly metadata.", idempotencyKey: "online-search-1", researcherConfirmed: true }).providers, ["crossref", "openalex"]);
  assert.equal(validateOnlineLiteratureCandidateDecisionInput({ decision: "selected-for-acquisition", expectedCandidateHash: "sha256:candidate", reason: "Acquire the open copy for source verification.", idempotencyKey: "candidate-decision-1", researcherConfirmed: true }).decision, "selected-for-acquisition");
  assert.equal(validateOnlineLiteratureAcquisitionInput({ candidateDecisionId: "OLD-1", expectedCandidateHash: "sha256:candidate", reason: "Acquire the exact licensed open PDF.", idempotencyKey: "acquisition-1", researcherConfirmed: true }).candidateDecisionId, "OLD-1");
  assert.throws(() => validateOnlineLiteratureSearchInput({ expectedRunStateVersion: 4, query: "private catalyst", queryPrivacy: "project", researcherConfirmed: true }), AgentContractValidationError);
  assert.throws(() => validateCapabilityEvaluationSetInput({ resourceType: "tool", resourceId: "tool", resourceVersion: "1", evaluationRunIds: ["RUN-1"], reason: "too small", idempotencyKey: "bad", researcherConfirmed: true }), AgentContractValidationError);
});

test("task envelope fixes role, scope, budgets, output schema, and side-effect level", () => {
  const task = validateTaskEnvelope({
    runId: "RUN-001",
    workerRole: "research-supervisor",
    objective: "Create a reviewable plan.",
    inputRefs: ["BRV-001"],
    allowedTools: [],
    allowedWorkerCapabilities: ["reaction-input-audit"],
    allowedSources: ["project-evidence"],
    informationCutoff: "2026-08-26T00:00:00.000Z",
    budget: { maxToolCalls: 0, maxTokens: 2000, maxDurationSeconds: 60 },
    outputSchema: "task-plan-v1",
    sideEffectLevel: "draft-only"
  });
  assert.equal(task.workerRole, "research-supervisor");
  assert.equal(task.sideEffectLevel, "draft-only");
  assert.deepEqual(task.allowedWorkerCapabilities, ["reaction-input-audit"]);
  assert.throws(
    () => validateTaskEnvelope({ ...task, sideEffectLevel: "host-write" }),
    AgentContractValidationError
  );
});

test("scoped Memory contracts keep candidates bounded and promotions explicit", () => {
  const candidate = validateMemoryCandidateInput({
    scopeType: "agent-private",
    scopeId: "retrieval-worker-001",
    memoryType: "working",
    content: { currentGoal: "check source span" },
    sourceRefs: ["LIT-001:p2"],
    confidence: 0.7,
    importance: 0.4,
    ownerAgentId: "retrieval-worker-001"
  });
  assert.equal(candidate.status, undefined);
  assert.equal(validateMemoryAccessGrantInput({
    memoryId: "MEM-001",
    projectId: "PRJ-001",
    programId: "PRG-001",
    granteeAgentId: "retrieval-worker-001",
    granteeRoleId: "retrieval-worker",
    reason: "Run-scoped review",
    expiresAt: "2026-08-28T00:00:00Z"
  }).accessLevel, "read");
  assert.equal(validateMemoryPromotionInput({
    verificationId: "MVF-001",
    expectedCandidateHash: `sha256:${"a".repeat(64)}`,
    expectedVerificationHash: `sha256:${"b".repeat(64)}`,
    targetScopeType: "project",
    targetScopeId: "PRJ-001",
    reason: "Researcher reviewed the reusable constraint.",
    idempotencyKey: "memory-promotion-001",
    researcherConfirmed: true
  }).researcherConfirmed, true);
  assert.throws(() => validateMemoryPromotionInput({ targetScopeType: "project", targetScopeId: "PRJ-001", reason: "missing" }), AgentContractValidationError);
  assert.equal(validateMemoryVerificationInput({ reason: "Run independent Memory checks.", idempotencyKey: "memory-verify-001" }).idempotencyKey, "memory-verify-001");
  assert.equal(validateUserPreferenceInput({ key: "units", value: "Use SI units", applicability: ["reports"], reason: "Remember my reporting preference.", idempotencyKey: "preference-001", researcherConfirmed: true }).key, "units");
  assert.equal(validateMemoryLifecycleInput({
    action: "revoke",
    reason: "Source permission was withdrawn.",
    idempotencyKey: "memory-revoke-001",
    researcherConfirmed: true
  }).action, "revoke");
  assert.equal(validateMemoryRelationInput({
    sourceMemoryId: "MEM-001",
    targetMemoryId: "MEM-002",
    relationshipType: "contradicts",
    rationale: "The two source-grounded outcomes disagree.",
    sourceRefs: ["EVD-001", "EVD-002"],
    idempotencyKey: "memory-relation-001",
    researcherConfirmed: true
  }).relationshipType, "contradicts");
  assert.throws(() => validateMemoryRelationInput({ sourceMemoryId: "MEM-001", targetMemoryId: "MEM-001", relationshipType: "supports", rationale: "invalid", sourceRefs: ["EVD-001"], idempotencyKey: "x", researcherConfirmed: true }), AgentContractValidationError);
  assert.throws(() => validateMemoryLifecycleInput({ action: "archive", reason: "No confirmation", idempotencyKey: "x" }), AgentContractValidationError);
  assert.equal(validateMemoryManifestInput({
    agentId: "retrieval-worker-001",
    roleId: "retrieval-worker",
    purpose: "Prepare source-grounded retrieval Context.",
    softTokenBudget: 1200,
    hardTokenLimit: 3000,
    maxItems: 20,
    idempotencyKey: "memory-manifest-001"
  }).relationshipTokenBudget, 600);
  assert.equal(validateMemoryManifestDecisionInput({
    action: "use-bounded",
    reason: "Proceed with the budgeted Memory selection.",
    idempotencyKey: "memory-manifest-decision-001",
    researcherConfirmed: true
  }).action, "use-bounded");
  assert.throws(() => validateMemoryManifestInput({ agentId: "a", roleId: "retrieval-worker", purpose: "x", softTokenBudget: 3000, hardTokenLimit: 1200, idempotencyKey: "x" }), AgentContractValidationError);
  assert.equal(validateEmbeddingProfileDecisionInput({
    evaluationId: "EMEV-001",
    decision: "approved",
    expectedProfileContentHash: `sha256:${"a".repeat(64)}`,
    expectedEvaluationHash: `sha256:${"b".repeat(64)}`,
    modelDigest: "c".repeat(64),
    reason: "Approve the exact evaluated local model Profile.",
    idempotencyKey: "embedding-profile-approval-001",
    researcherConfirmed: true
  }).decision, "approved");
  assert.throws(() => validateEmbeddingProfileDecisionInput({ evaluationId: "EMEV-001", decision: "approved", expectedProfileContentHash: "bad", expectedEvaluationHash: "bad", modelDigest: "bad", reason: "invalid", idempotencyKey: "x", researcherConfirmed: true }), AgentContractValidationError);
  assert.equal(validateEmbeddingProfileRegistrationInput({
    profileId: "ollama-qwen3-embedding-0.6b",
    expectedModel: "qwen3-embedding:0.6b",
    expectedDimensions: 1024,
    reason: "Register the exact local model for evaluation only.",
    idempotencyKey: "embedding-profile-register-001",
    researcherConfirmed: true
  }).expectedDimensions, 1024);
  assert.throws(() => validateEmbeddingProfileRegistrationInput({ profileId: "x", expectedModel: "m", expectedDimensions: 0, reason: "invalid", idempotencyKey: "x", researcherConfirmed: true }), AgentContractValidationError);
  assert.equal(validateEmbeddingEvaluationInput({
    profileId: "profile-001",
    profileVersion: 1,
    agentId: "retrieval-worker-001",
    roleId: "retrieval-worker",
    queryText: "palladium ligand yield",
    candidateMemoryIds: ["MEM-001", "MEM-002"],
    expectedMemoryIds: ["MEM-001"],
    reason: "Compare local dense ranking with the lexical baseline.",
    idempotencyKey: "embedding-eval-001",
    researcherConfirmed: true
  }).maxResults, 10);
  assert.throws(() => validateEmbeddingEvaluationInput({ profileId: "p", profileVersion: 1, agentId: "a", roleId: "retrieval-worker", queryText: "q", candidateMemoryIds: ["a"], expectedMemoryIds: ["b"], reason: "x", idempotencyKey: "x", researcherConfirmed: true }), AgentContractValidationError);
  assert.equal(validateEmbeddingEvaluationCaseInput({
    profileId: "profile-001",
    profileVersion: 1,
    agentId: "retrieval-worker-001",
    roleId: "retrieval-worker",
    name: "Palladium ligand held-out case",
    split: "held-out",
    queryText: "palladium ligand yield",
    candidateMemoryIds: ["MEM-001", "MEM-002"],
    expectedMemoryIds: ["MEM-001"],
    sourceRefs: ["EVD-001"],
    reason: "Source-grounded case for the chemistry retrieval baseline.",
    idempotencyKey: "embedding-case-001",
    researcherConfirmed: true
  }).split, "held-out");
  assert.equal(validateEmbeddingEvaluationSetInput({
    profileId: "profile-001",
    profileVersion: 1,
    agentId: "retrieval-worker-001",
    roleId: "retrieval-worker",
    caseIds: ["EMC-001", "EMC-002"],
    minHeldOutCases: 1,
    minDenseRecallAtK: 0.8,
    minDenseMeanReciprocalRank: 0.5,
    minDenseRecallDelta: 0,
    reason: "Require held-out source-grounded retrieval quality.",
    idempotencyKey: "embedding-set-001",
    researcherConfirmed: true
  }).minHeldOutCases, 1);
  assert.equal(validateGraphNodeInput({
    entityType: "molecule",
    entityKey: "inchi-key-001",
    label: "Bromobenzene",
    properties: { smiles: "Brc1ccccc1" },
    sourceRefs: ["LIT-001:p1"],
    reason: "Source-grounded molecule entity.",
    idempotencyKey: "graph-node-001",
    researcherConfirmed: true
  }).entityType, "molecule");
  assert.equal(validateGraphEdgeInput({
    sourceNodeId: "GN-001",
    targetNodeId: "GN-002",
    relationshipType: "uses",
    sourceRefs: ["LIT-001:p1"],
    reason: "The reaction uses the catalyst.",
    idempotencyKey: "graph-edge-001",
    researcherConfirmed: true
  }).relationshipType, "uses");
  assert.equal(validateGraphQueryInput({
    agentId: "retrieval-worker-001",
    roleId: "retrieval-worker",
    queryText: "palladium catalyst",
    maxHops: 2,
    maxNodes: 50,
    reason: "Inspect local chemistry graph.",
    idempotencyKey: "graph-query-001",
    researcherConfirmed: true
  }).maxHops, 2);
  assert.equal(validateGraphEvaluationCaseInput({
    agentId: "retrieval-worker-001",
    roleId: "retrieval-worker",
    name: "Suzuki graph held-out",
    split: "held-out",
    queryText: "palladium condition",
    graphQueryAuditId: "GQA-001",
    expectedNodeIds: ["GN-001"],
    expectedSourceRefs: ["LIT-001:p1"],
    reason: "Measure graph node and provenance recall.",
    idempotencyKey: "graph-case-001",
    researcherConfirmed: true
  }).split, "held-out");
  assert.equal(validateGraphEvaluationRunInput({
    graphQueryAuditId: "GQA-001",
    reason: "Run the held-out Graph query evaluation.",
    idempotencyKey: "graph-evaluation-001",
    researcherConfirmed: true
  }).graphQueryAuditId, "GQA-001");
  assert.equal(validatePlaybookCandidateInput({
    scopeType: "run",
    scopeId: "RUN-001",
    category: "retrieval-strategy",
    content: "Preserve table-row units before normalization.",
    applicability: { researchModes: ["reaction-optimization"] },
    sourceRunIds: ["RUN-001"],
    reason: "Candidate workflow lesson.",
    idempotencyKey: "playbook-001"
  }).scopeType, "run");
  assert.equal(validatePlaybookFeedbackInput({ eventType: "helpful", payload: { stepId: "STEP-001" }, reason: "It prevented a missing unit.", idempotencyKey: "playbook-feedback-001" }).eventType, "helpful");
  assert.equal(validateProgramExperienceCandidateInput({
    programId: "PRG-001",
    category: "experiment-design",
    statement: "Change one discriminating variable per mechanism experiment.",
    applicability: { researchModes: ["mechanism"] },
    sourceProjectIds: ["PRJ-001"],
    sourceRunIds: ["RUN-001"],
    supportingRecordIds: ["EVD-001"],
    reason: "Promote a bounded high-level lesson.",
    idempotencyKey: "program-experience-001",
    researcherConfirmed: true
  }).programId, "PRG-001");
  assert.equal(validateCandidateCreateInput({ runId: "RUN-001", projectId: "PRJ-001", stepId: "STEP-001", artifactType: "experiment-proposal", content: { variable: "solvent" }, createdByAgentId: "experiment-agent", idempotencyKey: "candidate-create-001" }).artifactType, "experiment-proposal");
  assert.throws(() => validateCandidateCreateInput({ runId: "RUN-001", projectId: "PRJ-001", stepId: "STEP-001", artifactType: "review", content: { summary: "Review output" }, createdByAgentId: "verifier-auditor", idempotencyKey: "review-candidate-invalid" }), /artifactType/);
  assert.equal(validateCandidateVerificationInput({ candidateVersionId: "CAND-001-V1", classification: "minor-fix", findings: [{ code: "MISSING_CONTROL" }], reason: "Add the missing control.", idempotencyKey: "candidate-verify-001" }).classification, "minor-fix");
  assert.equal(validateCandidateRevisionInput({ candidateActionId: "CANA-001", candidateVersionId: "CAND-001-V1", content: { variable: "base" }, changedFields: ["variable"], verifierFindingIds: ["F-1"], changeReason: "Added the required control.", idempotencyKey: "candidate-revise-001", researcherConfirmed: true }).revisionType, "minor-fix");
  assert.equal(validateCandidateRetrievalActionInput({ candidateVersionId: "CAND-001-V1", expectedRunStateVersion: 4, query: "palladium ligand control", maxResults: 5, modelAssist: false, reason: "Acquire missing evidence.", idempotencyKey: "candidate-retrieve-001", researcherConfirmed: true }).maxResults, 5);
  assert.equal(validateCandidateRegenerationActionInput({ candidateVersionId: "CAND-001-V1", expectedRunStateVersion: 8, expectedRetrievalReturnHash: `sha256:${"a".repeat(64)}`, reason: "Regenerate from the approved Return.", idempotencyKey: "candidate-regenerate-001", researcherConfirmed: true }).researcherConfirmed, true);
  assert.equal(validateCandidateReplanActionInput({ candidateVersionId: "CAND-001-V1", expectedRunStateVersion: 9, reason: "Create a replacement Candidate plan.", idempotencyKey: "candidate-replan-001", researcherConfirmed: true }).expectedRunStateVersion, 9);
  assert.equal(validateCandidateReplanDecisionInput({ replanReturnId: "CARP-1", decision: "approved", expectedPlanHash: `sha256:${"b".repeat(64)}`, expectedVerificationHash: `sha256:${"c".repeat(64)}`, reason: "Approve the immutable Replan Return.", idempotencyKey: "candidate-replan-decision-001", researcherConfirmed: true }).decision, "approved");
  assert.equal(validateCandidateReplanGenerationInput({ candidateVersionId: "CAND-001-V1", expectedRunStateVersion: 9, replanReturnId: "CARP-1", replanDecisionId: "CARD-1", expectedReplanReturnHash: `sha256:${"d".repeat(64)}`, expectedReplanDecisionHash: `sha256:${"e".repeat(64)}`, reason: "Generate replacement Candidate.", idempotencyKey: "candidate-replan-generation-001", researcherConfirmed: true }).replanDecisionId, "CARD-1");
  assert.equal(validateCandidateCriticalGenerationInput({ candidateVersionId: "CAND-001-V1", expectedRunStateVersion: 10, reason: "Discard and replace the critically flawed Candidate.", idempotencyKey: "candidate-critical-generation-001", researcherConfirmed: true }).expectedRunStateVersion, 10);
  assert.equal(validateCandidateFindingCloseInput({ candidateVersionId: "CAND-001-V2", reason: "Resolved.", idempotencyKey: "candidate-close-001", researcherConfirmed: true }).researcherConfirmed, true);
  assert.equal(validatePromptEvaluationInput({ reason: "Run fixed Role evaluation.", idempotencyKey: "prompt-eval-001" }).idempotencyKey, "prompt-eval-001");
  assert.equal(validatePromptDeploymentDecisionInput({ evaluationId: "PGE-1", action: "rollout", expectedDefinitionContentHash: "a".repeat(64), expectedEvaluationHash: "b".repeat(64), reason: "Roll out passing Role version.", idempotencyKey: "prompt-rollout-001", researcherConfirmed: true }).action, "rollout");
  assert.throws(() => validatePromptDeploymentDecisionInput({ evaluationId: "PGE-1", action: "rollout", expectedDefinitionContentHash: "a".repeat(64), expectedEvaluationHash: "b".repeat(64), reason: "Missing confirmation.", idempotencyKey: "prompt-rollout-invalid" }), /researcherConfirmed/);
  assert.equal(validateEnvironmentObservationRequestInput({ reason: "Capture bounded environment evidence.", idempotencyKey: "environment-observation-001", researcherConfirmed: true }).researcherConfirmed, true);
  assert.equal(validateProgramGraphLandscapeCreateInput({ projectIds: ["PRJ-1", "PRJ-2"], informationCutoff: "2026-08-30T00:00:00Z", reason: "Build Program graph inventory.", idempotencyKey: "program-graph-1", researcherConfirmed: true }).projectIds.length, 2);
  assert.throws(() => validateProgramGraphLandscapeCreateInput({ projectIds: ["PRJ-1"], informationCutoff: "2099-01-01T00:00:00Z", reason: "Future cutoff.", idempotencyKey: "program-graph-future", researcherConfirmed: true }), /future/);
  assert.equal(validateProgramGraphLandscapeDecisionInput({ decision: "approved", expectedSummaryHash: `sha256:${"d".repeat(64)}`, expectedVerificationHash: `sha256:${"e".repeat(64)}`, reason: "Approve verified inventory.", idempotencyKey: "program-graph-decision-1", researcherConfirmed: true }).decision, "approved");
  assert.equal(validateVectorIndexProfileInput({ embeddingProfileId: "EMB-PROFILE", embeddingProfileVersion: 1, expectedDimensions: 1024, reason: "Prepare exact local index.", idempotencyKey: "vector-profile-1", researcherConfirmed: true }).expectedDimensions, 1024);
  assert.equal(validateVectorIndexDeploymentDecisionInput({ buildId: "BUILD-1", parityRunId: "PARITY-1", action: "activate", expectedProfileHash: `sha256:${"a".repeat(64)}`, expectedBuildHash: `sha256:${"b".repeat(64)}`, expectedParityHash: `sha256:${"c".repeat(64)}`, reason: "Activate exact index.", idempotencyKey: "vector-decision-1", researcherConfirmed: true }).action, "activate");
  assert.throws(() => validateVectorIndexProfileInput({ embeddingProfileId: "EMB-PROFILE", embeddingProfileVersion: 1, expectedDimensions: 1024, reason: "Prepare.", idempotencyKey: "vector-profile-2" }), /researcherConfirmed/);
  assert.equal(validateExperimentProposalInput({ hypothesisId: "HYP-1", stepId: "STEP-1", objective: "Test ligand effect", variable: "ligand", baselineValue: "L0", testValue: "L1", measurement: "yield", expectedOutcome: "increase", falsifyingOutcome: "no increase", rationale: "single-variable test", sourceSpanIds: ["LIT:p1"], idempotencyKey: "proposal-001" }).variable, "ligand");
  assert.equal(validateExperimentProposalDesignInput({ hypothesisId: "HYP-1", objective: "Test ligand effect", variable: "ligand", baselineValue: "L0", testValue: "L1", fixedVariables: { temperatureC: 80 }, controls: ["matched baseline"], measurement: "yield", expectedOutcome: "increase", falsifyingOutcome: "no increase", rationale: "single-variable test", sourceSpanIds: ["LIT:p1"], safetyBoundaries: ["researcher-only execution"], stopConditions: ["stop after matched comparison"], researcherConfirmed: true }).researcherConfirmed, true);
  assert.throws(() => validateExperimentProposalDesignInput({ hypothesisId: "HYP-1", objective: "Test ligand effect", variable: "ligand", baselineValue: "L0", testValue: "L1", measurement: "yield", expectedOutcome: "increase", falsifyingOutcome: "no increase", rationale: "single-variable test", sourceSpanIds: ["LIT:p1"], safetyBoundaries: ["researcher-only"], stopConditions: ["stop"], researcherConfirmed: true }), /control/);
  assert.equal(validateResultAnalysisInput({ proposalCandidateId: "CAND-1", experimentResultId: "EXR-1", observedValue: 80, expectedValue: 75, tolerance: 5, stepId: "STEP-1", idempotencyKey: "analysis-001", researcherConfirmed: true }).observedValue, 80);
  assert.equal(validateAgenticRetrievalPlanInput({
    agentId: "supervisor-001",
    roleId: "research-supervisor",
    queryText: "palladium ligand yield",
    maxWorkers: 3,
    evidenceCoverageTarget: 0.8,
    reason: "Plan bounded multi-channel retrieval.",
    idempotencyKey: "agentic-plan-001",
    researcherConfirmed: true
  }).maxWorkers, 3);
});

test("artifact contract permits structured drafts but no scalar content", () => {
  assert.equal(validateArtifactInput({
    runId: "RUN-001",
    stepId: "STEP-001",
    artifactType: "task-plan",
    content: { stages: [] },
    sourceSpanIds: [],
    proposedChanges: [],
    riskLevel: "workflow-plan",
    requiredReviewer: "researcher"
  }).artifactType, "task-plan");
  assert.equal(validateArtifactInput({ runId: "RUN-001", stepId: "STEP-001", artifactType: "review", content: { reviewType: "reaction-input-audit" }, sourceSpanIds: [], proposedChanges: [], riskLevel: "draft-only", requiredReviewer: "researcher" }).artifactType, "review");
  assert.throws(
    () => validateArtifactInput({ content: "done" }),
    AgentContractValidationError
  );
});

test("approval and cancellation decisions require explicit researcher confirmation", () => {
  assert.equal(validateApprovalDecisionInput({
    decision: "approved",
    reason: "The plan respects the approved Brief.",
    researcherConfirmed: true
  }).decision, "approved");
  assert.throws(
    () => validateApprovalDecisionInput({ decision: "approved", reason: "ok" }),
    AgentContractValidationError
  );
  assert.equal(validateRunCancellationInput({
    reason: "Research direction changed.",
    researcherConfirmed: true
  }).researcherConfirmed, true);
  assert.equal(validateKillSwitchInput({
    reason: "Stop all resources after a security alert.",
    researcherConfirmed: true
  }).researcherConfirmed, true);
  assert.throws(
    () => validateKillSwitchInput({ reason: "No confirmation" }),
    AgentContractValidationError
  );
  assert.deepEqual(validateSecurityScopeRevocationInput({
    scopeType: "provider",
    scopeId: "general-openai-compatible",
    reason: "Revoke the Provider after a security incident.",
    idempotencyKey: "security-provider-001",
    researcherConfirmed: true
  }), {
    scopeType: "provider",
    scopeId: "general-openai-compatible",
    reason: "Revoke the Provider after a security incident.",
    idempotencyKey: "security-provider-001",
    researcherConfirmed: true
  });
  assert.throws(
    () => validateSecurityScopeRevocationInput({ scopeType: "host", scopeId: "all", reason: "invalid", idempotencyKey: "invalid", researcherConfirmed: true }),
    AgentContractValidationError
  );
  assert.deepEqual(validateLiteratureRetrievalInput({ query: "palladium ligand" }), {
    query: "palladium ligand",
    maxResults: 8
  });
  assert.throws(
    () => validateLiteratureRetrievalInput({ query: "x", maxResults: 21 }),
    AgentContractValidationError
  );
  assert.equal(validateRetrievalEvaluationCaseInput({
    sourceRunId: "RUN-001",
    name: "Suzuki grounding",
    query: "palladium ligand yield",
    expectedSourceSpanIds: ["LIT-001:p5"],
    requiredTerms: ["palladium", "ligand"],
    expectedUnknownTerms: ["substrate"],
    forbiddenTerms: ["secret catalyst"],
    maxTotalTokens: 12000,
    idempotencyKey: "eval-case-001",
    researcherConfirmed: true
  }).maxTotalTokens, 12000);
  assert.throws(
    () => validateRetrievalEvaluationCaseInput({ expectedSourceSpanIds: [], requiredTerms: [] }),
    AgentContractValidationError
  );
  assert.deepEqual(validateRecoveryDecisionInput({
    attributionId: "FAT-001",
    expectedStateVersion: 5,
    action: "reduce-context",
    changeSummary: "Use shorter Source Span excerpts.",
    contextProfile: { sourceTextCharacters: 250, maxOutputTokens: 300 },
    researcherConfirmed: true
  }).contextProfile, { sourceTextCharacters: 250, maxOutputTokens: 300 });
  assert.throws(
    () => validateRecoveryDecisionInput({ action: "revise-query", researcherConfirmed: true }),
    AgentContractValidationError
  );
  assert.equal(validateRecoveryJobCancellationInput({
    reason: "The retry is no longer required.",
    researcherConfirmed: true
  }).researcherConfirmed, true);
  assert.equal(validateResearchDraftPromotionInput({
    evidenceDraftArtifactId: "ART-EVIDENCE",
    evidenceDraftVersion: 1,
    hypothesisDraftArtifactId: "ART-HYPOTHESIS",
    hypothesisDraftVersion: 1,
    structuredDraftArtifactId: "ART-STRUCTURED",
    structuredDraftVersion: 1,
    researcherConfirmed: true,
    reason: "Promote the reviewed Drafts.",
    evidenceTitle: "Reviewed literature evidence",
    evidenceSummary: "The cited source reports the extracted conditions.",
    evidenceConfidence: 0.8,
    observedAt: "2026-08-25T00:00:00.000Z",
    availableToSystemAt: "2026-08-25T00:01:00.000Z"
  }).researcherConfirmed, true);
});

test("Requirement decisions are concurrency-bound and researcher-confirmed", () => {
  assert.equal(validateRequirementDecisionInput({ expectedCurrentStatus: "pending", status: "verified", reason: "Evidence reviewed.", evidenceArtifactIds: ["ART-1"], evidenceCandidateVersionIds: ["CVER-1"], researcherConfirmed: true }).status, "verified");
  assert.throws(() => validateRequirementDecisionInput({ expectedCurrentStatus: "pending", status: "verified", reason: "Missing confirmation." }), AgentContractValidationError);
});

test("scientific Run handoff requires an edited instruction and researcher confirmation", () => {
  assert.equal(validateScientificRunHandoffInput({ researcherInstruction: "Replicate at the nearest boundary.", reason: "Approved Analysis recommends replication.", idempotencyKey: "handoff-1", researcherConfirmed: true }).researcherConfirmed, true);
  assert.throws(() => validateScientificRunHandoffInput({ researcherInstruction: "continue", reason: "missing confirmation", idempotencyKey: "handoff-2" }), AgentContractValidationError);
});

test("Conversation orchestration separates private intake from confirmed public discovery", () => {
  assert.equal(validateConversationRequestInput({ message: "Optimize a private reaction", idempotencyKey: "conversation-request-1" }).privacy, "private-local");
  const briefApproval = validateConversationBriefApprovalInput({ brief: { title: "Reviewed Brief" }, runInstruction: "Start the governed research workflow.", harnessLevel: "H4", budget: { maxTokens: 12000, maxToolCalls: 20, maxDurationSeconds: 900, maxSteps: 20 }, reason: "The researcher reviewed every Brief field.", idempotencyKey: "conversation-brief-1", researcherConfirmed: true });
  assert.equal(briefApproval.harnessLevel, "H4");
  const discovery = validateConversationPlanDiscoveryInput({ decision: "approved", startDiscovery: true, publicQuery: "Suzuki coupling palladium ligand optimization", publicQueryConfirmed: true, providers: ["crossref", "openalex"], maxResults: 8, reason: "The plan and public query are approved.", idempotencyKey: "conversation-plan-1", researcherConfirmed: true });
  assert.equal(discovery.startDiscovery, true);
  assert.throws(() => validateConversationPlanDiscoveryInput({ ...discovery, publicQueryConfirmed: false }), AgentContractValidationError);
  assert.equal(validateConversationRetrievalInput({ query: "Suzuki ligand yield", maxResults: 8, modelAssist: false, reason: "Continue with reviewed sources.", idempotencyKey: "conversation-retrieval-1", researcherConfirmed: true }).modelAssist, false);
  assert.equal(validateConversationWorkflowAdvanceInput({ query: "Suzuki ligand yield", maxResults: 8, reason: "Advance one safe stage.", idempotencyKey: "conversation-advance-1", researcherConfirmed: true }).maxResults, 8);
});

test("Team execution, cancellation and retry inputs are bounded and researcher-gated", () => {
  assert.deepEqual(validateTeamExecutionInput({ taskKeys: ["TASK-1"], retryDecisionId: "TRD-1", idempotencyKey: "team-execute-1" }).taskKeys, ["TASK-1"]);
  assert.equal(validateTeamCancellationInput({ reason: "Stop the active Team Plan.", idempotencyKey: "team-cancel-1", researcherConfirmed: true }).researcherConfirmed, true);
  assert.equal(validateTeamRetryInput({ taskKey: "TASK-1", changedStrategy: "Use a narrower local query.", revisedObjective: "palladium ligand yield", reason: "The first return had no sources.", idempotencyKey: "team-retry-1", researcherConfirmed: true }).taskKey, "TASK-1");
  assert.throws(() => validateTeamCancellationInput({ reason: "No confirmation", idempotencyKey: "team-cancel-2" }), AgentContractValidationError);
});
