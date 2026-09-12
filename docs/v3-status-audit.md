# V3 Status Audit

This document records the current implementation boundary. It is an engineering
audit, not a scientific acceptance report.

## Implemented and locally verified

- Dense chunk retrieval, keyword/entity fusion, scoped RRF, source binding and
  bounded Agentic retrieval with checkpoints, cancellation, retries and channel
  traces.
- Explicit SMILES/SMARTS structure retrieval and structure-to-text Agentic
  context. Image-derived structures remain unverified and are excluded when
  orientation predictions disagree.
- Source-grounded knowledge cards, bounded experiment candidates, footnote
  scope, compound references, figure context and entry-specific source-note
  supplementation. Source changes and review withdrawals invalidate stale use.
- Research proposal review, experiment-plan versioning, approvals, raw result
  revisions, descriptive batch analysis, sample/repetition uncertainty context,
  and next-cycle planning. No software action executes a physical experiment.
- Planned reaction-target review with RDKit structure validation and element
  source checks. Planned targets remain inferred, unknown-outcome records and
  cannot become observed products or hypothesis-support edges.
- Scientific record Graph v3 and Program Graph Landscape v2 preserve those
  boundaries. Paper source-graph evaluation is available as a development-only
  adapter and is not enabled as a default retrieval channel.
- Runtime stage visibility, correction precedence in chat memory, held-out
  extractive memory evaluation, relation decision metrics, strategy-fit audits,
  before/after research outcome snapshots and the final researcher acceptance
  checklist are connected.

## Evidence checked in the current repository

- Full unit suites and production web builds pass.
- PostgreSQL integration and chat database integration pass, including fresh
  process recovery, source invalidation, planned-target idempotency and the
  twelve research-mode/strategy approval combinations.
- The local 26-paper project has 1,493 current source chunks, 66 candidate
  entries and a development source graph with 1,570 nodes and 1,705 provenance
  edges; exact source-range checks report zero invalid edges.
- Local molecular-image development evaluation is 48 correlated synthetic cases:
  44 parseable, 40 exact identity matches, and 16/21 exact on stereo-bearing
  cases. It is not independent OCSR or project-paper accuracy.
- The current 26-paper retrieval run (five development cases) returned every
  known-positive paper and annotated source in the top five, with zero source
  violations, false confirmations or unavailable annotations. Four of the five
  cases still contain unjudged candidates, so this is known-positive/judged
  evidence only; the report is not a complete Recall@K or Precision@K result.
- The current evidence-context comparison preserved the same source-safety
  gates across all three strategies. Term-coverage selection recovered the
  judged deactivation case that stable fusion missed, while pair queries
  retained both known papers. This is a development signal, not a reason to
  switch the production default before held-out review.
- The current semantic-card audit contains 759 source-bound records across 26
  papers and 66 experiment candidates. It reports zero invalid mappings, but
  744 records still have unclear scientific origin and therefore cannot be
  treated as validated semantic relations.
- The development paper-source graph contains 1,493 chunks, 1,570 nodes and
  1,705 provenance edges with zero invalid edges. Its query counts are a path
  audit only; relevance, chemical entailment and default Graph RAG activation
  remain unvalidated.
- A new three-family T01 development baseline separates paper recall from exact
  evidence recall. Acetic-acid/ethanol reached known-positive Recall@5 0.5 and
  evidence Recall@5 0.5; levulinic-acid/ethanol reached 1.0 and 0.5; oleic-
  acid/methanol reached 1.0 and 1.0, with one annotation unavailable against
  the current OCR text. All source-violation and false-confirmation gates were
  zero. These are fixed development measurements, not held-out acceptance.
- On the same three-family baseline, all tested RRF variants improved the
  acetic-acid/ethanol case to known-positive and evidence Recall@5 1.0 while
  preserving the other two cases. The run produced zero source violations and
  false confirmations. This supports the hybrid path as the current development
  default, but does not replace independently reviewed held-out acceptance.
- A new three-family T05 topic comparison kept the term-coverage rule baseline
  as the strongest option: it reached document/evidence hits 2/3 with roughly
  0.13 s median local selection time, while the Qwen 24-candidate reranker
  reached 1/3 and the 48-candidate run reached 2/3 document but 1/3 evidence
  hits, with roughly 3.2/5.2 s median scoring time. Source-violation gates were
  zero and no default switch is recommended. The labels are still development
  labels, not full-corpus or held-out acceptance.
- T08 Agentic unit coverage passes 16/16 with one browser-only test skipped by
  the current environment. The passing cases cover Graph/Dense/Structure
  channel boundaries, missing-adapter fail-closed behavior, bounded branch
  execution, query revision, no-progress/repeated-query/budget/max-round
  stopping, cancellation/deadline recovery, source binding and stale replay
  rejection. This establishes the bounded core contract, not semantic quality
  or browser end-to-end acceptance.
- T09 graph verification passes 17/17 with one program-inventory browser test
  skipped by the current environment. The current development source graph has
  1,493 chunks, 1,570 nodes and 1,705 edges with zero invalid edges. Formal
  scientific-record projection preserves planned-target, evidence-direction and
  stale-record boundaries; Graph Agentic channel tests remain source-grounded
  and bounded. Relevance labels, chemical entailment and default Graph RAG
  activation remain unvalidated.
- T10/T11 focused chat, context and allowance coverage passes 29/29. It covers
  correction precedence, protected-memory recall, source fidelity, assistant/error
  exclusion, cache-versus-fresh token accounting, context pause/resume, retained
  over-budget results, failure evidence preservation, local/online source binding,
  long-conversation bounds, citation repair, historical task recovery and bounded
  research stopping. Broader independently reviewed semantic memory quality,
  live cross-route stage timing and T13 research-cycle acceptance remain open.
- The current research-cycle acceptance replay remains `incomplete`. Missing
  gates are an explicitly approved experiment design, a researcher-executed
  external result, current-version result analysis, a traceable plan update after
  that result, and final researcher review of the evidence-to-action-to-result
  chain. The replay is a software boundary check and cannot create these facts.
- The current project has no automatically created formal reaction, hypothesis,
  evidence or result records from image candidates or planned targets.

## Gates that remain open

- T01/T05/T06/T07/T08/T09 still need independently reviewed held-out retrieval,
  semantic relation, image identity and reaction-role labels. Partial or
  developer-owned labels report known/judged metrics only.
- T13 requires a real target-host cycle: researcher-reviewed hypotheses, an
  externally performed experiment, a source-bound result, justified plan update,
  and final researcher review. The acceptance endpoint deliberately reports
  `incomplete` or `awaiting-researcher-review` until those facts exist.
- Chemical feasibility, atom mapping/conservation, reaction outcome and actual
  scientific usefulness remain outside deterministic software checks.

The open gates are intentional. Passing tests, increasing retrieval coverage,
or producing a polished answer cannot substitute for the independent scientific
review and external result required by the V3 acceptance boundary.

The historical-cycle boundary can be reproduced with:

```sh
node scripts/audit-research-cycle-fixture.mjs
```

The generated report remains `incomplete`; it is a software replay and does not
count as an external result.

When a real cycle is available, fill in
[`research-cycle-acceptance-template.md`](research-cycle-acceptance-template.md)
and submit the corresponding current project records for the final gate.
