import {DEFAULT_PYTHON_EXECUTABLE} from '@auto-r/agent';
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { runBayesianOptimization, validateBayesianInput } from "../src/bayesian-optimization.mjs";

const python = process.env.AUTO_R_PYTHON_EXECUTABLE || DEFAULT_PYTHON_EXECUTABLE;
const run = (input, options = {}) => runBayesianOptimization(input, { python, ...options });
const factors = [{ name: "solvent", type: "categorical" }, { name: "catalyst", type: "categorical" }, { name: "temperature", type: "numeric" }];
const pool = [
  { id: "w1", values: { solvent: "A", catalyst: "X", temperature: 20 }, value: 12 },
  { id: "w2", values: { solvent: "A", catalyst: "X", temperature: 40 }, value: 38 },
  { id: "w3", values: { solvent: "A", catalyst: "Y", temperature: 20 }, value: 28 },
  { id: "w4", values: { solvent: "A", catalyst: "Y", temperature: 40 }, value: 65 },
  { id: "w5", values: { solvent: "B", catalyst: "X", temperature: 20 }, value: 18 },
  { id: "w6", values: { solvent: "B", catalyst: "X", temperature: 40 }, value: 51 },
  { id: "w7", values: { solvent: "B", catalyst: "Y", temperature: 20 }, value: 22 },
  { id: "w8", values: { solvent: "B", catalyst: "Y", temperature: 40 }, value: 81 }
];
const candidate = ({ id, values }) => ({ id, values });
function recommendation() {
  return { mode: "recommend", factors, observations: pool.slice(0, 4), candidates: pool.slice(4).map(candidate) };
}
function replay() {
  return { mode: "replay", factors, observations: pool, initialSize: 3, repeats: 5, seed: 7 };
}
function near(actual, expected, tolerance = 1e-9) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} differs from ${expected}`);
}

test("GP posterior and expected improvement match an independent scikit-learn oracle", async () => {
  const input = recommendation();
  const oracle = spawnSync(python, ["-c", `
import json, sys
import numpy as np
from scipy.special import ndtr
from sklearn.gaussian_process import GaussianProcessRegressor
from sklearn.gaussian_process.kernels import RBF
d=json.load(sys.stdin)
rows=d['observations']+d['candidates']
x=[]
for r in rows:
 v=r['values']
 x.append([int(v['solvent']==q) for q in ['A','B']]+[int(v['catalyst']==q) for q in ['X','Y']]+[(v['temperature']-20)/20])
x=np.array(x,dtype=float); y=np.array([r['value'] for r in d['observations']])
scale=y.std(); center=y.mean(); z=(y-center)/scale
gp=GaussianProcessRegressor(kernel=RBF(1.0, length_scale_bounds='fixed'),alpha=1e-6,optimizer=None,normalize_y=False)
gp.fit(x[:4],z)
mu,sd=gp.predict(x[4:],return_std=True)
delta=mu-z.max(); ratio=delta/sd
ei=(delta*ndtr(ratio)+sd*np.exp(-ratio*ratio/2)/np.sqrt(2*np.pi))*scale
i=int(ei.argmax())
print(json.dumps({'id':d['candidates'][i]['id'],'predictedMean':float(mu[i]*scale+center),'predictedStd':float(sd[i]*scale),'expectedImprovement':float(ei[i])}))
`], { input: JSON.stringify(input), encoding: "utf8", env: { ...process.env, OPENBLAS_NUM_THREADS: "1" } });
  assert.equal(oracle.status, 0, oracle.stderr);
  const expected = JSON.parse(oracle.stdout);
  const result = await run(input);
  const actual = result.recommendations[0];
  assert.equal(actual.id, expected.id);
  for (const field of ["predictedMean", "predictedStd", "expectedImprovement"]) near(actual[field], expected[field]);
  assert.equal(result.verification.scientificConclusion, "untested-recommendations");
  assert.match(result.inputHash, /^[a-f0-9]{64}$/);
});

test("strict inputs reject hidden candidate outcomes, missing factors, invalid yields, duplicate ids and replicate-pool ambiguity", () => {
  const invalid = [
    { ...recommendation(), candidates: [{ ...candidate(pool[4]), value: 18 }] },
    { ...recommendation(), candidates: [{ id: "x", values: { solvent: "A", catalyst: "Y" } }] },
    { ...recommendation(), observations: [{ ...pool[0], value: null }, pool[1]] },
    { ...recommendation(), observations: [{ ...pool[0], value: 101 }, pool[1]] },
    { ...recommendation(), observations: [{ ...pool[0], value: NaN }, pool[1]] },
    { ...recommendation(), observations: [pool[0], pool[0]] },
    { ...recommendation(), candidates: [{ ...candidate(pool[4]), values: { ...pool[4].values, solvent: " " } }] },
    { ...replay(), observations: [...pool, { ...pool[0], id: "repeat", value: 99 }] },
    { ...replay(), initialSize: 9 },
    { ...replay(), budget: 2 },
    { ...replay(), repeats: 101 },
    { ...recommendation(), candidates: null },
    { ...recommendation(), noise: null },
    { ...recommendation(), noise: 0 },
    { ...recommendation(), lengthScale: 0 }
  ];
  for (const input of invalid) assert.throws(() => validateBayesianInput(input), { code: "BAYESIAN_INPUT_INVALID", statusCode: 400 });
});

test("recommendation excludes observed and repeated combinations and conditions a finite batch on mean fantasies", async () => {
  const input = { ...recommendation(), batchSize: 8 };
  input.candidates = [...input.candidates, { ...candidate(pool[0]), id: "already" }, { ...candidate(pool[4]), id: "duplicate" }];
  const result = await run(input);
  assert.equal(result.recommendations.length, 4);
  assert.equal(new Set(result.recommendations.map((row) => row.id)).size, 4);
  assert.deepEqual(result.recommendations.map((row) => row.rank), [1, 2, 3, 4]);
  assert.deepEqual(result.excluded, [
    { id: "already", reason: "already-observed-combination" },
    { id: "duplicate", reason: "duplicate-candidate-combination" }
  ]);
  assert.equal(result.settings.batchStrategy, "sequential-kriging-believer");
  assert.equal(result.settings.batchNormalization, "frozen-actual-observations");
  for (const row of result.recommendations) {
    assert.ok(Number.isFinite(row.predictedMean));
    assert.ok(row.predictedStd > 0);
    assert.ok(row.expectedImprovement >= 0);
  }
  const first = await run(recommendation());
  assert.deepEqual(result.recommendations[0], first.recommendations[0]);
});

test("replay shares NumPy-seeded initializations, reveals each outcome once, preserves input scan order and reproduces exactly", async () => {
  const input = replay();
  const first = await run(input);
  const second = await run(input);
  assert.deepEqual(first, second);
  const expected = spawnSync(python, ["-c", "import numpy as np,json;print(json.dumps(np.random.default_rng(7).choice(8,3,replace=False).tolist()))"], { encoding: "utf8" });
  assert.equal(expected.status, 0, expected.stderr);
  const initial = JSON.parse(expected.stdout).map((index) => pool[index].id);
  const methods = ["gp-ei", "random", "fixed-ascending", "fixed-descending"];
  for (const method of methods) {
    const trace = first.replay.traces.filter((row) => row.seed === 7 && row.method === method);
    assert.deepEqual(trace.slice(0, 3).map((row) => row.id), initial);
    assert.equal(new Set(trace.map((row) => row.id)).size, pool.length);
    let best = -Infinity;
    for (const row of trace) {
      assert.equal(row.value, pool.find((item) => item.id === row.id).value);
      best = Math.max(best, row.value);
      assert.equal(row.best, best);
    }
    if (method.startsWith("fixed")) {
      const remaining = pool.filter((row) => !initial.includes(row.id)).map((row) => row.id);
      if (method === "fixed-descending") remaining.reverse();
      assert.deepEqual(trace.slice(3).map((row) => row.id), remaining);
    }
  }
  assert.equal(first.replay.traces.length, 5 * 4 * 8);
  assert.equal(first.replay.curves.length, 4 * 8);
  assert.equal(first.verification.scientificConclusion, "retrospective-replay");
  assert.ok(first.replay.summary.every((row) => row.queriesToBest && row.censoredCount === 0));
});

test("unrevealed historical response cannot affect selections before that row is queried", async () => {
  const input = { ...replay(), repeats: 1 };
  const original = await run(input);
  const gpTrace = original.replay.traces.filter((row) => row.method === "gp-ei");
  const changedId = gpTrace.at(-1).id;
  const changed = await run({ ...input, observations: pool.map((row) => row.id === changedId ? { ...row, value: 99 } : row) });
  for (const method of ["gp-ei", "random", "fixed-ascending", "fixed-descending"]) {
    const before = original.replay.traces.filter((row) => row.method === method);
    const after = changed.replay.traces.filter((row) => row.method === method);
    const stop = before.findIndex((row) => row.id === changedId);
    assert.deepEqual(after.slice(0, stop + 1).map((row) => row.id), before.slice(0, stop + 1).map((row) => row.id));
  }
  assert.notEqual(original.inputHash, changed.inputHash);
});

test("truncated replay never reports success-only query medians as uncensored estimates", async () => {
  const result = await run({ ...replay(), budget: 3 });
  assert.ok(result.replay.summary.some((row) => row.censoredCount > 0));
  for (const row of result.replay.summary) {
    if (row.censoredCount) assert.equal(row.queriesToBest, null);
    assert.equal(row.reachedBestCount + row.censoredCount, row.runs);
  }
});

test("constant observed yields and repeated measurements stay finite; exhausted design produces no fabricated suggestion", async () => {
  const equal = await run({ ...recommendation(), observations: pool.slice(0, 4).map((row) => ({ ...row, value: 0 })) });
  assert.ok(Number.isFinite(equal.recommendations[0].expectedImprovement));
  const repeated = await run({ ...recommendation(), observations: [pool[0], { ...pool[0], id: "replicate", value: 18 }] });
  assert.ok(Number.isFinite(repeated.recommendations[0].predictedMean));
  const exhausted = await run({ ...recommendation(), candidates: [] });
  assert.deepEqual(exhausted.recommendations, []);
});

test("worker reports absent runtime and respects cancellation", async () => {
  await assert.rejects(() => run(recommendation(), { python: "/missing/chemmind-python" }), { code: "BAYESIAN_RUNTIME_UNAVAILABLE" });
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(() => run(recommendation(), { signal: controller.signal }), { code: "ABORT_ERR" });
});
