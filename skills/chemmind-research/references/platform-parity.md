# Standalone workflow and platform parity

Use this reference when selecting integrations, explaining deployment, or checking whether a requested platform capability is available in the skill. The skill is a research workflow for the user's existing assistant. It must remain usable without a ChemMind account, UI, project database, or running platform backend.

Distinguish three layers in descriptions and outputs:

- **Workflow:** instructions the host assistant follows using the supplied context and available tools.
- **Executable helper:** a local calculation, structure check, validation, or export actually run, with its tool/version and input provenance.
- **Optional service:** an external search, parser, model, computation service, or platform connection configured in the host. Availability and credentials are separate from installing the skill.

Installing a skill does not deploy the platform's backend or create every optional service. Describe what ran in the current task rather than assuming all capabilities are present.

## Capability mapping

| Platform capability | Standalone counterpart | Boundary to preserve |
|---|---|---|
| Project brief and research context | Local brief, scope, questions, source inventory, and versioned records | No automatic access to platform chat history or project data; use explicitly supplied/exported records |
| Literature discovery and acquisition | Host search tools, source URLs/DOIs, imported PDFs and supplements, acquisition log | Search tools and full-text access vary; failures and abstract-only access stay visible |
| PDF parsing, OCR and structured extraction | Bundled source ingestion for PDF/DOCX/text/Markdown; optional host tools or parser for OCR and complex layouts | PDF pages and DOCX paragraph groups retain distinct locators; installing the skill does not install OCR/model services or reproduce the platform parser pipeline |
| Project-scoped retrieval | Bundled search over ingested local sources or an actually connected retrieval service | Local keyword search is not the platform's persistent hybrid index; record the real retrieval method |
| Literature evidence analysis | Per-paper relevance, exact excerpts, supporting/contrary evidence, limitations, and coverage record | Source binding is distinct from chemical applicability; selected excerpts are not complete-paper reading |
| Literature topic/evidence network | Derive a documented source/claim relationship table or figure when requested | A visualization is not an installed, continuously maintained platform graph service |
| Classified substrate exploration | Versioned scope, category searches, concrete candidate records, evidence checks, bounded repairs | Search categories do not establish reactivity; unresolved structures remain in the record |
| Chemical structure tools | Optional packaged RDKit tools for parsing, canonicalization, descriptors, similarity, SMARTS, reaction representations, element-source checks and 2D depiction | Each check reports what it establishes; structure parsing is not general name resolution or reaction prediction |
| Candidate prioritization and costs | `priority_rubric` and `priority_assess` reproduce the current platform rubric and aggregation; price calculations use supplied observed prices and a frozen comparable peer set | Sources, applicability, identity and price standardization must be assessed before calculation; missing contributions stay unknown; priority is not yield or success probability |
| Research schemes and experiment design | Assistant-guided linked hypotheses, model reactions, proposed products, condition matrix, controls, design checklist and decision rules | The package has no standalone formal design-validator tool; draft plans retain parameter provenance and are distinct from executed experiments |
| Experimental results and feedback | Bundled workspace revisions with local observations bound to sample/run/scheme version and raw data | Local files do not reproduce the platform's formal measurement ledger or server-enforced approval/version controls |
| Data checking and descriptive analysis | Available local data helpers or the repository's standalone analysis MCP service | Preserve zero/missing/not-detected distinctions; statistics do not establish causality or significance by themselves |
| Baseline model fitting | `modeling_preview`, `modeling_check`, and `modeling_train` reuse the platform's eligibility checks, temporal grouped split and ridge/logistic training | Requires provenance-rich reaction/evidence/encoding records and a reviewed local snapshot; local hashes are not database-enforced immutability or external-source authentication |
| Other bounded computation | Use an actual host-supported computation tool with explicit input, method and limits | No general platform computation runner is bundled; bounded Bayesian condition optimization is available through the shared GP–EI tools |
| Research progress and next actions | Saved open questions, evidence state, alternatives, expected learning, selected next action and stop conditions | A locally saved plan is not a background worker or an autonomous laboratory controller |
| Research exports | Workspace Markdown/HTML reports, six record CSVs, condition/measurement CSVs, JSON history/checks and optional eight-sheet XLSX; tool-specific JSON/CSV/SVG artifacts | XLSX needs openpyxl; PDF and other formats need host exporters. Structure SVGs are separate artifacts, not automatically embedded in the workspace report |
| Within-project experience reuse | Reuse relevant valid local observations with their original scope and limits | Source changes require review; a local file does not provide database-level invalidation enforcement |
| Cross-project experience | Explicitly supplied/shared records plus a target-context applicability assessment | Keep origin and permission boundaries; external observations remain analogies, not this project's results |
| External MCP integrations | Connect host-supported, independently configured tools when needed | A skill file does not register a server, supply credentials, or guarantee identical host support |
| Optional forward-reaction prediction | Separately configured prediction service, if present and requested | Never label LLM proposals or RDKit checks as a validated prediction model; preserve model/version and uncertainty |

## Platform infrastructure not reproduced by instructions

The following require additional implementation or a platform connection:

- Persistent server queues, leases, scheduled workers, cancellation across processes, retries, and crash recovery.
- Shared PostgreSQL state, transactional writes, database-enforced immutable snapshots, identity binding, and concurrent-user coordination.
- Login, deployment access controls, multiuser sharing, and server-enforced project isolation.
- Continuously maintained retrieval indexes, parser/model hosting, and automatic source-change invalidation.
- Platform UI cards, live progress panels, and coordinated access to records across browser sessions.
- Governed agent/workflow registries, formal experiment approval, and managed execution services.

Local checkpoints can preserve completed work and support a later resumption after checking inputs. The workspace helper provides revision checks, local locking, and atomic file replacement; this does not reproduce database-wide transactional guarantees. Local checkpoints do not keep work running after the assistant stops or silently launch a daemon. State the last completed stage and remaining work when interrupted.

## Tool and integration selection

Prefer a bundled helper for an implemented calculation or contract check. Otherwise use a suitable tool already available to the host and record the substitution. Missing optional tools should narrow the claimed result: for example, preserve an unresolved structure rather than pretending RDKit validation occurred.

The standalone package's `check_data` and `analyze_yields` tools operate over supplied rows without the platform database, account, or model key. The CLI can write generated JSON/CSV/SVG files to a new output directory. MCP can return their text as embedded resources when `includeArtifacts: true` is supplied; this returns artifacts to the host and does not itself save local files.

MCP exposes the two data tools by default. The `--chemistry`, `--priority`, and `--modeling` flags enable seven chemistry tools, two priority tools, and three modeling tools respectively. Chemistry depictions use `includeDepiction: true`; priority and modeling also support optional embedded artifacts. The CLI's tool-list command exposes the actual input schemas. See [local-tools.md](local-tools.md) for calls and [installation.md](installation.md) for host setup.

The platform's project-scoped `/mcp` endpoint is a separate optional integration that depends on its server and project authorization. Do not make it the default path for standalone users. Use the main skill's documented entry points for any additional bundled helpers; do not invent tool names or commands from this mapping.

Host plugin manifests and installation formats vary. Ship/use host-specific configuration only when that configuration is actually supported and tested. A portable `SKILL.md` is not proof of a universally installable plugin.

## Preserve output semantics

Use the same conceptual outputs as the platform while scaling to the request: source inventory; evidence ledger; candidate list; hypothesis register; priority/price table; condition matrix; mechanistic controls; observations; next-action decision; research brief; requested structure/plot assets.

Persist these with the bundled workspace's `brief`, `evidence`, `candidate`, `experiment`, `decision`, and `activity` record kinds. The source helper supplies local ingestion/search and CSV/TSV/XLSX table import; workspace `verify` checks recorded integrity and exact quotation binding. Optional source manifests bind quoted text back to the original document hash. These checks do not establish semantic correctness or create a platform database connection.

Keep source facts, interpretations, draft proposals, executable validation results, and actual observations distinguishable. Preserve stable IDs, source locators, timestamps and versions when applicable. Never use an export or a polished figure to imply that a missing check or experiment has been completed.

Use the user's requested language for headings, analysis, tables and generated reports. Keep original quotations unchanged and preserve identifiers, chemical names and units as needed. For scientific prose use precise, professional academic language and match claims to the recorded evidence.

## Maintenance evidence

This mapping is grounded in the repository's implementation, especially `docs/architecture.md`, `docs/literature-document-model.md`, `docs/substrate-exploration.md`, `docs/research-schemes.md`, `docs/scheme-experimental-feedback.md`, `docs/recommendation-priority.md`, `packages/chemistry/src/rdkit-encoder.mjs`, and `services/mcp-analysis/server.mjs`. Recheck the relevant source when expanding parity claims. An implemented feature does not establish that it was used or effective in a particular published experiment.
