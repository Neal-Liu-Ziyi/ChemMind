# Bayesian condition optimization

The project Functions menu and MCP tools panel expose **Bayesian optimization**. Import a reviewed experimental workbook, select a fixed-substrate source cohort, and choose historical replay or next-experiment recommendation. The grouped-substrate workbook adapter preserves all source rows, maps yield units using the reviewed original source profiles and cell evidence, and flags uncertain values and repeated experiment identities. It does not modify uploaded files.

The catalogue groups by substrate structures, source section, plate and measurement method. Every varying recorded condition is encoded; rows missing a recorded condition, ambiguous experiment identities and repeated encoded combinations are excluded with reasons. Entirely unrecorded conditions remain unknown. Conditions represented only by constants remain attached to the cohort. These are recorded-condition comparisons, not proof that all other experimental variables were controlled.

## Numerical method

`packages/modeling/src/bayesian_optimization.py` owns the algorithm. Its bounded Node wrapper is shared by the platform and independently packaged MCP tools. The platform uses `AUTO_R_PYTHON_EXECUTABLE` or the project's existing shared Python runtime. NumPy and SciPy are required; no new environment or package installation is needed in the maintained local setup.

The Gaussian process uses a fixed RBF kernel, one-hot categorical features and range-scaled numeric features. The default length scale is 1 and diagonal nugget is `1e-6`. Responses are percentages and are standardized using only actual observations, with population standard-deviation floor `1e-8`. Latent posterior variance is floored at `1e-12`. Expected improvement maximizes yield, with a default exploration offset of zero. Ties take the first candidate in input order. Outputs include numerical package versions, encoding, settings, response unit and input hash.

Recommendations take observations and candidates separately. Candidate objects cannot contain responses. Already measured combinations and repeated candidates are excluded, and an exhausted pool returns no recommendation. Batches of up to eight use sequential posterior-mean fantasies; actual observed normalization and incumbent remain fixed. Predictions, standard deviations and EI are reported in percentage units and are not measured outcomes or calibrated experimental error.

Historical replay accepts at most 64 unique measured combinations, with up to 100 starts. Initialization uses `numpy.random.default_rng(seed).choice(..., replace=False)`; the random policy uses seed `10000 + seed`. GP–EI, random, ascending input order and descending input order share their initial samples. The platform sorts laboratory IDs in natural numerical order before replay. Every selection precedes revealing its response. The total budget includes initialization. Results preserve per-query traces and median/interquartile curves. Censored runs do not produce a success-only median time to maximum.

## Persistence and feedback

Project-scoped `mcp_datasets`, `mcp_tasks`, `mcp_artifacts` and audit records retain immutable dataset versions and optimization runs. Task submission binds the dataset hash, group provenance, factor definitions, model settings and candidate list. The worker rechecks the binding before execution. Artifacts contain complete JSON, recommendation or replay CSVs, and an Arial SVG replay plot.

The result panel accepts actual measured outcomes for selected recommendations. It requires an experimental identity, finite 0–100 yield, matching measurement method and confirmation that the measurements correspond to the recommended conditions. Feedback creates a new dataset version linked to the recommendation task; the previous dataset and run remain intact. Zero is retained. The inherited plate identifies the source cohort, not an assertion about the new experiment's physical plate.

Platform MCP clients use `list_optimization_groups`, `submit_analysis` with `kind:"optimization"`, `get_task_status`, `get_artifact` and `record_optimization_feedback`. Standalone clients use `optimization_recommend` and `optimization_replay` with `--optimization`, without platform accounts or a database. Standalone clients retain their own experiment provenance and pending/completed state.

## Validation boundary

Unit tests compare posterior predictions and EI with an independent scikit-learn calculation and test sequential response revelation, NumPy initialization, batching, constant/zero responses, duplicates, cancellation and invalid inputs. Parser tests use synthetic workbooks. Database integration tests use an isolated temporary database; browser tests render the actual panel with controlled HTTP responses and actual numerical results. Private research workbooks and generated evaluation artifacts are not Git fixtures.

Replay compares selection policies against a fixed set of recorded observations. Reaching the recorded maximum in fewer queries is a retrospective result, not evidence of prospective experimental improvement.
