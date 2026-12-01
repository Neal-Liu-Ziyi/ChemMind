# Bayesian condition optimization

Use `optimization_recommend` for unmeasured conditions and `optimization_replay` for evaluation on archived measurements. Both use the platform's fixed-RBF Gaussian process and expected improvement, packaged as local numerical tools. Discover their complete argument schemas with `chemmind-tools describe --tool NAME`. MCP hosts enable them with `--optimization`.

The tools require an existing Python runtime with NumPy and SciPy. Set `AUTO_R_PYTHON_EXECUTABLE` to its executable; otherwise the standalone tools use `python3`. Do not create a separate environment if the user's project already specifies one. The web platform supplies its configured shared runtime. Neither operation calls a model provider.

## Prepare a condition cohort

Keep one fixed substrate set, source cohort and yield measurement method. Preserve experiment IDs, source locations, original yields and unit conversions in the local research records. Resolve units from documented source conventions, never from whether a number is below one. Exclude uncertain or missing responses and document exclusions. Do not treat missing reagents as absence, copy conditions from adjacent rows, collapse differing measurements to the highest yield, or count duplicate document rows as independent experiments.

Declare factors as `[{"name":"solvent","type":"categorical"}, ...]`, with numeric factors marked `numeric`. Include varying recorded conditions that affect comparability. Each observation is `{"id":"experiment-1","values":{"solvent":"DCE",...},"value":42}`; responses are percentages from 0 to 100. Candidate objects contain only `id` and `values`, with exactly the same factor names and no response. Numeric features are scaled using the supplied design's feature range. Category names are case-sensitive; only normalize aliases when supported by the source.

## Recommend and update

Pass measured `observations`, an explicitly defined untested `candidates` list and optional `batchSize` (1–8) to `optimization_recommend`. The tool excludes already measured feature combinations and duplicate candidates. An empty result is correct when the finite design is exhausted. Do not relabel a known high-yield condition as a new recommendation or invent an expanded chemical search space without agreement on its conditions.

Report selected conditions, predicted mean, model standard deviation and EI separately from measured yields. The GP uncertainty is conditional on this model and feature encoding, not validated laboratory error. Batch suggestions use sequential posterior-mean fantasies with the original observed incumbent and normalization retained. Fantasy outcomes are never actual observations.

Save the exact inputs, settings, result hash and outputs with the local workspace's experiment/decision/activity records. After actual measurement, append the measured response with its experimental identity and source, remove that condition from the untested pool and run again. Keep pending experiments distinct from completed measurements. The standalone tools do not maintain a server campaign or automatically write laboratory outcomes.

## Historical replay

Use `optimization_replay` only when every archived pool member has a known measured response. Supply observations in the intended well order; ascending/descending scans use this input order, not an inferred historical timeline. Replays require unique encoded conditions. Defaults match the paper's method: four initial observations, 100 random starts beginning at seed 0, one-hot categories, unit-length RBF kernel, diagonal nugget `1e-6`, observed-only response standardization, and zero EI exploration offset. The budget includes initialization.

All four policies share each run's initial conditions. The evaluator reveals archived yields only after selection. Report median and interquartile range across starts as initialization variability, not chemical replicates. A truncated budget with unsuccessful runs reports censored time-to-maximum rather than a success-only median. Do not copy the paper's numerical results to another dataset; rerun and retain its input identity and numerical environment.
