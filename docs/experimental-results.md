# Experimental results from final laboratory summaries

Implemented 2026-10-31. Entry: project conversation → Functions → Experimental results, or MCP tools and analysis → Experimental results.

## Source and normalization

The first adapters support the reviewed final segmented azide summary and multi-sheet chloride summary. They match complete header signatures and source sheet names, rather than trusting a filename or a single first-row header. A changed or unsupported section stops the import with an explicit location. The original workbooks are never edited.

`services/document-parser/profiles/chemistry-final-v1.json` records the inspected column mappings and explicit percent/fraction conventions. Notable corrections include the shifted azide PL11 section and chloride PL6/PL11 structural columns. Each normalized row retains file SHA-256, sheet, source row, header row, yield cell, raw values, raw formulas, original yield text and mapping note. Formula caches are read; formulas are not executed. RDKit parses supplied structures locally; it does not predict products.

All rows remain in the project dataset. Uncertain, missing or out-of-range yields have no analytical numeric value. Duplicate plate/well identities are flagged on every occurrence and excluded from default comparisons pending confirmation. Zero is a valid value. The same file hash and parser version are imported idempotently within a project. A changed workbook creates a new immutable dataset; it does not overwrite the old one.

## Scientific scope

- Condition comparisons require at least two rows with the same complete recorded substrate structure set in the same source section. They describe recorded results, not controlled causal effects.
- Heatmap cells display individual recorded yields. Multiple observations in a cell display a count, not a presumed replicate average. Missing cells remain missing.
- No independent replicate confirmation means no error bars, significance tests or uncertainty estimates.
- NMR yield is labeled only where the source explicitly uses an NMR-yield heading. Other measurements retain an unspecified-method label. A pure-spectrum marker is not an isolated-yield measurement.
- Structures are drawn from source SMILES. Product exact masses or old recommendations are never converted into asserted experimental product structures. Supplied product SMILES remain assignment-unconfirmed.
- Feedback describes retrospective observations and suggests independent repetition and controlled follow-up. The conversation handoff resolves a project-bound dataset and comparison ID on the server, preserving fixed substrates and provenance. It does not claim historical recommendations predicted completed experiments.

## Implementation and outputs

The standard project MCP dataset, task, audit and artifact stores are reused. Imports enqueue `kind: experimental` tasks, producing JSON with full original row provenance, normalized CSV, a condition SVG, and a feedback Markdown report. The platform MCP `submit_analysis` tool supports that kind for already imported experimental datasets. Browser exports provide the selected condition SVG, full-substrate scope SVG and batch CSV. Analysis is local; clicking “Bring into research conversation” only prepares a message. Sending that message uses the project's normal model connection.

Raw research data and test screenshots remain outside Git in ignored output/runtime paths. No real workbook is committed as a test fixture.

## Validation

- `node --test apps/api/test/experimental-results.test.mjs apps/api/test/mcp.test.mjs`: synthetic workbook parsing, provenance, grouping, missing/duplicate handling, escaping, substrate drawings and MCP regression checks.
- `RUN_EXPERIMENT_BROWSER_TESTS=1 node --test apps/api/test/experimental-results-browser.test.mjs`: synthetic workbook with mocked HTTP transport; upload preview, condition comparison, SVG download, exclusions, structure pagination, project-bound handoff URL and desktop/mobile overflow.
- `scripts/validate-experimental-results.mjs PROJECT DATASET TASK`: persistent database task/artifact checks, route handler downloads, project scope rejection and feedback payload mapping with a mocked model. No remote model call is performed by this validation.
