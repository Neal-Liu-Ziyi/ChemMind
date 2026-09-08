import assert from "node:assert/strict";
import test from "node:test";
import pg from "pg";
import sharp from "sharp";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

test(
  "chat project, file scope, durable jobs, cancellation and source preview survive reload",
  { skip: process.env.RUN_CHAT_DATABASE_TESTS !== "1" },
  async (t) => {
    const dbName = `auto_r_chat_test_${Date.now()}`;
    const admin = new pg.Pool({
      connectionString:
        process.env.TEST_DATABASE_SERVER_URL ||
        "postgresql://auto_r:auto_r_local@127.0.0.1:54329/postgres",
    });
    await admin.query(`CREATE DATABASE ${dbName}`);
    const temp = await mkdtemp(path.join(os.tmpdir(), "auto-r-chat-test-"));
    process.env.DATABASE_URL = `postgresql://auto_r:auto_r_local@127.0.0.1:54329/${dbName}`;
    process.env.AUTO_R_UPLOADS_ROOT = temp;
    const db = await import("../apps/api/src/repositories/database.mjs");
    t.after(async () => {
      await db.closeDatabase();
      await admin.query(`DROP DATABASE ${dbName} WITH (FORCE)`);
      await admin.end();
      await rm(temp, { recursive: true, force: true });
    });
    const research =
      await import("../apps/api/src/services/research-service.mjs");
    const repository =
      await import("../apps/api/src/repositories/research-state-repository.mjs");
    await repository.initializeResearchRepository();
    const store =
      await import("../apps/api/src/repositories/research-chat-repository.mjs");
    const chat =
      await import("../apps/api/src/services/research-chat-service.mjs");
    const files =
      await import("../apps/api/src/services/research-chat-files-service.mjs");
    const p1 = (
      await research.createResearchProject({ name: "Chat integration one" })
    ).project;
    const p2 = (
      await research.createResearchProject({ name: "Chat integration two" })
    ).project;
    const png = await sharp({
      create: { width: 20, height: 20, channels: 3, background: "#ff2222" },
    })
      .png()
      .toBuffer();
    const file = await files.uploadChatFile(
      p1.id,
      "../../../scheme.png",
      "image/png",
      png,
    );
    assert.equal(file.filename, "scheme.png");
    assert.ok((await files.readChatFile(p1.id, file.id, true)).contents.length);
    await assert.rejects(files.readChatFile(p2.id, file.id), /not found/);
    const payload = {
      requestKey: "chat-int-1",
      message: "Describe the image",
      attachmentIds: [file.id],
      onlineAllowed: false,
    };
    const queued = await chat.submitChatMessage(p1.id, payload);
    assert.equal((await chat.submitChatMessage(p1.id, payload)).id, queued.id);
    await assert.rejects(
      chat.submitChatMessage(p1.id, { ...payload, message: "Changed request" }),
      /conflicts/,
    );
    await assert.rejects(
      chat.submitChatMessage(p2.id, {
        ...payload,
        requestKey: "bad-cross-project",
      }),
      /attachment/,
    );
    const claimed = await store.claimChatJob();
    assert.equal(claimed.id, queued.id);
    assert.equal(claimed.state, "running");
    await store.updateChatProgress(claimed, "writing", { pages: 1 });
    assert.equal((await chat.getChatState(p1.id)).jobs[0].phase, "writing");
    await store.finishChatJob(
      { ...claimed, leaseToken: "stale" },
      { answer: "Wrong worker" },
    );
    assert.equal((await chat.getChatState(p1.id)).jobs[0].state, "running");
    await store.finishChatJob(claimed, {
      answer: "Red image",
      researchNotes: "Uploaded a red diagram.",
      citations: [],
      kind: "answer",
    });
    assert.equal(
      (await chat.getChatState(p1.id)).researchNotes,
      "Uploaded a red diagram.",
    );
    const next = await chat.submitChatMessage(p1.id, {
      ...payload,
      requestKey: "cancel-test",
    });
    await store.controlChatJob(p1.id, next.id, "cancel");
    assert.equal((await store.listChatJobs(p1.id)).at(-1).state, "cancelled");
    await store.controlChatJob(p1.id, next.id, "retry");
    const second = await store.claimChatJob();
    await store.controlChatJob(p1.id, next.id, "cancel");
    assert.equal(
      await store.heartbeatChatJob(second.id, second.leaseToken),
      false,
    );
    await store.finishChatJob(second, { answer: "Should not publish" });
    assert.equal((await store.listChatJobs(p1.id)).at(-1).result, null);
    const recovery = await chat.submitChatMessage(p1.id, {
      ...payload,
      requestKey: "restart-test",
    });
    const old = await store.claimChatJob();
    await db.query(
      "UPDATE research_chat_jobs SET lease_until=NOW()-INTERVAL '1 second' WHERE id=$1",
      [recovery.id],
    );
    const renewed = await store.claimChatJob();
    assert.notEqual(renewed.leaseToken, old.leaseToken);
    assert.equal(renewed.id, old.id);
    await store.finishChatJob(renewed, { answer: "Recovered" });
    const newSession = await store.createChatSession(p1.id);
    const separate = await chat.submitChatMessage(p1.id, {
      ...payload,
      requestKey: "separate-session",
      sessionId: newSession.id,
      message: "New conversation only",
    });
    assert.equal(
      (await chat.getChatState(p1.id, newSession.id)).jobs.length,
      1,
    );
    assert.equal(
      (await chat.getChatState(p1.id, queued.sessionId)).jobs.some(
        (j) => j.id === separate.id,
      ),
      false,
    );
    assert.equal(
      (await store.listChatSessions(p2.id)).some((s) => s.id === newSession.id),
      false,
    );
    await assert.rejects(chat.getChatState(p2.id, newSession.id), /not found/);
    await assert.rejects(
      chat.submitChatMessage(p2.id, {
        message: "Wrong project",
        requestKey: "wrong-session",
        sessionId: newSession.id,
      }),
      /not found/,
    );
    await store.archiveChatFile(p1.id, file.id);
    assert.equal((await store.listChatFiles(p1.id)).length, 0);
    assert.ok((await files.readChatFile(p1.id, file.id, true)).contents.length);
  },
);
