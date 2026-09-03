import assert from "node:assert/strict";
import test from "node:test";
import { onlineLiteratureDefinition } from "../src/repositories/agent-tool-repository.mjs";
import { acquireOnlineLiteratureCandidate, executeOnlineLiteratureSearch } from "../src/services/online-literature-service.mjs";

const runDetail = {
  run: {
    id: "RUN-1",
    projectId: "PRJ-1",
    programId: "PRG-1",
    researchBriefId: "BRF-1",
    researchBriefVersion: 1,
    researchMode: "reaction-optimization",
    runInstruction: "Find public Suzuki literature.",
    informationCutoff: "2026-08-30T00:00:00.000Z",
    status: "planned",
    stateVersion: 4,
    budget: { maxTokens: 12000, maxDurationSeconds: 900 },
    verifiedState: { planApproved: true },
    proposedState: {},
    workflowProtocolId: "reaction-optimization-v1",
    workflowProtocolVersion: 2
  },
  onlineLiteratureSearches: []
};

const skillDefinition = {
  skillId: "online-literature-discovery-skill-v2",
  serverId: "capability-server-scholarly-discovery",
  name: "Online discovery",
  capabilitySummary: "Metadata-only public scholarly discovery.",
  instructions: "Use only a confirmed public query and return metadata-only candidates.",
  requiredTools: ["discover-online-literature-v2"],
  requiredScopes: ["online-literature:search"],
  privacyClasses: ["public"],
  compatibility: { agentRoles: ["retrieval-worker"], researchModes: ["reaction-optimization"] },
  latencyClass: "interactive",
  sideEffectLevel: "draft-only",
  trustTier: "verified",
  version: "1",
  status: "active",
  evaluationVersion: "capability-evaluator-v1",
  instructionHash: "sha256:skill",
  instructionTokenCount: 20,
  deploymentEligible: true
};

function payload() {
  return {
    expectedRunStateVersion: 4,
    query: "Suzuki coupling palladium ligand",
    queryPrivacy: "public",
    providers: ["crossref", "openalex"],
    maxResults: 5,
    resolveOpenAccess: true,
    reason: "Find public scholarly candidates.",
    idempotencyKey: "online-search-1",
    researcherConfirmed: true
  };
}

function googlePayload() {
  return { ...payload(), providers: ["crossref", "openalex", "google-scholar"], queryVariants: [
    { purpose: "direct-prior-art", query: "Suzuki coupling direct precedent" },
    { purpose: "analog-expansion", query: "Suzuki coupling related substrate" },
    { purpose: "negative-evidence", query: "Suzuki coupling failed conversion" }
  ] };
}

test("Online Literature preflight blocks disabled or undeployed execution before a Run Step", async () => {
  let starts = 0;
  await assert.rejects(executeOnlineLiteratureSearch("RUN-1", payload(), {
    featureEnabled: false,
    sessionStore: { startDeterministicExecution: async () => { starts += 1; } }
  }), (error) => error.code === "ONLINE_LITERATURE_DISABLED");
  await assert.rejects(executeOnlineLiteratureSearch("RUN-1", payload(), {
    featureEnabled: true,
    getRun: async () => runDetail,
    getCapabilityStatus: async () => ({ resources: [{ resourceId: "discover-online-literature-v2", deployed: false }] }),
    sessionStore: { startDeterministicExecution: async () => { starts += 1; } }
  }), (error) => error.code === "ONLINE_LITERATURE_CAPABILITY_NOT_DEPLOYED");
  assert.equal(starts, 0);
});

test("Online Literature retry resumes a settled empty-search Run", async () => {
  const settledRun = {
    ...runDetail,
    run: { ...runDetail.run, status: "waiting-for-researcher" },
    onlineLiteratureSearches: [{ candidates: [] }],
    approvals: []
  };
  let resumed = false;
  await assert.rejects(executeOnlineLiteratureSearch("RUN-1", payload(), {
    featureEnabled: true,
    getRun: async () => settledRun,
    getCapabilityStatus: async () => ({ resources: [
      { resourceId: "discover-online-literature-v2", deployed: true },
      { resourceId: "online-literature-discovery-skill-v2", deployed: true }
    ] }),
    sessionStore: {
      startDeterministicExecution: async (_runId, _version, task) => {
        resumed = task.settledCandidateResume === true;
        throw new Error("stop-after-settled-retry-preflight");
      },
      failDeterministicExecution: async () => {}
    }
  }), /stop-after-settled-retry-preflight/);
  assert.equal(resumed, true);
});

test("Google Scholar or query batches select the separately evaluated v3 Capability", async () => {
  let starts = 0;
  await assert.rejects(executeOnlineLiteratureSearch("RUN-1", googlePayload(), {
    featureEnabled: true,
    getRun: async () => runDetail,
    getCapabilityStatus: async () => ({ resources: [
      { resourceId: "discover-online-literature-v2", deployed: true },
      { resourceId: "online-literature-discovery-skill-v2", deployed: true },
      { resourceId: "discover-online-literature-v3", deployed: false },
      { resourceId: "online-literature-discovery-skill-v3", deployed: false }
    ] }),
    sessionStore: { startDeterministicExecution: async () => { starts += 1; } }
  }), (error) => error.code === "ONLINE_LITERATURE_CAPABILITY_NOT_DEPLOYED");
  assert.equal(starts, 0);
});

test("Online Literature executes through Sandbox, Tool/Skill loads and researcher review without Evidence authority", async () => {
  const lifecycle = [];
  let completedInput;
  const sandbox = { sandboxId: "SBX-1", root: "/tmp/online-test", runId: "RUN-1", agentId: "retrieval-online-001", projectId: "PRJ-1", roleId: "retrieval-worker", quota: { maxFileBytes: 200000, maxTotalBytes: 1000000, maxFiles: 20 } };
  const result = await executeOnlineLiteratureSearch("RUN-1", payload(), {
    featureEnabled: true,
    getRun: async () => runDetail,
    getCapabilityStatus: async () => ({ resources: [
      { resourceId: "discover-online-literature-v2", deployed: true },
      { resourceId: "online-literature-discovery-skill-v2", deployed: true }
    ] }),
    sessionStore: {
      startDeterministicExecution: async (_runId, version, task) => { lifecycle.push(["start", version, task.toolId]); return { status: "waiting-for-tool", stateVersion: 5 }; },
      completeDeterministicExecution: async (_runId, version, input) => { completedInput = input; lifecycle.push(["complete", version, input.approvalType]); return { run: { ...runDetail.run, status: "waiting-for-researcher", stateVersion: 6 } }; },
      failDeterministicExecution: async () => { throw new Error("unexpected failure"); }
    },
    prepareMemory: async () => ({ manifest: { id: "MMF-1" }, memoryItems: [] }),
    processSandboxProvider: {
      inspect: async () => ({ available: true, type: "test-isolation" }),
      execute: async () => ({ stdout: JSON.stringify({ runId: "RUN-1", toolId: "discover-online-literature-v2", input: { runId: "RUN-1", query: payload().query, queryPrivacy: "public", providers: payload().providers, maxResults: 5, informationCutoff: runDetail.run.informationCutoff, resolveOpenAccess: true, researcherConfirmed: true } }) })
    },
    sandboxProvider: {
      provision: async () => sandbox,
      writeTaskModule: async () => {},
      destroy: async () => { lifecycle.push(["sandbox-destroyed"]); }
    },
    registerSandbox: async () => {},
    destroySandboxRecord: async () => {},
    listTools: async () => [{ ...onlineLiteratureDefinition, deploymentEligible: true }],
    discoverTools: async () => ({ request: { id: "REQ-1", selectedCandidateIds: ["discover-online-literature-v2"] } }),
    authorizeTools: async () => ({
      loadedDefinitions: [{ ...onlineLiteratureDefinition, deploymentEligible: true }],
      authorizations: [{ id: "AUTH-1", toolId: "discover-online-literature-v2", status: "authorized" }],
      loads: [{ id: "LOAD-1", toolId: "discover-online-literature-v2", status: "loaded" }]
    }),
    discoverSkills: async () => ({ request: { id: "SREQ-1", selectedSkillIds: ["online-literature-discovery-skill-v2"] } }),
    authorizeSkills: async () => ({
      loadedDefinitions: [skillDefinition],
      authorizations: [{ id: "SAUTH-1", skillId: skillDefinition.skillId, status: "authorized" }],
      loads: [{ id: "SLOAD-1", skillId: skillDefinition.skillId, status: "loaded" }]
    }),
    persistContext: async () => ({ id: "CTX-1" }),
    tokenService: {
      issue: async () => ({ token: "CAP-TOK-1.secret", tokenId: "CAP-TOK-1" }),
      verify: async () => ({ tokenId: "CAP-TOK-1" }),
      revoke: async () => { lifecycle.push(["token-revoked"]); }
    },
    invocationStore: {
      entries: new Map(),
      has(key) { return this.entries.has(key); },
      get(key) { return this.entries.get(key); },
      set(key, value) { const stored = { ...value, invocationId: "TIN-1" }; this.entries.set(key, stored); return stored; }
    },
    verifyCapabilityBinding: async () => {},
    adapter: { search: async () => ({
      adapterVersion: "scholarly-discovery-adapter-v2",
      queryHash: "sha256:query",
      queryPrivacy: "public",
      informationCutoff: runDetail.run.informationCutoff,
      candidates: [{ candidateId: "C-1", rank: 1, doi: "10.1000/test", title: "Suzuki test", language: "en", authors: ["A Chemist"], publicationDate: "2025-01-01", venue: "Test Journal", workType: "article", landingUrl: "https://doi.org/10.1000/test", citedByCount: 1, abstractAvailable: false, providers: [{ provider: "crossref", rank: 1, score: 1 }], access: { status: "open", source: "openalex" }, metadataOnly: true, fullTextRetrieved: false, evidenceEligible: false, candidateHash: "sha256:candidate" }],
      providerCalls: [{ provider: "crossref", status: "completed", urlHash: "sha256:url", bytes: 10, durationMs: 1, resultCount: 1 }],
      metadataOnly: true,
      fullTextRetrieved: false,
      evidenceEligible: false,
      formalRecordWrite: false,
      resultHash: "sha256:result"
    }) },
    recordSearch: async (input) => ({ search: { id: "OLS-1", ...input }, candidates: [{ id: "OLC-1" }], decisions: [] }),
    releaseTools: async () => { lifecycle.push(["tools-released"]); },
    releaseSkills: async () => { lifecycle.push(["skills-released"]); }
  });
  assert.equal(result.onlineLiteratureSearch.search.id, "OLS-1");
  assert.equal(completedInput.approvalType, "online-source-selection");
  assert.equal(completedInput.artifactContent.metadataOnly, true);
  assert.equal(completedInput.artifactContent.fullTextRetrieved, false);
  assert.equal(completedInput.artifactContent.evidenceEligible, false);
  assert.equal(completedInput.verificationReport.classification, "correct");
  assert.deepEqual(lifecycle, [
    ["start", 4, "discover-online-literature-v2"],
    ["complete", 5, "online-source-selection"],
    ["token-revoked"],
    ["tools-released"],
    ["skills-released"],
    ["sandbox-destroyed"]
  ]);
});

test("Selected licensed open Candidate is ingested as a Source without Evidence authority", async () => {
  const selected = {
    candidate: {
      id: "OLC-1",
      searchId: "OLS-1",
      runId: "RUN-1",
      title: "Open chemistry article",
      doi: "10.1000/open",
      candidateHash: "sha256:candidate",
      access: { status: "open", pdfUrl: "https://repository.example/article.pdf", license: "cc-by", version: "acceptedVersion" }
    },
    projectId: "PRJ-1",
    programId: "PRG-1",
    decisionId: "OLD-1"
  };
  let stored;
  const result = await acquireOnlineLiteratureCandidate("OLC-1", {
    candidateDecisionId: "OLD-1",
    expectedCandidateHash: "sha256:candidate",
    reason: "Acquire the exact licensed open PDF.",
    idempotencyKey: "acquire-1",
    researcherConfirmed: true
  }, {
    featureEnabled: true,
    getCandidate: async () => selected,
    getSearch: async () => ({ search: { id: "OLS-1" }, candidates: [selected.candidate], decisions: [], acquisitions: [] }),
    acquisitionAdapter: { acquire: async () => ({ bytes: Buffer.from("%PDF-1.4\n%%EOF"), receipt: { adapterVersion: "open-access-pdf-acquisition-v1", sourceUrlHash: "sha256:url", license: "cc-by", version: "acceptedVersion", bytes: 15, sha256: "sha256:pdf", receiptHash: "sha256:receipt", evidenceWritten: false, formalRecordWrite: false } }) },
    ingest: async (projectId, metadata) => ({ id: "LIT-1", projectId, title: metadata.title, status: "ready" }),
    recordAcquisition: async (input) => { stored = { id: "OLA-1", ...input, status: "ingested", evidenceWritten: false, formalRecordWrite: false }; return { acquisition: stored, created: true }; }
  });
  assert.equal(result.document.id, "LIT-1");
  assert.equal(stored.literatureDocumentId, "LIT-1");
  assert.equal(stored.evidenceWritten, false);
  assert.equal(stored.formalRecordWrite, false);
  assert.equal(stored.license, "cc-by");
  await assert.rejects(acquireOnlineLiteratureCandidate("OLC-1", {
    candidateDecisionId: "OLD-1",
    expectedCandidateHash: "sha256:stale",
    reason: "Stale hash.",
    idempotencyKey: "acquire-stale",
    researcherConfirmed: true
  }, { featureEnabled: true, getCandidate: async () => selected }), /hash is stale/);
});
