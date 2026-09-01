import assert from "node:assert/strict";
import test from "node:test";
import {
  advanceConversationWorkflow,
  approveConversationBrief,
  continueConversationLocalRetrieval,
  decideConversationPlanAndDiscovery,
  submitProjectConversationRequest
} from "../src/services/conversation-orchestration-service.mjs";

function baseIntake() {
  return {
    id: "INTAKE-1",
    projectId: "PRJ-1",
    programId: "PRG-1",
    researchMode: "reaction-optimization",
    draftHash: `sha256:${"1".repeat(64)}`,
    draftBrief: {},
    events: [{ id: "INTE-1", eventType: "request-created", status: "brief-review", runId: null }]
  };
}

const reviewedBrief = {
  title: "Suzuki optimization",
  researchMode: "reaction-optimization",
  objective: "Improve the Suzuki coupling yield.",
  scope: ["Suzuki coupling"],
  exclusions: ["No wet-lab execution"],
  successCriteria: ["Source-grounded conditions"],
  resourceLimits: { maxLiteratureSources: 30, maxAgentSteps: 60, maxToolCalls: 120, maxRuntimeMinutes: 90 },
  budgetNotes: "Bounded test",
  safetyBoundaries: ["Researcher approval"],
  approvedSources: ["program-library", "open-access-web"],
  requestedOutputs: ["literature-review", "structured-reaction-records", "evidence-drafts", "hypothesis-drafts", "experiment-proposals", "result-analysis"],
  informationCutoff: "2026-08-30T00:00:00.000Z",
  approvalPolicy: "researcher-gated",
  changeReason: "Reviewed from Conversation."
};

test("Conversation request creates only a local review Intake", async () => {
  let created;
  const intake = baseIntake();
  const response = await submitProjectConversationRequest("PRJ-1", { message: "Optimize Suzuki coupling yield", privacy: "private-local", idempotencyKey: "conversation-request-1" }, {
    getProjects: async () => ({ projects: [{ id: "PRJ-1", name: "Suzuki", status: "active", privacy: "private" }] }),
    createIntake: async (input) => { created = input; },
    getConversation: async () => ({ thread: { id: "CTH-1" }, messages: [], intakes: [intake] })
  });
  assert.equal(created.intake.modelExecutionUsed, false);
  assert.equal(created.intake.externalNetworkUsed, false);
  assert.equal(created.intake.scientificAuthority, false);
  assert.equal(created.privacy, "private-local");
  assert.equal(response.latestIntake.id, intake.id);
});

test("Conversation request rejects the public simulation Project by mode", async () => {
  await assert.rejects(
    submitProjectConversationRequest("PRJ-PUBLIC-001", { message: "Start research", privacy: "private-local", idempotencyKey: "conversation-public-1" }, {
      getProjects: async () => ({ projects: [{ id: "PRJ-PUBLIC-001", name: "Public Reaction Sandbox", status: "active", mode: "public-sandbox", privacy: "Public Demo | No Unpublished Structures" }] })
    }),
    /active private Project/
  );
});

test("Conversation Brief approval reuses the authoritative Brief, Run and Plan services", async () => {
  const intake = baseIntake();
  let detail = null;
  const appended = [];
  const appendEvent = async (event) => { appended.push(event); intake.events.push({ ...event, id: `INTE-${appended.length + 1}` }); return event; };
  const response = await approveConversationBrief(intake.id, {
    brief: reviewedBrief,
    runInstruction: "Start the governed Suzuki research workflow.",
    harnessLevel: "H4",
    budget: { maxTokens: 12000, maxToolCalls: 20, maxDurationSeconds: 900, maxSteps: 20 },
    reason: "Every Brief field was reviewed.",
    idempotencyKey: "conversation-brief-1",
    researcherConfirmed: true
  }, {
    getIntake: async () => intake,
    saveBrief: async (_projectId, brief) => ({ brief: { ...brief, id: "BRF-1", version: 1 } }),
    createAutopilotPolicy: async (input) => ({ id: "APPOL-1", version: 1, mode: input.policy.mode, policyHash: input.policyHash }),
    createRun: async (_projectId, input) => {
      assert.equal(input.researchBriefId, "BRF-1");
      assert.equal(input.workflowProtocolId, "reaction-optimization-v1");
      detail = { run: { id: "RUN-1", researchBriefId: "BRF-1", researchBriefVersion: 1 }, artifacts: [], approvals: [] };
      return detail;
    },
    planRun: async () => {
      detail = { ...detail, artifacts: [{ id: "ART-PLAN", artifactType: "task-plan" }], approvals: [{ id: "APR-PLAN", approvalType: "run-plan", status: "pending" }] };
      return detail;
    },
    appendEvent,
    getConversation: async () => ({ thread: { id: "CTH-1" }, messages: [], intakes: [intake] }),
    getRun: async () => detail
  });
  assert.deepEqual(appended.map((event) => event.eventType), ["brief-approved", "autopilot-policy-confirmed", "run-created", "plan-created"]);
  assert.equal(appended[0].details.retrievalQueryPlan.planVersion, "research-query-plan-v1");
  assert.equal(appended[0].details.retrievalQueryPlan.researcherReviewRequired, true);
  assert.equal(appended[0].details.retrievalQueryPlan.externalActionRequested, false);
  assert.equal(response.runDetail.approvals[0].status, "pending");
});

test("Conversation plan approval sends only the separately confirmed public query", async () => {
  const intake = baseIntake();
  intake.events.push({ eventType: "run-created", status: "plan-review", runId: "RUN-1" });
  let detail = { run: { id: "RUN-1", projectId: "PRJ-1", researchBriefId: "BRF-1", researchBriefVersion: 1, stateVersion: 3, verifiedState: {} }, approvals: [{ id: "APR-PLAN", approvalType: "run-plan", status: "pending" }], artifacts: [] };
  const appended = [];
  const appendEvent = async (event) => { appended.push(event); intake.events.push(event); return event; };
  let externalInput;
  const response = await decideConversationPlanAndDiscovery(intake.id, {
    decision: "approved",
    startDiscovery: true,
    publicQuery: "Suzuki coupling palladium ligand yield",
    publicQueryConfirmed: true,
    providers: ["crossref", "openalex"],
    maxResults: 8,
    reason: "The Plan and public-safe query are approved.",
    idempotencyKey: "conversation-plan-1",
    researcherConfirmed: true
  }, {
    getIntake: async () => intake,
    getEvent: async () => null,
    getRun: async () => detail,
    decideApproval: async () => {
      detail = { ...detail, run: { ...detail.run, stateVersion: 4, verifiedState: { planApproved: true } }, approvals: [{ ...detail.approvals[0], status: "approved" }] };
      return detail;
    },
    executeOnline: async (_runId, input) => {
      externalInput = input;
      detail = { ...detail, artifacts: [{ id: "ART-ONLINE", content: { findingType: "online-literature-candidates" } }] };
      return { ...detail, onlineLiteratureSearch: { search: { id: "OLS-1" }, candidates: [] } };
    },
    executeWeb: async () => ({ search: { id: "WRS-1" }, candidates: [{ id: "WRCAN-1", rank: 1, title: "Public chemistry result", url: "https://example.org/paper", domain: "example.org", snippet: "Public result", promptInjectionDetected: false, candidateHash: "sha256:web", metadataOnly: true }] }),
    autopilotAcquire: async () => ({ status: "await-researcher", reason: "no-clearly-licensed-open-pdf" }),
    appendEvent,
    getConversation: async () => ({ thread: { id: "CTH-1" }, messages: [], intakes: [intake] })
  });
  assert.equal(externalInput.query, "Suzuki coupling palladium ligand yield");
  assert.equal(externalInput.queryPrivacy, "public");
  assert.equal(externalInput.researcherConfirmed, true);
  assert.ok(appended.some((event) => event.eventType === "discovery-completed"));
  assert.equal(appended.find((event) => event.eventType === "discovery-completed").details.webResearch.status, "completed");
  assert.equal(response.latestIntake.latestEvent.status, "source-review");
});

test("Conversation Autopilot continues from clearly open discovery to the next risk gate", async () => {
  const intake = baseIntake();
  intake.events.push({ eventType: "brief-approved", status: "plan-review", runId: null, details: { retrievalQueryPlan: { localQuery: "A B C" } } }, { eventType: "run-created", status: "plan-review", runId: "RUN-1" });
  let detail = { run: { id: "RUN-1", projectId: "PRJ-1", researchBriefId: "BRF-1", researchBriefVersion: 1, stateVersion: 3, verifiedState: {} }, approvals: [{ id: "APR-PLAN", approvalType: "run-plan", status: "pending" }], artifacts: [] };
  const appended = [];
  const appendEvent = async (event) => { appended.push(event); intake.events.push(event); return event; };
  const response = await decideConversationPlanAndDiscovery(intake.id, { decision: "approved", startDiscovery: true, publicQuery: "A B C public", publicQueryConfirmed: true, providers: ["crossref"], maxResults: 8, reason: "Start Auto Research.", idempotencyKey: "conversation-autopilot", researcherConfirmed: true }, {
    getIntake: async () => intake,
    getEvent: async () => null,
    getRun: async () => detail,
    decideApproval: async () => { detail = { ...detail, run: { ...detail.run, stateVersion: 4, verifiedState: { planApproved: true } }, approvals: [{ ...detail.approvals[0], status: "approved" }] }; return detail; },
    executeOnline: async () => ({ ...detail, onlineLiteratureSearch: { search: { id: "OLS-AUTO" }, candidates: [] }, artifacts: [{ id: "ART-ONLINE", content: { findingType: "online-literature-candidates" } }] }),
    executeWeb: async () => ({ search: { id: "WRS-AUTO" }, candidates: [] }),
    autopilotAcquire: async () => ({ status: "approved", acquired: 1 }),
    autopilotRun: async () => ({ detail: { ...detail, run: { ...detail.run, status: "waiting-for-researcher" }, artifacts: [{ id: "ART-F", artifactType: "finding" }, { id: "ART-E", artifactType: "evidence-draft" }] }, agentic: { id: "ARO-1", fusionVerification: { observedChannels: ["lexical", "dense"] } }, stop: { reason: "experiment-proposal" } }),
    appendEvent,
    getConversation: async () => ({ thread: { id: "CTH-1" }, messages: [], intakes: [intake] })
  });
  assert.ok(appended.some((event) => event.eventType === "local-retrieval-completed"));
  assert.equal(appended.at(-1).eventType, "workflow-advanced");
  assert.equal(appended.at(-1).details.stop.reason, "experiment-proposal");
  assert.equal(response.latestIntake.latestEvent.eventType, "workflow-advanced");
});

test("Conversation records a configuration blocker instead of claiming online success", async () => {
  const intake = baseIntake();
  intake.events.push({ eventType: "run-created", status: "plan-review", runId: "RUN-1" });
  let detail = { run: { id: "RUN-1", projectId: "PRJ-1", researchBriefId: "BRF-1", researchBriefVersion: 1, stateVersion: 4, verifiedState: { planApproved: true } }, approvals: [{ id: "APR-PLAN", approvalType: "run-plan", status: "approved" }], artifacts: [] };
  const appendEvent = async (event) => { intake.events.push(event); return event; };
  const response = await decideConversationPlanAndDiscovery(intake.id, { decision: "approved", startDiscovery: true, publicQuery: "Suzuki coupling", publicQueryConfirmed: true, providers: ["crossref"], maxResults: 4, reason: "Public query approved.", idempotencyKey: "conversation-plan-blocked", researcherConfirmed: true }, {
    getIntake: async () => intake,
    getEvent: async () => null,
    getRun: async () => detail,
    executeOnline: async () => { const error = new Error("Online Literature discovery is disabled by feature flag"); error.code = "ONLINE_LITERATURE_DISABLED"; throw error; },
    appendEvent,
    getConversation: async () => ({ thread: { id: "CTH-1" }, messages: [], intakes: [intake] })
  });
  assert.equal(response.action.status, "blocked");
  assert.equal(response.action.code, "ONLINE_LITERATURE_DISABLED");
  assert.equal(response.latestIntake.latestEvent.eventType, "discovery-blocked");
});

test("Conversation local continuation produces only a reviewable Finding", async () => {
  const intake = baseIntake();
  intake.events.push({ eventType: "run-created", status: "plan-review", runId: "RUN-1" });
  let detail = { run: { id: "RUN-1", status: "planned", verifiedState: { planApproved: true } }, approvals: [], artifacts: [] };
  const appendEvent = async (event) => { intake.events.push(event); return event; };
  const response = await continueConversationLocalRetrieval(intake.id, { query: "Suzuki ligand yield", maxResults: 8, modelAssist: false, reason: "Continue with reviewed sources.", idempotencyKey: "conversation-local-1", researcherConfirmed: true }, {
    getIntake: async () => intake,
    getEvent: async () => null,
    getRun: async () => detail,
    retrieve: async () => {
      detail = { ...detail, run: { ...detail.run, status: "waiting-for-researcher" }, artifacts: [{ id: "ART-FINDING", artifactType: "finding", status: "review", sourceSpanIds: ["LIT-1:p1"] }], approvals: [{ id: "APR-FINDING", artifactId: "ART-FINDING", approvalType: "scientific-record", status: "pending" }] };
      return detail;
    },
    appendEvent,
    getConversation: async () => ({ thread: { id: "CTH-1" }, messages: [], intakes: [intake] })
  });
  assert.equal(response.latestIntake.latestEvent.status, "scientific-review");
  assert.equal(response.runDetail.artifacts[0].status, "review");
});

test("Conversation Agentic retrieval fuses eligible channels and passes exact literature refs into the Finding", async () => {
  const intake = baseIntake();
  intake.events.push({ eventType: "run-created", status: "plan-review", runId: "RUN-1" });
  let detail = { run: { id: "RUN-1", researchMode: "reaction-discovery", status: "planned", budget: { maxTokens: 12000, maxDurationSeconds: 900 }, verifiedState: { planApproved: true } }, approvals: [], artifacts: [], graphNodes: [{ id: "AGN-1" }] };
  const appended = [];
  const appendEvent = async (event) => { appended.push(event); intake.events.push(event); return event; };
  let planInput;
  let retrievalInput;
  const response = await continueConversationLocalRetrieval(intake.id, { query: "Can A and B form C?", maxResults: 8, modelAssist: true, retrievalMode: "agentic", allowedChannels: ["lexical", "graph"], maxRounds: 3, reason: "Run reviewed Agentic RAG.", idempotencyKey: "conversation-agentic-1", researcherConfirmed: true }, {
    getIntake: async () => intake,
    getEvent: async () => null,
    getRun: async () => detail,
    planAgentic: async (_runId, input) => { planInput = input; return { plan: { id: "ARP-1" }, created: true }; },
    executeAgentic: async () => ({ id: "ARO-1", sourceRefs: ["LIT-1:p2", "EVD-1"], roundCount: 2, stopReason: "quality-target-reached", fusionAudit: { id: "RFA-1" }, fusionVerification: { id: "RFV-1" } }),
    retrieve: async (_runId, input) => {
      retrievalInput = input;
      detail = { ...detail, run: { ...detail.run, status: "waiting-for-researcher" }, artifacts: [{ id: "ART-FINDING", artifactType: "finding", status: "review", sourceSpanIds: ["LIT-1:p2"] }], approvals: [{ id: "APR-FINDING", artifactId: "ART-FINDING", approvalType: "scientific-record", status: "pending" }] };
      return detail;
    },
    appendEvent,
    getConversation: async () => ({ thread: { id: "CTH-1" }, messages: [], intakes: [intake] })
  });
  assert.deepEqual(planInput.allowedChannels, ["lexical", "graph"]);
  assert.equal(planInput.maxRounds, 3);
  assert.equal(retrievalInput.modelAssist, true);
  assert.deepEqual(retrievalInput.preferredSourceRefs, ["LIT-1:p2"]);
  assert.equal(appended.at(-1).details.agenticOutcomeId, "ARO-1");
  assert.equal(appended.at(-1).details.fusionVerificationId, "RFV-1");
  assert.equal(response.runDetail.run.status, "waiting-for-researcher");
});

test("Conversation records a retrieval blocker when the returned Run failed without a new Finding", async () => {
  const intake = baseIntake();
  intake.events.push({ eventType: "run-created", status: "plan-review", runId: "RUN-1" });
  let detail = { run: { id: "RUN-1", status: "planned", verifiedState: { planApproved: true } }, approvals: [], artifacts: [{ id: "ART-ONLINE", artifactType: "finding", status: "approved", sourceSpanIds: [] }] };
  const appendEvent = async (event) => { intake.events.push(event); return event; };
  const response = await continueConversationLocalRetrieval(intake.id, { query: "Suzuki ligand yield", maxResults: 8, modelAssist: true, reason: "Continue with reviewed sources.", idempotencyKey: "conversation-local-failed", researcherConfirmed: true }, {
    getIntake: async () => intake,
    getEvent: async () => null,
    getRun: async () => detail,
    retrieve: async () => {
      detail = { ...detail, run: { ...detail.run, status: "failed", verifiedState: { ...detail.run.verifiedState, executionError: "Provider Adapter unavailable", executionErrorCode: "MODEL_PROVIDER_FALLBACK_ADAPTER_UNAVAILABLE" } } };
      return detail;
    },
    appendEvent,
    getConversation: async () => ({ thread: { id: "CTH-1" }, messages: [], intakes: [intake] })
  });
  assert.equal(response.action.status, "blocked");
  assert.equal(response.action.code, "MODEL_PROVIDER_FALLBACK_ADAPTER_UNAVAILABLE");
  assert.equal(response.latestIntake.latestEvent.eventType, "local-retrieval-blocked");
});

test("Conversation Workflow advance records only the architecture-defined action result", async () => {
  const intake = baseIntake();
  intake.events.push({ eventType: "run-created", status: "plan-review", runId: "RUN-1" });
  let detail = { run: { id: "RUN-1", status: "planned" }, artifacts: [{ id: "ART-FINDING" }] };
  const response = await advanceConversationWorkflow(intake.id, { query: "Suzuki ligand yield", maxResults: 8, reason: "Advance one safe stage.", idempotencyKey: "conversation-advance-1", researcherConfirmed: true }, {
    getIntake: async () => intake,
    getEvent: async () => null,
    advance: async () => ({ detail, event: { id: "WAE-1", action: "create-structured-extraction" }, created: true }),
    appendEvent: async (event) => { intake.events.push(event); return event; },
    getConversation: async () => ({ thread: { id: "CTH-1" }, messages: [], intakes: [intake] }),
    getRun: async () => detail
  });
  assert.equal(response.latestIntake.latestEvent.eventType, "workflow-advanced");
  assert.equal(response.latestIntake.latestEvent.details.action, "create-structured-extraction");
});
