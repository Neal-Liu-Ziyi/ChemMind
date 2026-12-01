import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(new URL("./bayesian_optimization.py", import.meta.url));
const INPUT_LIMIT = 8 * 1024 * 1024;
const OUTPUT_LIMIT = 16 * 1024 * 1024;
const TIMEOUT_MS = 120_000;

export class BayesianOptimizationError extends Error {
  constructor(message, code = "BAYESIAN_INPUT_INVALID", statusCode = 400) {
    super(message);
    this.name = "BayesianOptimizationError";
    this.code = code;
    this.statusCode = statusCode;
  }
}

function invalid(message) { throw new BayesianOptimizationError(message); }
function object(value) { return value !== null && typeof value === "object" && !Array.isArray(value); }
function text(value, context, max = 256) {
  if (typeof value !== "string" || !value.trim() || value.length > max) invalid(`${context} must be a nonblank string of at most ${max} characters`);
  return value.trim();
}
function number(value, context, low, high, integer = false, exclusiveLow = false) {
  if (typeof value !== "number" || !Number.isFinite(value)) invalid(`${context} must be a finite number`);
  if (integer && !Number.isInteger(value)) invalid(`${context} must be an integer`);
  if ((exclusiveLow ? value <= low : value < low) || value > high) invalid(`${context} is outside its allowed range`);
  return value;
}

/** Validate and normalize without launching Python or inspecting future outcomes. */
export function validateBayesianInput(input) {
  if (!object(input)) invalid("Input must be an object");
  if (!["recommend", "replay"].includes(input.mode)) invalid("mode must be recommend or replay");
  if (!Array.isArray(input.factors) || input.factors.length < 1 || input.factors.length > 16) invalid("Provide 1–16 factors");
  const names = new Set();
  const factors = input.factors.map((factor) => {
    if (!object(factor)) invalid("Each factor must be an object");
    const name = text(factor.name, "Factor name", 80);
    if (names.has(name)) invalid(`Duplicate factor name: ${name}`);
    names.add(name);
    if (!["categorical", "numeric"].includes(factor.type)) invalid(`Invalid factor type: ${name}`);
    return { name, type: factor.type };
  });
  const ids = new Set();
  function rows(key, maximum) {
    const source = input[key] === undefined ? [] : input[key];
    if (!Array.isArray(source) || source.length > maximum) invalid(`${key} must be an array of at most ${maximum} rows`);
    return source.map((row) => {
      if (!object(row)) invalid(`Each ${key} row must be an object`);
      const allowed = key === "observations" ? ["id", "values", "value"] : ["id", "values"];
      if (Object.keys(row).some((field) => !allowed.includes(field))) invalid(`${key} rows may contain only ${allowed.join(", ")}; candidate outcomes are forbidden`);
      const id = text(row.id, "Row id", 128);
      if (ids.has(id)) invalid(`Duplicate row id: ${id}`);
      ids.add(id);
      if (!object(row.values) || Object.keys(row.values).length !== names.size || [...names].some((name) => !Object.hasOwn(row.values, name))) invalid(`Row ${id} must supply exactly the declared factors`);
      const values = Object.fromEntries(factors.map(({ name, type }) => {
        const value = row.values[name];
        if (type === "numeric") return [name, number(value, `${id}.${name}`, -1e12, 1e12)];
        if (typeof value === "string") return [name, text(value, `${id}.${name}`)];
        if (typeof value === "boolean") return [name, value];
        return [name, number(value, `${id}.${name}`, -1e12, 1e12)];
      }));
      return key === "observations" ? { id, values, value: number(row.value, `${id}.value (percent)`, 0, 100) } : { id, values };
    });
  }
  const observations = rows("observations", input.mode === "replay" ? 64 : 256);
  const candidates = rows("candidates", 1024);
  if (observations.length < 2) invalid("At least two observations are required");
  if (input.mode === "replay" && candidates.length) invalid("Replay uses observations as the historical pool; candidates must be empty");
  const option = (key, fallback) => input[key] === undefined ? fallback : input[key];
  const normalized = {
    mode: input.mode, factors, observations, candidates,
    batchSize: number(option("batchSize", 1), "batchSize", 1, 8, true),
    initialSize: number(option("initialSize", 4), "initialSize", 1, 64, true),
    repeats: number(option("repeats", 100), "repeats", 1, 100, true),
    seed: number(option("seed", 0), "seed", 0, 2 ** 32 - 10100, true),
    noise: number(option("noise", 1e-6), "noise", 0, 1, false, true),
    lengthScale: number(option("lengthScale", 1), "lengthScale", 0, 1000, false, true),
    exploration: number(option("exploration", 0), "exploration (percent)", 0, 100)
  };
  if (input.budget !== undefined) normalized.budget = number(input.budget, "budget", 1, 64, true);
  if (input.mode === "replay") {
    if (normalized.initialSize > observations.length) invalid("initialSize exceeds the historical pool");
    normalized.budget ??= observations.length;
    if (normalized.budget < normalized.initialSize || normalized.budget > observations.length) invalid("Replay budget must be between initialSize and pool size");
    const combinations = observations.map((row) => JSON.stringify(factors.map(({ name }) => row.values[name])));
    if (new Set(combinations).size !== observations.length) invalid("Replay requires unique factor combinations; resolve duplicates explicitly without selecting the best yield");
  }
  return normalized;
}

/** Execute the shared, bounded numerical worker without shell interpolation. */
export async function runBayesianOptimization(input, { python = process.env.AUTO_R_PYTHON_EXECUTABLE || "python3", signal } = {}) {
  const normalized = validateBayesianInput(input);
  const payload = JSON.stringify(normalized);
  if (Buffer.byteLength(payload) > INPUT_LIMIT) invalid("Input exceeds 8 MiB");
  if (signal?.aborted) throw new BayesianOptimizationError("Bayesian optimization was cancelled", "ABORT_ERR", 499);
  return new Promise((resolve, reject) => {
    // The numerical worker needs neither application credentials nor Python
    // startup hooks. Isolated mode still uses this executable's own packages.
    const runtimeEnv = Object.fromEntries(["PATH", "SystemRoot", "SYSTEMROOT", "WINDIR", "LANG", "LC_ALL", "LC_CTYPE", "TZ", "TMPDIR", "TEMP", "TMP"]
      .filter((key) => process.env[key] !== undefined).map((key) => [key, process.env[key]]));
    const child = spawn(python, ["-I", "-B", SCRIPT], {
      stdio: ["pipe", "pipe", "pipe"],
      env: { ...runtimeEnv, OPENBLAS_NUM_THREADS: "1", OMP_NUM_THREADS: "1", MKL_NUM_THREADS: "1", VECLIB_MAXIMUM_THREADS: "1" }
    });
    let settled = false;
    let outputBytes = 0;
    let errorBytes = 0;
    const output = [];
    const errors = [];
    function finish(error, value) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
      if (error) reject(error); else resolve(value);
    }
    function stop(error) { child.kill("SIGKILL"); finish(error); }
    function abort() { stop(new BayesianOptimizationError("Bayesian optimization was cancelled", "ABORT_ERR", 499)); }
    const timer = setTimeout(() => stop(new BayesianOptimizationError("Bayesian optimization exceeded its two-minute computation limit", "BAYESIAN_TIMEOUT", 504)), TIMEOUT_MS);
    timer.unref();
    signal?.addEventListener("abort", abort, { once: true });
    child.on("error", (error) => finish(new BayesianOptimizationError(`Cannot start Bayesian optimization Python worker: ${error.message}`, "BAYESIAN_RUNTIME_UNAVAILABLE", 503)));
    child.stdin.on("error", () => {}); // Process exit/error is reported through the handlers below.
    child.stdout.on("data", (chunk) => {
      outputBytes += chunk.length;
      if (outputBytes > OUTPUT_LIMIT) stop(new BayesianOptimizationError("Bayesian optimization output exceeded 16 MiB", "BAYESIAN_OUTPUT_LIMIT", 500));
      else output.push(chunk);
    });
    child.stderr.on("data", (chunk) => {
      errorBytes += chunk.length;
      if (errorBytes <= 65536) errors.push(chunk);
    });
    child.on("close", (code) => {
      if (settled) return;
      let result;
      try { result = JSON.parse(Buffer.concat(output).toString("utf8")); }
      catch {
        const detail = Buffer.concat(errors).toString("utf8").trim().slice(-2000);
        finish(new BayesianOptimizationError(`Bayesian optimization worker returned no valid result${detail ? `: ${detail}` : ""}`, "BAYESIAN_RUNTIME_ERROR", 503));
        return;
      }
      if (result.error) {
        finish(new BayesianOptimizationError(result.error.message, result.error.code, result.error.code === "BAYESIAN_INPUT_INVALID" ? 400 : 500));
      } else if (code !== 0 || result.method !== "gp-ei-v1" || result.verification?.status !== "computed") {
        finish(new BayesianOptimizationError("Bayesian optimization worker failed to produce a verified computation result", "BAYESIAN_RUNTIME_ERROR", 500));
      } else finish(null, result);
    });
    child.stdin.end(payload);
  });
}
