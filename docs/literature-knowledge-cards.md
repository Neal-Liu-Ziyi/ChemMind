# Source cards and question routing

`source-card-v2` is generated alongside source-mapped chunks and stored under their
immutable chunk-set ID. It contains extractive lead text, source units, a chemical
entity index, and explicit acid/alcohol reaction statements with roles, origin and
verbatim evidence. Existing v1 cards upgrade locally without re-parsing or model
calls. All extracted relations remain unreviewed; the card is not an exhaustive
interpretation of every experiment or substrate in the full paper.

Specific queries now have two distinct stages. First, independently named chemical
entities and aliases retrieve candidates across sentences/source units. Known
simple pairs use a small explicit Chinese/English alias dictionary without a model
planning call. Compound words are kept intact; a concatenated legacy query such
as `benzoic acid ethanol` resolves to independent known names. Token boundaries
prevent ethanol matching methanol, and PDF whitespace/hyphenated line breaks are
handled while the original quotes remain unchanged. Unknown identities require a
structured entity plan; proposed aliases are not automatically validated identities.

Second, `reaction-pairs-v2` checks origin, requested roles and the relation between
participants. Narrow, explicit statements of a paper's own esterification of an
acid with an alcohol can be recognized locally. Other candidates receive bounded
structured review: participants, roles, source-unit IDs, exact evidence quotes,
this-study/cited/background origin and same-experiment/substrate-entry status.
Co-occurrence, distant unlinked passages, different table rows, washing/solvent use,
negation and cited work do not confirm a direct pair. Cross-page evidence retains
separate citations rather than fabricating one joined original quote. The model's
semantic decision remains unreviewed even when its quoted source is verified.

Selection covers up to twelve candidate papers and 7,000 source tokens, with at
most four complementary source units per paper. Confirmation uses batches of four
papers and a 45-second request deadline. If supplemental review fails, explicit
matches remain visible and other candidates remain pending. Zero-candidate retrieval
is reported as incomplete with diagnostic entity/alias information, not a successful
proof that the library contains no relevant paper.

Paper overviews summarize selected lead excerpts. Deep analyses continue through
the staged evidence workflow and can use broader project constraints. Fast routing
recognizes common Chinese/English identification and overview requests; ambiguous
references and status questions retain the existing contextual planning path.

Confirmation reuse requires the new validation version, entity/role specification,
source version and complete source-unit fingerprint. Simple known identity pairs
can reuse a result across wording variations. Other questions retain a question
hash. Old v1 co-occurrence confirmations cannot qualify. A changed file, new chunk
set, removed project link or archived document invalidates eligibility. The paper
detail exposes the card's entities and explicit reaction statements with page links.

The UI asks for local-only or online scope when a literature request lacks an
explicit scope and no choice has been made in this conversation. Local scope sets
`sourceMode=imported` and disables online execution. This controls literature
retrieval; the configured inference provider is a separate setting.

Local acceptance on the existing 26-paper library: four pair candidates retrieved,
two explicit this-study statements found (ionic-liquid paper p.2 and Green Catalysts
paper p.1), and two other candidates pending deeper review. The corpus produced two
source-backed acid/alcohol records. This is offline validation; full model-based
review of the remaining candidates was not run. Tests also exercise aliases,
cross-sentence/cross-page provenance, different table rows, cited work, negation,
source/version reuse and unavailable supplemental model review.

Follow-ups: broad compound identity coverage (salts/isomers/structures), named
compound-number mapping in tables and Schemes, cross-table header/footnote context,
manual relation corrections, held-out recall/precision evaluation and optional
embedding/reranking. Sparse extraction must not be mistaken for chemical absence.
