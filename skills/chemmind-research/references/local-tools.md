# Local tools and record contracts

Use Python 3.11+ for the bundled scripts. Set `SKILL_DIR` to the **installed skill's** absolute directory and `PYTHON` to an existing compatible interpreter. In this repository, use its configured shared Python environment. No extra environment is needed. Text/DOCX intake, records, HTML, Markdown and CSV use the standard library; PDF intake requires PyMuPDF and XLSX requires openpyxl in that same interpreter.

## Local research workspace

```sh
"$PYTHON" "$SKILL_DIR/scripts/chemmind_workspace.py" init --workspace ./research --name "Reaction study" --language en
"$PYTHON" "$SKILL_DIR/scripts/chemmind_workspace.py" record --workspace ./research --kind brief --input brief.json
"$PYTHON" "$SKILL_DIR/scripts/chemmind_workspace.py" verify --workspace ./research
"$PYTHON" "$SKILL_DIR/scripts/chemmind_workspace.py" export --workspace ./research --output ./research-export --xlsx
```

`init` and `export` require a new directory; they never overwrite previous work. Omit `--xlsx` when openpyxl is absent. `record` accepts plain data or the envelope below. Record data is a **full replacement**, not a patch. Revisions require the matching `expectedRevision`; previous versions remain in `records/<kind>.jsonl`.

```json
{
  "id": "BRIEF-001",
  "data": {
    "question": "Which substrate class should be tested next?",
    "objective": "Compare evidence under the specified fixed reaction background.",
    "fixedReactants": [],
    "constraints": [],
    "hypotheses": [],
    "successCriteria": "To be defined from the research objective."
  }
}
```

For revision 2, retain the ID and add `"expectedRevision": 1`. IDs use letters, digits, `_`, `-` and `.`; no paths. Additional scientific fields are preserved. Never fill an example with invented observations.

| Record kind | Required data | Useful additional content |
|---|---|---|
| `brief` | `question`, `objective` | Scope/version, fixed/variable components, hypotheses, constraints, selection coverage, success criteria |
| `evidence` | `sourcePath`, `sourceTitle`, `locator`, `quote`, `claim`, `relation`, `kind` | `sourceManifest`, DOI/URL, applicability, uncertainties, condition values/units |
| `candidate` | `name`, `rationale`, `status` | SMILES, identity status, fixed background, category, `evidenceIds`, hypotheses, proposed products, priority assessment |
| `experiment` | `label`, `status`, `conditions` object, `measurements` array | `candidateId`, scheme version, hypothesis IDs, purpose, controls, reactants/products, prerequisites, interpretation |
| `decision` | `statement`, `rationale`, `action`, `actor`, `status` | `evidenceIds`, `experimentIds`, alternatives, expected learning, decision boundary |
| `activity` | `action`, `summary`, `status` | Actual tools, inputs/outputs, versions, limitations and completed checkpoint |

Allowed values:

- Evidence `relation`: `direct`, `analogous`, `contrary`, `context`; `kind`: `full-text`, `abstract`, `metadata`. Quotes must match real UTF-8 text exactly, including whitespace. Relative source paths resolve from the workspace.
- Candidate `status`: `proposed`, `selected`, `excluded`. Missing structures use a separate `identityStatus` and reason.
- Experiment `status`: `planned`, `executed`, `cancelled`. Each measurement requires `metric`, `value` (finite number or null), `unit`, `method`; numeric values also require a `source` string/object and `executed` experiment status. Retain not-detected limits/status separately; null alone does not mean failure.
- Decision `action`: `continue`, `seek-evidence`, `pause`, `reassess`, `adopt`, `reject`; `status`: `proposed`, `confirmed`. Name the actual actor; do not attribute an assistant proposal to a researcher.
- Activity `status`: `planned`, `completed`, `failed`, `partial`.

Each experimental condition should carry `value`, `unit`, `basis`, `source/evidenceId`, and `rationale` where applicable. Basis values follow the scientific reference: reported, user-specified, transfer suggestion, unknown. A missing value remains null. Store hypotheses and controls as explicit objects linked by stable IDs, rather than hiding them in unexplained prose.

`verify` checks record references, source hashes and exact quote bindings. With `sourceManifest`, it also checks the extracted page against its original file. Changed/unavailable sources remain visible; no evidence is deleted. A stale source invalidates its current use, not the historical record. Exit 1 indicates attention is required, exit 2 invalid input or a revision conflict. Verification does not establish chemical truth or laboratory approval.

Exports contain:

- `research-report.html` and `research-report.md`: saved research content, source state, assumptions and gaps.
- Six record tables (`brief`, `evidence`, `candidate`, `experiment`, `decision`, `activity`) as CSV.
- `condition-matrix.csv` and `measurements.csv`: flattened experiments, condition details and measurement rows, including execution status, supplied duplicate flags and source locations. Planned/not-performed, missing, zero and explicitly undetected observations remain distinct; unspecified duplicate status is left blank.
- `records.json`: complete revision history and all original fields; `verification.json`: integrity checks.
- Optional `research-records.xlsx`: eight tables with filters and frozen headings.

## Read local literature

```sh
"$PYTHON" "$SKILL_DIR/scripts/chemmind_sources.py" ingest --input paper.pdf --output ./research/sources/PAPER-001 --title "Actual paper title" --url "https://doi.org/ACTUAL_DOI"
"$PYTHON" "$SKILL_DIR/scripts/chemmind_sources.py" search --source ./research/sources/PAPER-001 --query "substrate scope"
```

Ingestion produces `source.json` with original/extracted SHA-256 hashes and `page-0001.txt` etc. Physical PDF pages, DOCX paragraph groups, and text line ranges have different locators; DOCX blocks must not be cited as rendered page numbers. Search accepts repeated `--source` arguments. It uses lexical terms/phrases, not semantic embeddings, and refuses changed originals/extracted pages.

Read the full matched page and adjacent context. Record evidence against the actual extracted text path and its `sourceManifest`. Retain the source URL as metadata; this helper does not download papers. Empty PDF pages are flagged for visual inspection/OCR. No OCR, molecule-image recognition, or general scientific table reconstruction is claimed. Use available host tools for those tasks and retain their provenance.

## Import and examine experimental tables

```sh
"$PYTHON" "$SKILL_DIR/scripts/chemmind_sources.py" table --input measurements.xlsx --sheet Results --header-row 1 --output ./table-intake
```

CSV, TSV and XLSX are supported. For multi-sheet workbooks, select a sheet explicitly; repeat into separate output directories for other relevant sheets. `rows.json` keeps cell values, nulls and all non-empty data rows, including duplicates and formula rows. `table.json` records source hash, sheet/row locations, exact duplicate flags and formula diagnostics. A formula is never executed or silently accepted as a measurement; cached formula values require review. Resolve split headers, units, sample IDs, duplicate status and measurement basis before analysis. Original input files are unchanged.

## Optional executable tools

Install the independently packaged tools as described in [installation.md](installation.md). All calls work without ChemMind authentication or database access. Node.js 20.19+ is required. The CLI and MCP use the same implementation; the CLI can save files directly.

```sh
chemmind-tools check --input table-intake/rows.json --language en --out-dir ./data-check
chemmind-tools analyze --input reviewed-rows.json --group substrate_class --value yield --unit percent --language en --out-dir ./yield-analysis
chemmind-tools call --tool chemistry_encode_molecule --input molecule.json --out-dir ./structure
```

`molecule.json` example:

```json
{"smiles":"CCO","includeDepiction":true,"language":"en"}
```

`call` passes the exact tool input object; use `chemmind-tools describe --tool TOOL_NAME` for that tool's installed schema. `list` returns all schemas and is useful for capability discovery. Output directories must be new. Keep synthetic examples separate from scientific data.

| Tool group | Tools and meaning |
|---|---|
| Data | `check_data`: missing/duplicate diagnostics; `analyze_yields`: grouped descriptive statistics and JSON/CSV/SVG outputs. Supply `rows`, `groupColumn`, `valueColumn`, `unit` (`percent`, `fraction`, `numeric`) and `language`. |
| Molecular chemistry | `chemistry_encode_molecule`, `chemistry_compare_identity`, `chemistry_similarity`, `chemistry_match_smarts`: canonicalization, descriptors/fingerprints/optional depiction, bounded identity comparison, Tanimoto similarity and SMARTS matching. |
| Reaction chemistry | `chemistry_encode_reaction`, `chemistry_match_reaction_pattern`, `chemistry_audit_reaction_elements`: representation, pattern and element-source checks. These do not establish a reaction mechanism or predicted yield. |
| Priority | `priority_rubric`, `priority_assess`: platform v5 rubric and deterministic aggregation of supplied evidence-linked criterion assessments; missing contributions remain intervals. Use its actual schema and frozen cost comparison, never invented total scores. |
| Existing baseline models | `modeling_preview`, `modeling_check`, `modeling_train`: dataset eligibility, temporal/group split and readiness-gated ridge/logistic evaluation. They require structured, sourced chemistry records, not arbitrary raw CSV rows. |

MCP defaults to the two data tools for compatibility. Enable the optional groups with `--chemistry --priority --modeling`. Use the host's actual returned tool schemas; an assistant may prefix names with its server namespace. Request `includeArtifacts: true` on analysis to receive generated files as MCP embedded resources. A successful structured result alone does not mean files were saved by the host.

Modeling uses the package's documented source/configuration schema. First run `modeling_preview` to inspect inclusion/exclusion and the split. Only after the source review has actually occurred, use `freeze: true`, `reviewConfirmed: true`, and `expectedPreviewHash` matching that preview to create its content-hashed snapshot. `modeling_check`/`modeling_train` recheck that snapshot against its source and configuration; do not fabricate `immutable` flags. Record the information cutoff, algorithm, feature profile, seed, comparator, held-out metrics and limitations. A local hashed file is not a database-enforced immutable artifact. Small or invalid datasets remain blocked, with reasons. Bayesian optimization has a separate observed/candidate input contract; see [bayesian-optimization.md](bayesian-optimization.md) for `optimization_recommend` and `optimization_replay`.

For numerical priority, read [exploration-planning.md](exploration-planning.md) and retrieve the actual rubric before generating criterion inputs. Explain evidence applicability and preserve sources/assumptions. Scientific assessment remains the assistant/researcher's task; arithmetic consistency is the helper's task.
