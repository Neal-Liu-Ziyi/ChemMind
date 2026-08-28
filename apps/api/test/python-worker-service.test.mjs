import assert from "node:assert/strict";
import test from "node:test";
import { getPythonWorkerStatus } from "../src/services/python-worker-service.mjs";

test("Python Worker status is fail-closed until isolated transport is connected", async () => {
  const previous = process.env.AUTO_R_ENABLE_PYTHON_WORKERS;
  delete process.env.AUTO_R_ENABLE_PYTHON_WORKERS;
  try {
    const status = await getPythonWorkerStatus();
    assert.equal(status.enabled, false);
    assert.equal(status.ready, false);
    assert.equal(status.isolationVerified, false);
    assert.equal(status.controlPlane, "node-harness");
    assert.equal(status.transportConnected, true);
    assert.equal(status.invocationLedgerConnected, true);
    assert.equal(status.databaseWriteAuthority, false);
    assert.equal(status.networkAuthority, false);
    assert.equal(status.formalRecordAuthority, false);
  } finally {
    if (previous == null) delete process.env.AUTO_R_ENABLE_PYTHON_WORKERS;
    else process.env.AUTO_R_ENABLE_PYTHON_WORKERS = previous;
  }
});
