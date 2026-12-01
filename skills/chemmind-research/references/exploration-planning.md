# Substrate exploration, prioritization, and research planning

Use this reference for candidate exploration, research schemes, experiment design, experimental feedback, and choosing a next research action. Keep outputs in the requested language. For measured-data condition selection and historical replay, read [bayesian-optimization.md](bayesian-optimization.md).

## Preserve the research contract

Capture a versioned scope containing the question, transformation, fixed reactants and their identity status, variable component, conditions, allowed sources, exclusions, available resources, and desired outcome. Reuse known context; ask only for an ambiguity that changes the scientific task.

A focused feasibility or solvent question remains focused. Start a broad category search or full scheme only when the request calls for it. A local revision such as “only change the solvent” preserves the other components and existing evidence. Keep the previous scope and the reason for revision.

## Explore concrete candidates

1. Choose chemically relevant search categories within the scope. The platform's default is seven reaction-partner categories or five alkene categories; these are search templates, not proof that each class is reactive. Adapt categories to the actual question.
2. Search and read permitted evidence using [literature-evidence.md](literature-evidence.md). Record each category's coverage and missing information. A practical initial target is five candidates per category, fewer when evidence is insufficient; do not manufacture candidates to meet a quota.
3. For each candidate record a specific name, structure or unresolved identity, applicable precedent, analogy, contrary evidence, rationale, and limitations. An unquoted chemical hypothesis stays labelled as a hypothesis.
4. Use available chemistry helpers to parse structures and obtain canonical identities. Preserve stereochemistry, charge, isotopes, and disconnected components when deduplicating. Do not merge salts, stereoisomers, positional isomers, or unresolved names merely because they look similar.
5. Retain one molecule identity with separate observations for its category, scope version, and reaction context. Preserve invalid or missing structures as unresolved entries with the failure reason.
6. Check exclusions and category assignment. RDKit parsing and a 2D drawing establish a readable structure, not correct name assignment, bonding feasibility, or reactivity. Exact known-name lookup and specific SMARTS checks have limited coverage; unknown cases remain unverified.
7. Make targeted repairs where useful, ordinarily at most two follow-up rounds per category. Stop earlier without new evidence and retain an explicit coverage gap.

Candidate output:

| ID | Candidate and structure | Fixed background / category | Evidence and relation | Main uncertainty or conflict | Priority rationale | Next check |
|---|---|---|---|---|---|---|

Preserve the original recommendation occurrences when consolidating a history. The same variable substrate in different fixed backgrounds forms separate comparison groups. Multiple proposed products may belong to one substrate assessment, but all product hypotheses and sources remain available. Do not claim complete recovery of prose-only historical suggestions from saved structured records.

## Prioritize using six dimensions

Default to a reasoned qualitative comparison when numerical inputs are insufficient. Evaluate the **variable substrate within its fixed background**, not automatically the first listed reactant. Explicit user selections remain explicit selections.

| Dimension | Questions to resolve |
|---|---|
| Evidence support | Does precedent match the reaction, substrate and conditions? Are supporting and contrary results reconciled? |
| Feasibility | Are the target site/pathway, functional-group compatibility, competing reactions, and necessary resources plausible? |
| Information value | Which hypotheses or critical gaps would the result distinguish, and how would it change the next decision? |
| Exploration value | Which relevant class, electronic, steric, mechanism, or structural boundary is newly covered in this candidate/history set? |
| Safety controllability | What applicable hazard, scale, incompatibility, protection, and disposal evidence supports the proposed controls? |
| Cost efficiency | What verified, comparable variable-substrate price per mmol is available? |

These are validation priorities, not predicted yield, success probability, global novelty, or calibrated information gain. Hard constraints and safety conflicts independently exclude a candidate; an average cannot override them. A structural alert is a limited risk flag, and absence of an alert is not evidence of safety.

### When reproducing numerical platform scores

When the optional standalone tools are installed, obtain `priority_rubric` before supplying criterion-level evidence assessments to `priority_assess`. The helper reuses the platform calculation; the assistant/researcher still provides the scientific judgments and checks their applicability. Label a different rubric as a different method; do not present approximate scoring as exact platform parity.

The current platform rule is `research-priority-v5-continuous`:

- Six dimensions, each 0–100, equally weighted; total is the arithmetic mean of six dimensions.
- The first five dimensions each contain four continuous 0–25 subcriteria. Anchor values 0, 15, and 25 describe reference points, not discrete bins. Record each subscore's rationale, source IDs, evidence/analogy/rule basis, assumptions, and missing inputs.
- Missing subcriteria remain unknown. For a partially assessed dimension, the interval is the known sum to that sum plus 25 per missing subcriterion. Do not substitute zero or renormalize weights. Total bounds still divide by six. These are missing-contribution bounds, not statistical confidence intervals.
- Equal scores are permitted; do not add jitter or force a ranking. With no non-cost quantitative basis, do not produce a strength ranking.
- Exploration value is relative to the saved candidate/history set. Graph grouping and scaffold similarity are not proof of global novelty.
- Safety scores require applicable hazard and control evidence. Any supported coarse structural-rule fallback must be identified as provisional, with its rule/version and outstanding checks.
- Preserve scoring version, scope version, criteria, sources, assumptions, comparison group, and calculation inputs. Never infer prospective priority from outcomes already observed.

For cost comparison, retain identity (CAS/SMILES), salt/form, purity, concentration, package, currency, vendor, date, original source, and any exchange rate. Convert mass only with identity-matched molecular weight; volume requires verifiable identity-matched density; solutions require known molarity. Never assume density equals one. The v5 price is nominal currency/mmol without purity correction.

Group matching specifications and package categories. Select one smallest package per supplier, at most five suppliers, and retain the median and range. Keep bulk packs and analytical reference standards separate from routine synthesis packs. Fewer than three suppliers or missing specifications makes the price provisional. Keep excluded and unresolved quotations with reasons.

For at least two comparable valid substrate prices within the same fixed background, currency, and package category:

```text
costScore = 100 / (1 + substrateUnitPrice / frozenComparisonMedian)
```

Freeze the comparison members and median with the assessment. This score is not total experiment cost or a purchasing budget. Estimate reaction consumption and procurement separately, preserving incomplete reagent lists, unpriced items, stock, taxes and shipping as distinct quantities or gaps.

The packaged helper accepts already standardized, source-linked `unitPrice` observations with `unit: "per-mmol"`, an explicit fixed `contextKey`, currency, package category and frozen peer records. It checks source IDs, comparison consistency and arithmetic; it does not read vendor pages, verify chemical identity, select supplier packs, or perform unit conversions. Complete those evidence and conversion steps first, record them with the price, and keep unresolved costs unknown. Do not supply a dimension score or total score; only criterion scores enter the scientific assessment.

## Build a research scheme

Use explicit candidate selections; otherwise choose a small, reasoned set of representative model reactions. Do not enumerate every component combination or silently omit requested candidates. For each requested candidate that cannot proceed, retain its status and reason.

Produce linked sections:

1. **Hypotheses:** claim, scope, candidate, predicted observation, competing explanation, discriminating observation, supporting/contrary/context evidence, and what each outcome would change.
2. **Bounded lessons:** source fact, interpretation, applicability, exceptions, and next action. Related-project findings remain analogies to this project.
3. **Model reactions:** fixed components, variable substrate, selection reason, identity checks, and uncertainty.
4. **Possible products:** proposed structure/SMILES where justified, reaction sites, competing paths, atom/element-source issues, and uncertainty. A structure parser does not predict the product.
5. **Initial screen:** explicit runs, purpose and controlled differences, with the parameter fields below.
6. **Mechanistic controls:** hypothesis-linked changes, alternative possible observations, interpretations, confounders, and limits. Keep these separate from ordinary screening.
7. **Gaps and next decision:** missing prerequisites, decisive measurements, and stopping conditions.

For every parameter use one of four statuses: **literature-reported**, **user-specified**, **transfer suggestion**, or **unknown**. Reported values require a source excerpt containing the value and unit. User-specified values must match the actual request or brief. Transfer suggestions require a rationale and applicability limits. Do not turn an abstract into procedural detail or silently fill unknown values.

Screening table fields:

```text
runId, schemeVersion, candidateId, hypothesisIds, purpose,
reactants, amount, equivalents, catalyst, additives, solvent,
concentration, irradiation, temperature, time, atmosphere,
workup, detectionMethod, parameterProvenance, unknowns
```

## Specify a checkable experimental design

For a formal design, choose the relevant mode: reaction optimization, reaction discovery, or mechanism. Mechanistic discrimination requires at least two competing hypotheses. State whether the strategy is single-factor, factorial, adaptive, or replication, and explain the choice.

- Define named factors/levels, fixed conditions, explicit runs, baseline/test/control roles, replicates, randomization, and blocking where relevant.
- Include a baseline or control. A single-factor design needs meaningful level comparisons; a claimed full factorial design contains every factor combination; a replication design repeats the same combination at least twice.
- Count replicates in run and resource limits. For adaptive work, define the observation trigger, next batch, and maximum additional runs before starting.
- Specify each metric's basis (conversion, analytical yield, isolated yield, selectivity, rate, or other), unit, method, calibration, objective, and target where known.
- Record prerequisites, duration/resource bounds, stop conditions, and safety boundaries. Do not invent missing prerequisites to make a validation pass.
- Tie decision criteria to hypotheses: observation → supports/challenges/inconclusive → interpretation and next action.

Apply this as an assistant review checklist. No formal design-validator tool is bundled with the standalone package. If a separate checker is actually available and used, report its scope: structural/resource consistency does not establish chemical feasibility, mechanism, laboratory authorization, or experimental success.

## Incorporate experimental feedback

Bind an observation to the scheme version, run/control ID, candidate, sample, date, actual conditions, method, metric, unit, and raw-data source. Preserve reported facts separately from researcher interpretation. A proposed run is not an executed experiment, and planned conditions do not prove actual conditions.

- Distinguish missing, not detected, measured zero, measurement anomaly, and valid measured response. Not detected retains a null value and detection limit; it is not silently converted to zero.
- Keep analytical yield, isolated yield, conversion and other responses separate, even for the same sample. Preserve original units when creating normalized values.
- Resolve method, calibration, detection-limit, unit, or provenance conflicts before drawing chemical conclusions. A confirmed negative product result needs appropriate product measurement, known actual conditions, detection limit, and a stated check/reason.
- Corrections create a new record/version with the reason and original binding. Where available, retain the formal measurement version and source checksum.
- Update only dependent candidates/hypotheses/controls and their review states. Preserve unrelated records and original condition values. An automatic status update is not new mechanistic inference or newly optimized conditions.

For prospective assessment, save the recommendation and decision before outcomes are known, then link subsequent observations. Existing experimental outcomes require retrospective labelling. A timestamp or user declaration alone cannot prove that no results were known outside the workspace.

## Choose the next action and deliver the report

Compare a small set of actions relevant to the current open question: read a source, check measurements, analyse data, run a bounded computation, propose an experiment, request a missing researcher input, wait, or stop. For each give expected learning, required inputs/resources, alternatives, and a stopping condition. Address measurement discrepancies before using the affected results for a higher-level conclusion.

Deliver the requested subset or a complete brief with goal, scope, literature, hypotheses, bounded lessons, candidates, products, screen, controls, observations, gaps, decisions, and versions. Use compact tables plus structure drawings where actual rendering is available. Render exports from saved records; exporting alone does not launch new research.

### Local workspace mapping

Use the existing `init`, `record`, `verify`, and `export` operations documented by the main skill. `record` accepts `{id?, expectedRevision?, data}` and keeps revisions in `records/<kind>.jsonl`; use the current revision when updating an existing record.

| Record kind | Scientific content |
|---|---|
| `brief` | Question, objective, scope, fixed/variable components, constraints, hypotheses, success criteria, and gaps |
| `evidence` | Source-bound observations using the schema in [literature-evidence.md](literature-evidence.md) |
| `candidate` | Name, rationale, status, structure/identity checks, background, category, evidence IDs, product hypotheses, priority assessment, uncertainty |
| `experiment` | Planned run or actual execution, linked candidate/scheme/hypotheses, condition values and provenance, controls, measurements and raw-data sources |
| `decision` | Statement, rationale, actor, proposed/confirmed status, selected action, alternatives, evidence/experiment IDs, boundaries and stop conditions |
| `activity` | Reading/search/check/computation/export action, status, inputs, outputs, actual tool, limitations and unfinished work |

The candidate record's `status` is `proposed`, `selected`, or `excluded`; use a separate `identityStatus`/uncertainty field for unresolved identity. An experiment's `status` is `planned`, `executed`, or `cancelled`; it requires a `conditions` object and a `measurements` array. Keep planned measurements empty or null-valued, and store predictions separately. Each numerical observed measurement needs its metric, unit, method, and source and belongs only to an executed record.

The decision record's broad `action` is `continue`, `seek-evidence`, `pause`, `reassess`, `adopt`, or `reject`; retain a more specific research action (for example `measurement-check`) in an additional field. Do not label an assistant recommendation as researcher-confirmed. Optional scientific fields can preserve the richer linked content without creating separate, disconnected record stores.

Maintenance references: `docs/substrate-exploration.md`, `docs/research-schemes.md`, `docs/scheme-experimental-feedback.md`, `docs/recommendation-priority.md`, `apps/api/src/services/recommendation-continuous.mjs`, and `packages/contracts/src/experiment-design-contracts.mjs`.
