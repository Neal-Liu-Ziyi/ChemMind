"""Finite-design GP–EI selection; the replay oracle never enters the policy.

JSON is read from stdin and returned on stdout. This module deliberately has no
platform/database dependencies and does not read or write experimental files.
"""
from __future__ import annotations

import hashlib
import json
import math
import sys

import numpy as np
import scipy
from scipy.linalg import cho_factor, cho_solve
from scipy.special import ndtr


class InputError(ValueError):
    pass


def fail(message):
    raise InputError(message)


def number(value, label, low, high, *, integer=False, exclusive_low=False):
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
        fail(f"{label} must be a finite number")
    if integer and int(value) != value:
        fail(f"{label} must be an integer")
    if (value <= low if exclusive_low else value < low) or value > high:
        fail(f"{label} is outside its allowed range")
    return int(value) if integer else value


def label(value, context, maximum=256):
    if not isinstance(value, str) or not value.strip() or len(value) > maximum:
        fail(f"{context} must be a nonblank string of at most {maximum} characters")
    return value.strip()


def normalize_input(raw):
    if not isinstance(raw, dict):
        fail("Input must be an object")
    mode = raw.get("mode")
    if mode not in ("recommend", "replay"):
        fail("mode must be recommend or replay")
    factors = raw.get("factors")
    if not isinstance(factors, list) or not 1 <= len(factors) <= 16:
        fail("Provide 1–16 factors")
    names, normalized_factors = set(), []
    for factor in factors:
        if not isinstance(factor, dict):
            fail("Each factor must be an object")
        name = label(factor.get("name"), "Factor name", 80)
        if name in names:
            fail(f"Duplicate factor name: {name}")
        names.add(name)
        kind = factor.get("type")
        if kind not in ("categorical", "numeric"):
            fail(f"Invalid factor type: {name}")
        normalized_factors.append({"name": name, "type": kind})
    ids = set()

    def rows(key, maximum):
        source = raw.get(key, [])
        if not isinstance(source, list) or len(source) > maximum:
            fail(f"{key} must be an array of at most {maximum} rows")
        result = []
        for row in source:
            if not isinstance(row, dict):
                fail(f"Each {key} row must be an object")
            allowed = {"id", "values", "value"} if key == "observations" else {"id", "values"}
            if set(row) - allowed:
                fail(f"{key} rows may contain only {', '.join(sorted(allowed))}; candidate outcomes are forbidden")
            identity = label(row.get("id"), "Row id", 128)
            if identity in ids:
                fail(f"Duplicate row id: {identity}")
            ids.add(identity)
            values = row.get("values")
            if not isinstance(values, dict) or set(values) != names:
                fail(f"Row {identity} must supply exactly the declared factors")
            clean = {}
            for factor in normalized_factors:
                name, kind = factor["name"], factor["type"]
                value = values[name]
                if kind == "numeric":
                    clean[name] = number(value, f"{identity}.{name}", -1e12, 1e12)
                elif isinstance(value, str):
                    clean[name] = label(value, f"{identity}.{name}")
                elif isinstance(value, bool):
                    clean[name] = value
                else:
                    clean[name] = number(value, f"{identity}.{name}", -1e12, 1e12)
            item = {"id": identity, "values": clean}
            if key == "observations":
                item["value"] = number(row.get("value"), f"{identity}.value (percent)", 0, 100)
            result.append(item)
        return result

    observations = rows("observations", 64 if mode == "replay" else 256)
    candidates = rows("candidates", 1024)
    if len(observations) < 2:
        fail("At least two observations are required")
    if mode == "replay" and candidates:
        fail("Replay uses observations as the historical pool; candidates must be empty")
    normalized = {
        "mode": mode, "factors": normalized_factors,
        "observations": observations, "candidates": candidates,
        "batchSize": number(raw.get("batchSize", 1), "batchSize", 1, 8, integer=True),
        "initialSize": number(raw.get("initialSize", 4), "initialSize", 1, 64, integer=True),
        "repeats": number(raw.get("repeats", 100), "repeats", 1, 100, integer=True),
        "seed": number(raw.get("seed", 0), "seed", 0, 2**32 - 10100, integer=True),
        "noise": number(raw.get("noise", 1e-6), "noise", 0, 1, exclusive_low=True),
        "lengthScale": number(raw.get("lengthScale", 1), "lengthScale", 0, 1000, exclusive_low=True),
        "exploration": number(raw.get("exploration", 0), "exploration (percent)", 0, 100),
    }
    if "budget" in raw:
        normalized["budget"] = number(raw["budget"], "budget", 1, 64, integer=True)
    if mode == "replay":
        n = len(observations)
        if normalized["initialSize"] > n:
            fail("initialSize exceeds the historical pool")
        normalized.setdefault("budget", n)
        if not normalized["initialSize"] <= normalized["budget"] <= n:
            fail("Replay budget must be between initialSize and pool size")
        keys = [combination(row, normalized_factors) for row in observations]
        if len(set(keys)) != len(keys):
            fail("Replay requires unique factor combinations; resolve duplicates explicitly without selecting the best yield")
    return normalized


def scalar_key(value):
    # JSON types are distinct: the category 1 is not the category "1" or true.
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        value = float(value) or 0.0
    return json.dumps(value, sort_keys=True, ensure_ascii=False, separators=(",", ":"))


def combination(row, factors):
    return tuple(scalar_key(row["values"][factor["name"]]) for factor in factors)


def encode(rows, factors):
    columns, encoding = [], []
    for factor in factors:
        name = factor["name"]
        values = [row["values"][name] for row in rows]
        if factor["type"] == "numeric":
            low, high = min(values), max(values)
            scale = high - low or 1
            columns.append([(value - low) / scale for value in values])
            encoding.append({**factor, "minimum": low, "maximum": high})
        else:
            levels = sorted({scalar_key(value) for value in values})
            keys = [scalar_key(value) for value in values]
            # Store category indices, then compute the exact one-hot distance
            # factorwise. Materializing a (rows, rows, one-hot dimensions)
            # tensor would allow a large categorical design to exhaust memory.
            indices = {level: index for index, level in enumerate(levels)}
            columns.append([indices[value] for value in keys])
            encoding.append({**factor, "levels": [json.loads(level) for level in levels]})
    return np.array(columns, dtype=float).T, encoding


def kernel_matrix(features, length_scale, factors):
    distances = np.zeros((len(features), len(features)), dtype=float)
    for column, factor in enumerate(factors):
        values = features[:, column]
        if factor["type"] == "categorical":
            distances += 2 * (values[:, None] != values[None, :])
        else:
            distances += (values[:, None] - values[None, :]) ** 2
    with np.errstate(over="ignore", divide="ignore", invalid="ignore"):
        exponent = -0.5 * distances / length_scale / length_scale
        # Even under extreme but finite length scales, equal designs have k=1.
        exponent[distances == 0] = 0
        return np.exp(exponent)


def posterior(kernel, observed, targets, candidates, noise):
    factor = cho_factor(kernel[np.ix_(observed, observed)] + noise * np.eye(len(observed)))
    cross = kernel[np.ix_(candidates, observed)]
    means = cross @ cho_solve(factor, targets)
    variances = np.maximum(1 - np.sum(cross * cho_solve(factor, cross.T).T, axis=1), 1e-12)
    return means, np.sqrt(variances)


def expected_improvement(means, deviations, incumbent, exploration):
    improvement = means - incumbent - exploration
    z = improvement / deviations
    # Negative-roundoff cancellation in extreme tails must not create negative EI.
    return np.maximum(improvement * ndtr(z) + deviations * np.exp(-0.5 * z*z) / np.sqrt(2*np.pi), 0)


def choose(kernel, observed, values, candidates, settings):
    center = float(np.mean(values))
    scale = max(float(np.std(values)), 1e-8)
    targets = (np.asarray(values) - center) / scale
    means, deviations = posterior(kernel, observed, targets, candidates, settings["noise"])
    ei = expected_improvement(means, deviations, max(targets), settings["exploration"] / scale)
    return int(candidates[int(np.argmax(ei))])


def recommend(data, kernel):
    observations, candidates, factors = data["observations"], data["candidates"], data["factors"]
    seen_observed = {combination(row, factors) for row in observations}
    seen_candidates, available, excluded = set(), [], []
    for index, row in enumerate(candidates, len(observations)):
        key = combination(row, factors)
        if key in seen_observed:
            excluded.append({"id": row["id"], "reason": "already-observed-combination"})
        elif key in seen_candidates:
            excluded.append({"id": row["id"], "reason": "duplicate-candidate-combination"})
        else:
            available.append(index)
            seen_candidates.add(key)
    observed = list(range(len(observations)))
    values = np.array([row["value"] for row in observations])
    center, scale = float(np.mean(values)), max(float(np.std(values)), 1e-8)
    targets = ((values - center) / scale).tolist()
    incumbent = max(targets)
    recommendations = []
    all_rows = observations + candidates
    for rank in range(min(data["batchSize"], len(available))):
        means, deviations = posterior(kernel, observed, targets, available, data["noise"])
        ei = expected_improvement(means, deviations, incumbent, data["exploration"] / scale)
        selected = int(np.argmax(ei))
        index = available.pop(selected)
        recommendations.append({
            "id": all_rows[index]["id"], "values": all_rows[index]["values"], "rank": rank + 1,
            "predictedMean": float(means[selected] * scale + center),
            "predictedStd": float(deviations[selected] * scale),
            "expectedImprovement": float(ei[selected] * scale),
        })
        observed.append(index)
        targets.append(float(means[selected]))
    return recommendations, excluded


def describe(values):
    q25, median, q75 = np.quantile(values, [.25, .5, .75])
    return {"median": float(median), "q25": float(q25), "q75": float(q75),
            "min": float(min(values)), "max": float(max(values))}


def replay(data, kernel):
    rows = data["observations"]
    outcomes = np.array([row["value"] for row in rows])
    maximum = float(max(outcomes))
    n, budget = len(rows), data["budget"]
    methods = ("gp-ei", "random", "fixed-ascending", "fixed-descending")
    traces, curves, summary = [], [], []
    method_curves = {method: [] for method in methods}
    method_hits = {method: [] for method in methods}
    for seed in range(data["seed"], data["seed"] + data["repeats"]):
        initial = np.random.default_rng(seed).choice(n, data["initialSize"], replace=False).tolist()
        for method in methods:
            observed, values, bests = [], [], []
            rng = np.random.default_rng(10000 + seed)
            hit = None
            for step in range(budget):
                available = [i for i in range(n) if i not in observed]
                if step < len(initial):
                    index = initial[step]
                elif method == "gp-ei":
                    # Only already-revealed values cross this policy boundary.
                    index = choose(kernel, observed, values, available, data)
                elif method == "random":
                    index = int(rng.choice(available))
                else:
                    index = available[0] if method == "fixed-ascending" else available[-1]
                observed.append(index)
                values.append(float(outcomes[index]))
                best = max(values)
                bests.append(best)
                if hit is None and best == maximum:
                    hit = step + 1
                traces.append({"seed": seed, "method": method, "query": step + 1,
                               "id": rows[index]["id"], "value": values[-1], "best": best,
                               "phase": "initialization" if step < len(initial) else "selection"})
            method_curves[method].append(bests)
            method_hits[method].append(hit)
    for method in methods:
        hits = method_hits[method]
        reached = [value for value in hits if value is not None]
        summary.append({"method": method, "runs": data["repeats"], "reachedBestCount": len(reached),
                        "censoredCount": len(hits) - len(reached),
                        "queriesToBest": describe(reached) if len(reached) == len(hits) else None,
                        "bestAtBudget": describe([curve[-1] for curve in method_curves[method]])})
        for query, values in enumerate(np.array(method_curves[method]).T, 1):
            stats = describe(values)
            curves.append({"method": method, "query": query,
                           **{key: stats[key] for key in ("median", "q25", "q75")}})
    return {"traces": traces, "summary": summary, "curves": curves, "maximumRecordedValue": maximum}


def run(raw):
    data = normalize_input(raw)
    rows = data["observations"] + data["candidates"]
    features, encoding = encode(rows, data["factors"])
    kernel = kernel_matrix(features, data["lengthScale"], data["factors"])
    settings = {key: data[key] for key in ("batchSize", "initialSize", "repeats", "seed", "noise", "lengthScale", "exploration")}
    if "budget" in data:
        settings["budget"] = data["budget"]
    settings.update({
        "objective": "maximize", "responseUnit": "percent", "explorationUnit": "percentage-points",
        "kernel": "fixed-rbf", "encoding": encoding, "numericScaling": "full-design-feature-range",
        "standardization": "observed-values-only-population-standard-deviation",
        "standardDeviationFloor": 1e-8, "posteriorVarianceFloor": 1e-12,
        "tieBreaking": "first-in-input-order", "uncertainty": "latent-posterior-standard-deviation",
        "batchStrategy": "sequential-kriging-believer", "batchIncumbent": "best-actual-observation",
        "batchNormalization": "frozen-actual-observations", "randomGenerator": "numpy-default_rng",
        "randomPolicySeedOffset": 10000, "numpyVersion": np.__version__, "scipyVersion": scipy.__version__,
        "observationCount": len(data["observations"]), "candidateCount": len(data["candidates"]),
    })
    digest = hashlib.sha256(json.dumps(data, sort_keys=True, ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode()).hexdigest()
    result = {"method": "gp-ei-v1", "mode": data["mode"], "settings": settings, "inputHash": digest,
              "recommendations": [], "excluded": [], "verification": {"status": "computed",
              "scientificConclusion": "retrospective-replay" if data["mode"] == "replay" else "untested-recommendations"}}
    if data["mode"] == "recommend":
        result["recommendations"], result["excluded"] = recommend(data, kernel)
    else:
        result["replay"] = replay(data, kernel)
    return result


def main():
    try:
        payload = sys.stdin.buffer.read(8 * 1024 * 1024 + 1)
        if len(payload) > 8 * 1024 * 1024:
            fail("Input exceeds 8 MiB")
        data = json.loads(payload)
        result = run(data)
        print(json.dumps(result, ensure_ascii=False, separators=(",", ":"), allow_nan=False))
    except (InputError, ValueError, KeyError, TypeError) as error:
        print(json.dumps({"error": {"code": "BAYESIAN_INPUT_INVALID", "message": str(error)}}))
        return 2
    except np.linalg.LinAlgError:
        print(json.dumps({"error": {"code": "BAYESIAN_NUMERICAL_ERROR", "message": "Gaussian process covariance could not be factorized; check factor settings and noise"}}))
        return 3
    return 0


if __name__ == "__main__":
    sys.exit(main())
