# Literature and evidence workflow

Use this reference when locating papers, analysing supplied documents, comparing evidence, or answering a source-dependent chemistry question. Write the analysis in the requested language; keep quotations in their original language.

## Establish the reading scope

Record the research question, target transformation, fixed components, variable component, relevant conditions, exclusions, and permitted sources. Reuse explicit context already supplied. Resolve ambiguous paper identities before analysing a larger library.

- **Supplied documents only:** inspect the selected files and their supporting information. Local English search terms are compatible with a Chinese answer and do not imply permission for an online search.
- **Online discovery permitted:** use the host assistant's available search or literature tools. Record actual queries, dates, result URLs/DOIs, and acquisition outcomes. Deduplicate document identities without erasing different versions or supplements.
- **Focused question:** retrieve the observations needed to answer it. Do not automatically start broad substrate exploration or a complete research programme.

Plan a few evidence dimensions appropriate to the question, normally no more than six: for example, exact-system precedent, substrate scope, conditions, selectivity, mechanism, and limitations. These dimensions guide reading; they are not conclusions.

## Read and preserve provenance

1. Distinguish discovery metadata, abstract, full-text access, and material actually inspected. A search result is a lead. Access to a PDF is not evidence that every page was read.
2. Extract text with a tool available in the current host. Inspect relevant figures, tables, captions, footnotes, and supporting information alongside the prose. For scanned or malformed pages, use available OCR and verify decisive values against the page image.
3. Assign stable document and excerpt IDs. Preserve the file/URL, document version or fingerprint when available, page locator, section/table/figure locator, and extraction method.
4. Retain the actual excerpt used. For PDFs, distinguish physical PDF page index from printed page number; do not invent page numbers for unpaginated HTML. A chunk may span multiple pages.
5. Keep provenance from any retrieval tool, including chunk ID and retrieval channel when returned. Describe keyword search as keyword search; only claim vector or hybrid retrieval when it actually ran.
6. Bind each factual claim to a short verbatim quotation present in the inspected source. A translated paraphrase is an interpretation, not an exact quotation. Preserve the original text if whitespace or OCR normalization was needed and record that transformation.
7. Check whether the excerpt supports the claim in the stated chemical context. An exact string match establishes source binding; it does not establish scientific applicability or entailment.

When a quantitative result is visible only in a figure or table, record the exact cell, labels and footnote rather than inventing a prose quotation. Identify visual transcription as such and record its verification status. Unverified OCR or an unreadable graphic cannot establish a numerical result.

## Classify the evidence

For every observation distinguish:

| Field | Values or meaning |
|---|---|
| Proposition | The specific statement being supported, challenged, or contextualized |
| Relation | Direct-system evidence; analogy; contrary evidence; methodological context; undetermined |
| Origin | This study's result; cited earlier work; background statement; unclear |
| Stance | Supporting; contrary; context |
| Reported observation | What the source actually measured or reported |
| Interpretation | What it may imply for the current question, with assumptions |
| Applicability | Matching and differing reactants, substitution, catalyst, conditions, scale, and measurement basis |
| Limits | What the source or current reading does not establish |

Direct-system evidence requires matching the relevant transformation, molecular identities, and conditions. A common functional group, reaction class, or shared reactant alone supports analogy. A paper that cites a result is not automatically its primary experimental source; inspect the original when that distinction affects the conclusion.

Preserve analytical yield, isolated yield, conversion, selectivity, rate, and unspecified yield separately. Keep original values, units, method, calibration information, scale, and footnotes. Do not rank incompatible measurement bases together. Missing evidence is not evidence of failure; an unresolved source conflict stays unresolved.

## Review coverage and close gaps

Maintain a review state for each selected paper, including unread or unusable papers:

| Document | Material inspected | Relevance | Evidence obtained | Remaining issue | Next reading location |
|---|---|---|---|---|---|
| Stable ID and title | Pages/sections/chunks actually read | Direct / analogous / methodological / unrelated / undetermined | Linked observation IDs | Missing methods, uncertain table, inaccessible supplement, or none | Specific section/table and reason |

Prioritize a targeted follow-up when it could resolve a decision-relevant gap. Preserve contrary evidence when summarizing or selecting excerpts. Stop additional reading when the question is sufficiently answered, the permitted scope is exhausted, or another pass produces no useful evidence; retain the gap and what would resolve it.

If a paper is unavailable or poorly parsed, identify that limitation and continue with usable sources. Do not describe retrieval failure as a negative scientific finding. If the final coverage assessment could not be completed, deliver the saved evidence with the assessment marked incomplete.

## Deliverable and record fields

For a brief answer, give the conclusion at the level supported, its citations, and the decisive uncertainty. For a literature review or reusable research record, include:

1. **Reading scope:** question, permitted sources, actual queries, documents and pages/chunks inspected, and incomplete access.
2. **Per-paper assessment:** the table above, including unread papers.
3. **Evidence table:** claim/proposition, reported observation, origin, stance, conditions, exact quotation or verified table transcription, locator, and source ID.
4. **Synthesis:** supporting findings, contrary findings, analogies, methodological context, and the assistant's interpretation clearly distinguished.
5. **Gaps and next reads:** specific missing observation and where or how to obtain it.
6. **References:** usable local file paths or public URLs/DOIs. Short IDs must resolve to these entries.

Suggested structured evidence fields:

```text
evidenceId, documentId, sourceId, documentVersion, fileOrUrl,
pages, section, tableOrFigure, chunkId, extractionMethod,
questionId, dimension, proposition, claim, quote, quoteStatus,
evidenceOrigin, stance, relation, conditions, measurementBasis,
interpretation, assumptions, limitations, sourceStatus
```

Use null or an explicit unknown state for unavailable optional fields. Keep rejected or unverified claims with their reason when they matter to the research audit; exclude them from established findings.

### Local workspace mapping

Use the workspace helper's `record` operation with `{id?, expectedRevision?, data}`. Evidence records live in `records/evidence.jsonl`. Its required data fields are `sourcePath`, `sourceTitle`, `locator`, `quote`, `claim`, `relation`, and `kind`; put the additional provenance and scientific fields above alongside them.

- `sourcePath` points to the actual inspected local text, preferably the page/location text emitted by source ingestion. `locator` describes the page, paragraph group, table, or section without inventing pagination.
- `relation` is `direct`, `analogous`, `contrary`, or `context`; preserve the more detailed origin/stance/applicability assessment in additional fields. `kind` is `full-text`, `abstract`, or `metadata` and reflects the material actually read.
- Where an ingestion manifest exists, set `sourceManifest` to its absolute path so verification can check the original document as well as the quoted text.
- An unread paper or failed acquisition belongs in an `activity` record or coverage/gap field, not a fabricated evidence record. Verified visual transcriptions need an explicit derived text artifact and the original visual locator; a hash of that transcription does not verify its visual accuracy.
- Run `verify` before producing an export. The helper's SHA-256 and exact-quote checks establish file/source consistency, not scientific entailment, exhaustive coverage, or chemical correctness.

The source helper's `ingest` operation supports PDF, DOCX, text and Markdown; `search` searches the resulting local source directories. PDF text is page aware; DOCX locations are paragraph groups rather than rendered page numbers. Read the matching page/location context after a hit and record what was actually inspected.

Render reports from the saved records with `export`. Formatting a report should not silently trigger new research, change the scientific conclusion, or upgrade historical evidence. Later corrections should preserve the former record and explain what changed.

## Implementation alignment

This workflow follows the platform's source-bound literature analysis and report semantics. Maintenance references in the repository: `apps/api/src/services/literature-analysis-policy.mjs`, `imported-literature-analysis.mjs`, `project-research-report.mjs`, and `docs/literature-document-model.md`. The standalone workflow uses the host's actual reading tools; it does not require the platform's database or retrieval index.
