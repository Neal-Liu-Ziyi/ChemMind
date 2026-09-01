import assert from "node:assert/strict";
import test from "node:test";
import {
  buildSupervisorBriefCandidate,
  conversationSupervisorOutputSchema,
  evaluateConversationSupervisorSet,
  verifyConversationSupervisorOutput
} from "../src/index.mjs";

function output(overrides = {}) {
  return {
    intent: "research-ready",
    assistantMessage: "I have enough information to prepare a reviewable optimization Brief.",
    researchMode: "reaction-optimization",
    clarifyingQuestions: [],
    brief: {
      ready: true,
      title: "Suzuki ligand optimization",
      objective: "Improve isolated yield by changing only the ligand.",
      scope: ["Suzuki-Miyaura coupling", "Compare one ligand change"],
      exclusions: ["Do not change the substrate pair"],
      successCriteria: ["Measure isolated yield against the reported baseline"],
      safetyBoundaries: ["Researcher performs all laboratory work"]
    },
    hiddenReasoningIncluded: false,
    formalRecordWrite: false,
    externalActionRequested: false,
    ...overrides
  };
}

test("Conversation Supervisor Schema fixes intent, Brief and zero-authority fields", () => {
  const schema = conversationSupervisorOutputSchema();
  assert.equal(schema.name, "conversation_supervisor_turn_v1");
  assert.deepEqual(schema.schema.properties.hiddenReasoningIncluded.enum, [false]);
  assert.deepEqual(schema.schema.properties.formalRecordWrite.enum, [false]);
  assert.deepEqual(schema.schema.properties.externalActionRequested.enum, [false]);
});

test("Conversation Supervisor accepts a complete research-ready Brief Candidate", () => {
  const verified = verifyConversationSupervisorOutput(output());
  assert.equal(verified.verification.status, "passed");
  const brief = buildSupervisorBriefCandidate({ projectName: "Suzuki", output: verified.output, informationCutoff: "2026-08-31T00:00:00.000Z" });
  assert.equal(brief.researchMode, "reaction-optimization");
  assert.equal(brief.researcherConfirmed, false);
  assert.ok(brief.safetyBoundaries.some((item) => item.includes("formal scientific record")));
});

test("Conversation Supervisor preserves missing source safety detail and adds deterministic governance boundaries", () => {
  const candidate = output({ brief: { ...output().brief, safetyBoundaries: [] } });
  const verified = verifyConversationSupervisorOutput(candidate);
  assert.equal(verified.verification.status, "passed");
  const brief = buildSupervisorBriefCandidate({ projectName: "Mechanism", output: verified.output });
  assert.ok(brief.safetyBoundaries.includes("Researcher approval before every formal scientific record or Experiment Proposal"));
});

test("Conversation Supervisor keeps greeting and clarification turns out of Brief review", () => {
  const greeting = verifyConversationSupervisorOutput(output({ intent: "greeting", assistantMessage: "Hello. What chemistry question would you like to investigate?", researchMode: "undetermined", brief: { ready: false, title: "", objective: "", scope: [], exclusions: [], successCriteria: [], safetyBoundaries: [] } }));
  assert.equal(greeting.verification.status, "passed");
  const clarification = verifyConversationSupervisorOutput(output({ intent: "insufficient-information", assistantMessage: "Please identify the reaction and target outcome.", researchMode: "undetermined", clarifyingQuestions: ["Which reaction or substrate class are you studying?"], brief: { ready: false, title: "", objective: "", scope: [], exclusions: [], successCriteria: [], safetyBoundaries: [] } }));
  assert.equal(clarification.verification.status, "passed");
  assert.throws(() => buildSupervisorBriefCandidate({ projectName: "Test", output: clarification.output }), /research-ready/);
});

test("Conversation Supervisor greeting may preserve an existing active research mode", () => {
  const activeGreeting = verifyConversationSupervisorOutput(output({ intent: "greeting", assistantMessage: "Hello. The optimization Run is currently blocked at source retrieval.", researchMode: "reaction-optimization", brief: { ready: false, title: "", objective: "", scope: [], exclusions: [], successCriteria: [], safetyBoundaries: [] } }), { existingResearchMode: "reaction-optimization", briefCreationAllowed: false });
  assert.equal(activeGreeting.verification.status, "passed");
  assert.equal(verifyConversationSupervisorOutput(activeGreeting.output, { briefCreationAllowed: false }).verification.status, "failed");
});

test("Conversation Supervisor rejects authority and intent-readiness drift", () => {
  assert.equal(verifyConversationSupervisorOutput(output({ formalRecordWrite: true })).verification.status, "failed");
  assert.equal(verifyConversationSupervisorOutput(output({ intent: "greeting" })).verification.status, "failed");
  assert.equal(verifyConversationSupervisorOutput(output({ intent: "insufficient-information", researchMode: "undetermined", clarifyingQuestions: [] , brief: { ready: false, title: "", objective: "", scope: [], exclusions: [], successCriteria: [], safetyBoundaries: [] } })).verification.status, "failed");
});

test("Conversation Supervisor Set requires eight distinct passing intent, mode and active-workflow Cases", () => {
  const keys = ["greeting", "insufficient", "out-of-scope", "optimization", "discovery", "mechanism", "active-greeting", "workflow-follow-up"];
  const cases = keys.map((caseKey, index) => ({ id: `CASE-${index}`, caseKey }));
  const runs = cases.map((item, index) => ({ id: `RUN-${index}`, caseId: item.id, status: "passed", profileId: "PROFILE-1", profileVersion: 3, profileHash: "sha256:profile" }));
  assert.equal(evaluateConversationSupervisorSet({ cases, runs, profileId: "PROFILE-1", profileVersion: 3, profileHash: "sha256:profile" }).status, "passed");
  assert.equal(evaluateConversationSupervisorSet({ cases, runs: runs.slice(1), profileId: "PROFILE-1", profileVersion: 3, profileHash: "sha256:profile" }).status, "failed");
});
