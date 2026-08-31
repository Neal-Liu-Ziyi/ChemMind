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
  assert.deepEqual(appended.map((event) => event.eventType), ["brief-approved", "run-created", "plan-created"]);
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
    appendEvent,
    getConversation: async () => ({ thread: { id: "CTH-1" }, messages: [], intakes: [intake] })
  });
  assert.equal(externalInput.query, "Suzuki coupling palladium ligand yield");
  assert.equal(externalInput.queryPrivacy, "public");
  assert.equal(externalInput.researcherConfirmed, true);
  assert.ok(appended.some((event) => event.eventType === "discovery-completed"));
  assert.equal(response.latestIntake.latestEvent.status, "source-review");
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
