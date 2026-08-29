import assert from "node:assert/strict";
import test from "node:test";
import {
  activateProgramExperience,
  createProgramExperienceCandidate,
  createPlaybookCandidate,
  recordPlaybookFeedback
} from "../src/services/playbook-service.mjs";

const candidateInput = {
  programId: "PRG-PLAYBOOK-001",
  category: "experiment-design",
  statement: "Change one discriminating variable per mechanism experiment.",
  applicability: { researchModes: ["mechanism"] },
  nonApplicability: ["Do not apply when variables are chemically inseparable."],
  counterexamples: ["Parallel screening may change more than one variable."],
  sourceProjectIds: ["PRJ-PLAYBOOK-001"],
  sourceRunIds: ["RUN-PLAYBOOK-001"],
  supportingRecordIds: ["EVD-PLAYBOOK-001"],
  privacyClass: "de-identified",
  confidence: 0.86,
  reason: "Promote a bounded high-level lesson.",
  idempotencyKey: "program-experience-test-001",
  researcherConfirmed: true
};

test("Program Experience candidate preserves applicability, counterexample and provenance", async () => {
  let createdInput;
  const result = await createProgramExperienceCandidate(candidateInput, {
    assertProgram: async (programId) => assert.equal(programId, candidateInput.programId),
    createItem: async (input) => {
      createdInput = input;
      return { item: { id: "PB-001", status: "candidate" }, created: true };
    }
  });
  assert.equal(result.item.status, "candidate");
  assert.deepEqual(createdInput.sourceProjectIds, ["PRJ-PLAYBOOK-001"]);
  assert.deepEqual(createdInput.counterexamples, candidateInput.counterexamples);
});

test("Program Experience activation requires explicit researcher confirmation", async () => {
  await assert.rejects(() => activateProgramExperience("PB-001", { reason: "activate" }, {
    getItem: async () => ({ id: "PB-001", scopeType: "program", status: "candidate", privacyClass: "de-identified" })
  }), (error) => error.code === "PROGRAM_EXPERIENCE_RESEARCHER_CONFIRMATION_REQUIRED");
});

test("Playbook feedback is append-only and security-scanned", async () => {
  let event;
  const result = await recordPlaybookFeedback("PB-001", {
    eventType: "helpful",
    payload: { stepId: "STEP-001" },
    reason: "The lesson prevented a missing control.",
    idempotencyKey: "playbook-feedback-test-001"
  }, {
    validateFeedback: (input) => input,
    appendEvent: async (input) => {
      event = input;
      return { item: { id: "PB-001", helpfulCount: 1 }, event: { id: "PBE-001" }, created: true };
    }
  });
  assert.equal(result.item.helpfulCount, 1);
  assert.equal(event.eventType, "helpful");
});

test("Private Program Experience cannot cross the Program boundary", async () => {
  await assert.rejects(() => createProgramExperienceCandidate({ ...candidateInput, privacyClass: "private", idempotencyKey: "program-experience-test-private" }, {
    assertProgram: async () => {},
    createItem: async () => ({ item: {}, created: true })
  }), (error) => error.code === "PROGRAM_EXPERIENCE_PRIVACY_BLOCKED");
});

test("Generic Playbook candidate is scoped to its Run", async () => {
  const result = await createPlaybookCandidate({
    scopeType: "run",
    scopeId: "RUN-PLAYBOOK-001",
    runId: "RUN-PLAYBOOK-001",
    projectId: "PRJ-PLAYBOOK-001",
    programId: "PRG-PLAYBOOK-001",
    category: "failure-avoidance",
    content: "Preserve exact Source Span page identity.",
    applicability: { researchModes: ["reaction-optimization"] },
    sourceRunIds: ["RUN-PLAYBOOK-001"],
    reason: "Record a Run-local lesson.",
    idempotencyKey: "playbook-run-test-001"
  }, {
    getRun: async (runId) => ({ run: { id: runId, projectId: "PRJ-PLAYBOOK-001", programId: "PRG-PLAYBOOK-001" } }),
    createItem: async (input) => ({ item: { scopeType: input.scopeType, scopeId: input.scopeId }, created: true })
  });
  assert.equal(result.item.scopeType, "run");
});
