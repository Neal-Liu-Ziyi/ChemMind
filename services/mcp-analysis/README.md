# ChemMind standalone tools

This package provides the platform's descriptive analysis, RDKit chemistry, continuous research-priority scoring and baseline-model calculations to any local CLI or MCP-compatible assistant. It does not require the ChemMind web application, account, database, server or model API key. Dependency installation needs npm access; these tools run locally without contacting external services afterward. Literature retrieval and scientific reasoning are performed by the host assistant using the accompanying `skills/chemmind-research` instructions and the user's available connectors.

## Install or package

Use Node.js 20.19 or later. From a repository checkout:

```sh
npm --prefix services/mcp-analysis install
node services/mcp-analysis/cli.mjs list
node services/mcp-analysis/server.mjs --chemistry --modeling --priority
npm --prefix services/mcp-analysis pack
```

Installation/build and `npm pack` copy the authoritative chemistry, modeling and priority modules into the package. Generated copies and their SHA-256 manifest are included in the npm archive, so an extracted/installed archive needs no parent repository. Do not maintain or edit the generated copies. Copying just this source folder **before building** is insufficient; use the built folder or npm archive. No package is assumed to be published on npm. An archive can be installed into a separate directory with `npm install /absolute/path/to/chemmind-standalone-tools-1.0.0.tgz`.

## Command line

```sh
node services/mcp-analysis/cli.mjs check --input experiments.csv
node services/mcp-analysis/cli.mjs describe --tool chemistry_encode_molecule
node services/mcp-analysis/cli.mjs analyze --input experiments.csv --group substrate_class --value yield --unit percent --language en --out-dir results/run-001
node services/mcp-analysis/cli.mjs call --tool chemistry_encode_molecule --input molecule.json --out-dir results/molecule-001
```

The installed command names are `chemmind-tools` and `chemmind-mcp`. Use `describe --tool NAME` to inspect one tool's description and complete JSON input schema before preparing arguments. It supports every tool, including optional chemistry, modeling and priority tools. `list` prints all descriptions and schemas when a full inventory is needed. `call --tool NAME --input arguments.json` accepts a JSON object matching the selected tool's schema. For example, `molecule.json` can contain `{"smiles":"CCO","includeDepiction":true}`.

`check` and `analyze` accept a JSON array of flat row objects or UTF-8 CSV with unique headers. CSV preserves quoted commas/newlines, escaped quotes and zero values, and rejects malformed rows. `--format csv|json` overrides the filename extension. Files are limited to 8 MB, tables to 20,000 rows and 100 columns. Empty cells remain missing; duplicates are flagged and retained. `analyze` requires explicit group/value columns and unit (`percent`, `fraction` or unrestricted `numeric`). Fraction values are converted to percentage points; explicit `%` strings remain percentage points. Invalid values are excluded with 1-based row numbers and reasons. Sample standard deviation is null for single observations.

Results are JSON on stdout; errors use stderr and a nonzero exit code. `--out-dir` writes JSON/CSV/SVG artifacts where applicable and never overwrites existing files. Generated CSV escapes spreadsheet formula prefixes; SVG escapes labels. The CLI defaults to English. `--language zh` localizes statistical labels/messages and priority text; raw source text and chemistry/modeling technical outputs are preserved rather than translated.

## MCP

Example host configuration (replace the absolute path):

```json
{
  "mcpServers": {
    "chemmind": {
      "command": "node",
      "args": ["/absolute/path/to/services/mcp-analysis/server.mjs", "--chemistry", "--modeling", "--priority"]
    }
  }
}
```

Default stdio discovery returns only `analyze_yields` and `check_data`, preserving platform compatibility. The optional switches add the tools below. Each tool accepts `language: "en" | "zh"`; the MCP default remains Chinese for existing platform clients, so an English skill should pass `language: "en"` explicitly. Analysis/modeling/priority tools can request `includeArtifacts:true`; molecular SVGs use `includeDepiction:true`. Embedded `memory://` resources carry artifact text, while `structuredContent` retains the main result. The server does not read arbitrary filesystem paths through MCP.

| Tools | Inputs and outputs |
| --- | --- |
| `check_data` | `rows`; row count, missing-cell count and exact duplicate count |
| `analyze_yields` | `rows`, `groupColumn`, `valueColumn`, `unit`; descriptive statistics, exclusions, input hash; JSON/CSV/SVG |
| `chemistry_encode_molecule` | `smiles`, optional `includeDepiction`; validation/canonical SMILES, descriptors, Morgan fingerprint, optional SVG |
| `chemistry_compare_identity` | `referenceSmiles`, `predictedSmiles`; exact identity versus connectivity/stereochemistry |
| `chemistry_similarity` | `leftSmiles`, `rightSmiles`; Morgan radius-2, 2048-bit Tanimoto similarity |
| `chemistry_match_smarts` | `smiles`, `smarts`; matched atom and bond indices |
| `chemistry_encode_reaction` | `components` with roles/names/SMILES; supplied component encodings and reaction SMILES |
| `chemistry_match_reaction_pattern` | `reactionSmiles`, `reactionSmarts`; reactant/product pattern matches without atom mapping |
| `chemistry_audit_reaction_elements` | `reactants` SMILES array, `product` SMILES; heavy-element-source and isotope-source screen |
| `modeling_preview` | structured `source`, dataset `configuration`; temporal grouped preview and optional reviewed local snapshot |
| `modeling_check` | reviewed `snapshot`; hash verification and platform readiness checks |
| `modeling_train` | reviewed `snapshot`, training `configuration`; ridge/logistic results, metrics, comparator, bootstrap metric intervals, model artifact and prediction CSV |
| `priority_rubric` | optional language; current six-dimensional continuous rubric |
| `priority_assess` | `candidate`, criterion-level `assessment`, optional `sources` and frozen comparable `cost` data; exact platform v5 calculation and missing-contribution bounds |

`--http` retains optional Streamable HTTP at `http://127.0.0.1:4181/mcp`; change the port with `MCP_EXAMPLE_PORT`. It has no authentication and is intended only for loopback use. Platform presets `local-analysis` and `example-analysis` remain compatible; platform-specific integration is documented in `docs/mcp.md` in the source repository.

## Reviewed local modeling snapshots

Modeling accepts provenance-rich records, not a raw CSV promoted to `immutable:true`. `source` contains five arrays:

- `reactions`: unique `id`, `sourceEvidenceId`, `availableToSystemAt`, `revisionNumber`, optional `observedAt`, `title`, `yieldPercent`, `outcome`, `temperatureC`, `durationHours`, `supersedesReactionId`.
- `evidence`: unique `id`, `availableToSystemAt`, `evidenceBasis` (`observed`, `reported`, `inferred`, `unknown`), explicit `sourceAvailable`, and `sourceFingerprint`.
- `components`: unique `id`, `reactionId`, `position`, `role`, optional `name`, `smiles`, amounts/equivalents.
- `reactionEncodings`: unique `id`, `reactionId`, `createdAt`, `status`, `canonicalReactionSmiles`, `toolkit`, `toolkitVersion`, `encodingProfile`.
- `componentEncodings`: unique `id`, `componentId`, `createdAt`, `status`, `canonicalSmiles`, `descriptors`, `morganFingerprint` (2048 bits for validated structures).

Use ISO instants including timezone. Dataset `configuration` is `{"target":"yield-percent","informationCutoff":"2025-02-01T00:00:00Z","testFraction":0.2}`; `target:"outcome"` selects classification. The split strategy is temporal-grouped and the test fraction must be 0.1–0.5. The supplied source is limited to 2,000 reactions, 10,000 records per other array and 8 MB. Evidence absent, after cutoff, superseded, unavailable, inferred or unknown is excluded according to the platform implementation. Encoding/target exclusions and all split assignments remain visible in the preview.

1. Call `modeling_preview` with source/configuration and inspect all inclusion, exclusion and split records.
2. After researcher review, call again with the same input plus `freeze:true`, `reviewConfirmed:true` and `expectedPreviewHash` copied from the reviewed preview. The returned `snapshot` and `modeling-snapshot.json` contain source/configuration and hashes.
3. Pass that exact snapshot to `modeling_check`. At least eight training and three held-out rows, valid features, target variation/class coverage and an appropriate grouped split are required by the existing baseline.
4. Call `modeling_train` with `{"snapshot":{...},"configuration":{"algorithm":"ridge-regression","regularization":1,"randomSeed":42}}` or `multinomial-logistic-regression` for an outcome target. Regularization is 0.0001–100 and seed is an integer from 1 through 2147483646.

Every check/train recomputes the preview and source hash. Local files are editable: this is content verification, not database-enforced immutability, and it does not authenticate external evidence or verify that a remote source still exists. Training outputs distinguish actual held-out metrics, simple comparators, diagnostic warnings and bootstrap metric intervals. They do not establish calibrated reaction-success probabilities or prospective validation. Bayesian condition optimization uses separate `optimization_recommend` and `optimization_replay` tools, enabled with `--optimization`; it does not use these temporal baseline snapshots.

## Scientific limits

Descriptive group means do not establish causal effects, significance or experimental independence. Valid SMILES and structure similarity do not establish synthetic feasibility. Element-source screening is not stoichiometric mass balance; it does not infer coefficients, omitted reagents, byproducts or atom mapping. Priority bounds represent unknown contributions, not statistical confidence intervals; priority is not yield or a success probability. Preserve these boundaries when the host assistant writes reports.

## Bayesian condition optimization

Enable `--optimization` for `optimization_recommend` and `optimization_replay`. They share the platform GP–EI worker, included in the built npm archive. Use an existing Python runtime with NumPy and SciPy and set `AUTO_R_PYTHON_EXECUTABLE` to its executable (default: `python3`). Other tool groups do not require these Python dependencies.

Use `chemmind-tools describe --tool optimization_recommend` or `optimization_replay` for exact schemas. Declare categorical/numeric factors and measured `observations` with `id`, `values` and `value` (yield percent, 0–100). Recommendation takes a separate `candidates` array containing only IDs and factor values, and optional `batchSize` (1–8). It excludes measured combinations and duplicate candidates. Results include predicted mean, model standard deviation and EI; batch selections use posterior-mean fantasies rather than actual measurements.

Replay instead takes the full historical observation pool, in intended well order. Defaults are four common initial observations, 100 NumPy random starts, GP–EI/random/ascending/descending comparisons, and full-pool query budget. Archived yields are revealed only after selection. The result contains traces, curve quantiles, time-to-maximum summaries and numerical versions. This evaluates archived data, not prospective chemistry. Limits: 256 observations/1,024 candidates for recommendations, 64 rows/100 starts for replay, two-minute worker timeout.

Keep source evidence and actual feedback in the accompanying skill workspace; these stateless tools do not authenticate source records or create platform campaigns. See the skill's `references/bayesian-optimization.md` for the complete workflow.
