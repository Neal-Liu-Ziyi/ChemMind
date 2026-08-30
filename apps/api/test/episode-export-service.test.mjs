import assert from "node:assert/strict";
import crypto from "node:crypto";
import { mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  createEpisodeFileExport,
  readEpisodeExportFile
} from "../src/services/episode-export-service.mjs";

const sha = (value) => `sha256:${crypto.createHash("sha256").update(value).digest("hex")}`;

test("Episode export atomically materializes verified files without exposing storage refs", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "auto-r-episode-export-"));
  const fileContent = "{\"runId\":\"RUN-1\"}\n";
  const exported = {
    exportVersion: "episode-file-export-v1",
    fileManifest: [{
      filename: "task-and-brief.json",
      mediaType: "application/json",
      bytes: Buffer.byteLength(fileContent),
      sha256: sha(fileContent),
      recordCount: 1
    }],
    totalBytes: Buffer.byteLength(fileContent),
    bundleHash: `sha256:${"b".repeat(64)}`,
    files: {
      "task-and-brief.json": fileContent,
      "episode-export-manifest.json": JSON.stringify({
        bundleHash: `sha256:${"b".repeat(64)}`,
        episodeManifestHash: `sha256:${"a".repeat(64)}`
      })
    }
  };
  let stored;
  try {
    const result = await createEpisodeFileExport("EPI-1", {
      reason: "Offline replay review.",
      idempotencyKey: "export-once",
      researcherConfirmed: true
    }, {
      exportRoot: root,
      getEpisode: async () => ({
        id: "EPI-1",
        runId: "RUN-1",
        projectId: "PRJ-1",
        manifestHash: `sha256:${"a".repeat(64)}`
      }),
      getRun: async () => ({ run: { id: "RUN-1" } }),
      getSecurity: async () => ({ sandboxes: [], tokens: [] }),
      getEnvironmentObservations: async () => [],
      buildExport: () => exported,
      getExisting: async () => null,
      getByBundle: async () => null,
      createRecord: async (input) => {
        stored = { ...input, sequence: 1, researcherConfirmed: true, createdBy: "researcher" };
        return { exportRecord: stored, created: true };
      }
    });
    assert.equal(result.created, true);
    assert.equal(Object.hasOwn(result.exportRecord, "storageRef"), false);
    assert.equal(Object.hasOwn(result.exportRecord, "idempotencyKey"), false);

    const replayedByBundle = await createEpisodeFileExport("EPI-1", {
      reason: "Same immutable content under a new request.",
      idempotencyKey: "export-same-bundle",
      researcherConfirmed: true
    }, {
      exportRoot: root,
      getEpisode: async () => ({
        id: "EPI-1",
        runId: "RUN-1",
        projectId: "PRJ-1",
        manifestHash: `sha256:${"a".repeat(64)}`
      }),
      getRun: async () => ({ run: { id: "RUN-1" } }),
      getSecurity: async () => ({ sandboxes: [], tokens: [] }),
      getEnvironmentObservations: async () => [],
      buildExport: () => exported,
      getExisting: async () => null,
      getByBundle: async () => stored,
      createRecord: async () => { throw new Error("Duplicate bundle must not insert"); }
    });
    assert.equal(replayedByBundle.created, false);
    assert.equal(replayedByBundle.exportRecord.id, stored.id);

    const downloaded = await readEpisodeExportFile(stored.id, "task-and-brief.json", {
      exportRoot: root,
      getExport: async () => stored
    });
    assert.equal(downloaded.contents.toString("utf8"), fileContent);

    await writeFile(path.join(root, stored.storageRef, "task-and-brief.json"), "tampered\n");
    await assert.rejects(
      readEpisodeExportFile(stored.id, "task-and-brief.json", {
        exportRoot: root,
        getExport: async () => stored
      }),
      /integrity verification/
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("Episode export requires researcher confirmation", async () => {
  await assert.rejects(
    createEpisodeFileExport("EPI-1", {
      reason: "Unconfirmed export.",
      idempotencyKey: "not-confirmed",
      researcherConfirmed: false
    }),
    /Researcher confirmation/
  );
});

test("Episode export rejects a symlinked managed Run directory", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "auto-r-episode-symlink-"));
  const outside = await mkdtemp(path.join(os.tmpdir(), "auto-r-episode-outside-"));
  try {
    await symlink(outside, path.join(root, "RUN-1"));
    await assert.rejects(
      createEpisodeFileExport("EPI-1", {
        reason: "Must not follow symlinks.",
        idempotencyKey: "symlink-block",
        researcherConfirmed: true
      }, {
        exportRoot: root,
        getEpisode: async () => ({
          id: "EPI-1",
          runId: "RUN-1",
          projectId: "PRJ-1",
          manifestHash: `sha256:${"a".repeat(64)}`
        }),
        getRun: async () => ({ run: { id: "RUN-1" } }),
        getSecurity: async () => ({ sandboxes: [], tokens: [] }),
        getEnvironmentObservations: async () => [],
        buildExport: () => ({
          exportVersion: "episode-file-export-v1",
          fileManifest: [],
          totalBytes: 0,
          bundleHash: `sha256:${"b".repeat(64)}`,
          files: { "episode-export-manifest.json": "{}\n" }
        }),
        getExisting: async () => null,
        getByBundle: async () => null
      }),
      /real directory/
    );
  } finally {
    await rm(root, { recursive: true, force: true });
    await rm(outside, { recursive: true, force: true });
  }
});
