import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import test from "node:test";

const root = new URL("../", import.meta.url);
const setup = fs.readFileSync(new URL("setup.sh", root), "utf8");
const installOcr = fs.readFileSync(new URL("install-paddleocr-worker.sh", root), "utf8");
const ocrWorker = fs.readFileSync(new URL("services/ocr-worker/worker.py", root), "utf8");
const verifyWorker = fs.readFileSync(new URL("scripts/verify-python-worker-sandbox.mjs", root), "utf8");
const workerAdapter = fs.readFileSync(new URL("apps/agent/src/python-worker-adapter.mjs", root), "utf8");
const webResearchCompose = fs.readFileSync(new URL("compose.web-research.yaml", root), "utf8");
const webResearchSettings = fs.readFileSync(new URL("config/searxng/settings.yml", root), "utf8");

test("Linux full setup uses only the approved shared runtime and verifies Bubblewrap isolation", () => {
  for (const script of ["setup.sh", "start.sh", "stop.sh", "install-paddleocr-worker.sh"]) {
    fs.accessSync(new URL(script, root), fs.constants.X_OK);
    const syntax = spawnSync("bash", ["-n", new URL(script, root).pathname], { encoding: "utf8" });
    assert.equal(syntax.status, 0, syntax.stderr);
  }
  assert.match(setup, /INSTALL_ROOT="\/opt\/auto-r"/);
  assert.match(setup, /require_command bwrap/);
  assert.match(setup, /PYTHON_ENV_MODE/);
  assert.match(setup, /python3 -m venv/);
  assert.match(setup, /python3-venv package is required/);
  assert.match(setup, /AUTO_R_PYTHON_EXECUTABLE/);
  assert.match(setup, /^npm run verify:worker$/m);
  assert.match(JSON.parse(fs.readFileSync(new URL("package.json", root))).scripts["verify:worker"], /verify-python-worker-sandbox\.mjs/);
  assert.match(installOcr, /\/opt\/auto-r\/\*/);
  assert.match(installOcr, /DEFAULT_PYTHON_BIN="\/usr\/bin\/python3"/);
  assert.match(ocrWorker, /"\/opt\/auto-r\/"/);
  assert.match(verifyWorker, /linux-bubblewrap/);
  assert.match(verifyWorker, /process\.env\.AUTO_R_PYTHON_EXECUTABLE \|\| DEFAULT_PYTHON_EXECUTABLE/);
  assert.match(workerAdapter, /export const DEFAULT_PYTHON_EXECUTABLE = process\.platform === "linux"/);
  assert.match(workerAdapter, /"\/usr\/bin\/python3"/);
  assert.match(verifyWorker, /\.bashrc/);
  assert.match(verifyWorker, /probe\.cwd === "\/sandbox\/scratch"/);
  assert.match(setup, /OLLAMA_EMBEDDING_MODEL" "qwen3-embedding:0\.6b"/);
  assert.match(setup, /OLLAMA_EMBEDDING_DIMENSIONS" "1024"/);
  assert.match(webResearchCompose, /WEB_RESEARCH_PORT:-8888/);
  for (const engine of ["arxiv", "crossref", "openalex", "pubmed"]) {
    assert.match(webResearchSettings, new RegExp(`- ${engine.replace(" ", "\\s")}`));
  }
  assert.doesNotMatch(webResearchSettings, /- semantic scholar/);
  assert.doesNotMatch(webResearchSettings, /use_default_settings:\s+true/);
});
