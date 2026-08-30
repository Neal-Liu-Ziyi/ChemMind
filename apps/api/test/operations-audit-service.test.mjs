import assert from "node:assert/strict";
import crypto from "node:crypto";
import test from "node:test";
import {
  cleanupRunEntropy,
  recordRunHumanIntervention,
  runAutomaticEntropyAudit
} from "../src/services/operations-audit-service.mjs";

function baseDetail(overrides = {}) {
  return {
    run: { id: "RUN-1", projectId: "PRJ-1", status: "planned" },
    entropyAudits: [],
    entropyCleanupActions: [],
    capabilityLoads: [],
    capabilityLifecycleEvents: [],
    skillLoads: [],
    skillLifecycleEvents: [],
    teamPlans: [],
    steps: [],
    ...overrides
  };
}

test("Automatic Entropy derives resources and researcher cleanup re-audits", async () => {
  const detail = baseDetail({
    capabilityLoads: [{ id: "LOAD-1", status: "loaded", requestId: "REQ-1" }]
  });
  const automatic = await runAutomaticEntropyAudit("RUN-1", {
    getRun: async () => detail,
    getSecurity: async () => ({ sandboxes: [], tokens: [] }),
    getRecovery: async () => ({ jobs: [] }),
    createAudit: async (input) => ({
      audit: {
        id: "ENT-1",
        runId: "RUN-1",
        findings: input.findings,
        auditHash: input.auditHash
      },
      created: true
    })
  });
  assert.equal(automatic.audit.findings[0].resourceId, "LOAD-1");

  let released = false;
  const cleaned = await cleanupRunEntropy("RUN-1", {
    auditId: "ENT-1",
    resourceId: "LOAD-1",
    action: "release",
    reason: "Release the no-longer-required Capability load.",
    idempotencyKey: "cleanup",
    researcherConfirmed: true
  }, {
    getRun: async () => ({ ...detail, entropyAudits: [automatic.audit] }),
    getCleanupByIdempotencyKey: async () => null,
    releaseCapability: async () => { released = true; },
    recordCleanup: async (input) => ({
      cleanup: { id: "ECA-1", receipt: input.receipt },
      created: true
    }),
    reaudit: async () => ({ audit: { status: "clean" } })
  });
  assert.equal(released, true);
  assert.equal(cleaned.nextAudit.status, "clean");
});

test("Automatic Entropy does not re-derive a resource covered by a cleanup receipt", async () => {
  const detail = baseDetail({
    teamPlans: [{ tasks: [{ id: "TASK-1", status: "running" }] }],
    entropyCleanupActions: [{ category: "abandoned-branch", resourceId: "TASK-1" }]
  });
  const result = await runAutomaticEntropyAudit("RUN-1", {
    getRun: async () => detail,
    getSecurity: async () => ({ sandboxes: [], tokens: [], events: [] }),
    getRecovery: async () => ({ jobs: [] }),
    createAudit: async (input) => ({
      audit: { id: "ENT-2", runId: "RUN-1", findings: input.findings },
      created: true
    })
  });
  assert.deepEqual(result.audit.findings, []);
});

test("Automatic Entropy drops authoritative findings after the lifecycle is resolved", async () => {
  const detail = baseDetail();
  const createAudit = async (input) => ({
    audit: {
      id: `ENT-${input.findingCount}`,
      runId: "RUN-1",
      findings: input.findings,
      reason: input.reason,
      auditHash: input.auditHash
    },
    created: true
  });
  const first = await runAutomaticEntropyAudit("RUN-1", {
    getRun: async () => detail,
    getSecurity: async () => ({
      sandboxes: [{ id: "SBX-1", status: "provisioned", projectId: "PRJ-1" }],
      tokens: [],
      events: []
    }),
    getRecovery: async () => ({ jobs: [] }),
    createAudit
  });
  assert.equal(first.audit.findings[0].inventorySource, "authoritative-lifecycle");

  const resolved = await runAutomaticEntropyAudit("RUN-1", {
    getRun: async () => ({ ...detail, entropyAudits: [first.audit] }),
    getSecurity: async () => ({
      sandboxes: [{ id: "SBX-1", status: "destroyed", projectId: "PRJ-1" }],
      tokens: [],
      events: []
    }),
    getRecovery: async () => ({ jobs: [] }),
    createAudit
  });
  assert.deepEqual(resolved.audit.findings, []);
});

test("Automatic Entropy gives repeated inventory states distinct transition idempotency", async () => {
  const audits = [];
  const keys = [];
  const createAudit = async (input) => {
    keys.push(input.idempotencyKey);
    const audit = {
      id: `ENT-${audits.length + 1}`,
      runId: "RUN-1",
      findings: input.findings,
      findingCount: input.findingCount,
      status: input.status,
      reason: input.reason,
      auditHash: input.auditHash
    };
    audits.push(audit);
    return { audit, created: true };
  };
  const automatic = (sandboxes) => runAutomaticEntropyAudit("RUN-1", {
    getRun: async () => baseDetail({ entropyAudits: [...audits] }),
    getSecurity: async () => ({ sandboxes, tokens: [], events: [] }),
    getRecovery: async () => ({ jobs: [] }),
    createAudit
  });

  await automatic([]);
  await automatic([{ id: "SBX-1", status: "provisioned", projectId: "PRJ-1" }]);
  await automatic([{ id: "SBX-1", status: "destroyed", projectId: "PRJ-1" }]);

  assert.deepEqual(audits.map((audit) => audit.status), ["clean", "review-required", "clean"]);
  assert.equal(new Set(keys).size, 3);
});

test("Automatic Entropy hashes boundary references and rejects unknown boundary types", async () => {
  let storedInput;
  const dependencies = {
    getRun: async () => baseDetail(),
    getSecurity: async () => ({ sandboxes: [], tokens: [], events: [] }),
    getRecovery: async () => ({ jobs: [] }),
    createAudit: async (input) => {
      storedInput = input;
      return { audit: { id: "ENT-BOUNDARY", ...input }, created: true };
    }
  };
  await runAutomaticEntropyAudit("RUN-1", {
    ...dependencies,
    boundaryType: "completion",
    boundaryId: "private-request-key"
  });
  assert.match(storedInput.reason, /^automatic-inventory:completion:sha256:[a-f0-9]{64}:/);
  assert.doesNotMatch(storedInput.reason, /private-request-key/);
  await assert.rejects(
    runAutomaticEntropyAudit("RUN-1", {
      ...dependencies,
      boundaryType: "untrusted-boundary"
    }),
    /Unsupported Entropy Audit boundary type/
  );
});

test("Entropy cleanup replay does not repeat the resource lifecycle mutation", async () => {
  const audit = {
    id: "ENT-1",
    runId: "RUN-1",
    auditHash: `sha256:${"a".repeat(64)}`,
    findings: [{ resourceId: "JOB-1", category: "stale", recommendedAction: "cancel" }]
  };
  const receipt = {
    cleanupVersion: "entropy-cleanup-v1",
    auditId: "ENT-1",
    auditHash: audit.auditHash,
    runId: "RUN-1",
    resourceId: "JOB-1",
    category: "stale",
    action: "cancel",
    reason: "Cancel stale recovery work.",
    researcherConfirmed: true,
    authority: "bounded-resource-lifecycle"
  };
  const stableReceipt = Object.fromEntries(
    Object.entries(receipt).sort(([left], [right]) => left.localeCompare(right))
  );
  const cleanupHash = `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableReceipt)).digest("hex")}`;
  let cancelCount = 0;
  const result = await cleanupRunEntropy("RUN-1", {
    auditId: "ENT-1",
    resourceId: "JOB-1",
    action: "cancel",
    reason: "Cancel stale recovery work.",
    idempotencyKey: "cleanup-replay",
    researcherConfirmed: true
  }, {
    getRun: async () => baseDetail({ entropyAudits: [audit] }),
    getCleanupByIdempotencyKey: async () => ({
      id: "ECA-1",
      runId: "RUN-1",
      auditId: "ENT-1",
      cleanupHash
    }),
    cancelRecovery: async () => { cancelCount += 1; }
  });
  assert.equal(result.created, false);
  assert.equal(cancelCount, 0);
});

test("Avoidable Intervention creates candidate-only Context Delta lineage", async () => {
  let proposed;
  const result = await recordRunHumanIntervention("RUN-1", {
    interventionType: "corrected-source",
    reason: "Wrong Source selected.",
    avoidable: true,
    burdenLevel: 1,
    burdenMinutes: 3,
    harnessGap: "retrieval-routing",
    idempotencyKey: "int"
  }, {
    getRun: async () => ({
      run: { id: "RUN-1", projectId: "PRJ-1", programId: "PRG-1", status: "planned" }
    }),
    createIntervention: async (input) => ({
      intervention: { id: "INT-1", ...input },
      created: true
    }),
    proposeDelta: async (input) => {
      proposed = input;
      return { delta: { id: "CTXD-1", status: "candidate" } };
    },
    evaluateConflict: async () => ({ status: "clear" })
  });
  assert.equal(result.contextDelta.status, "candidate");
  assert.match(proposed.createdByReflectorId, /^sha256:/);
});
