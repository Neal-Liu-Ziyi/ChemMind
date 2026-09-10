# Chat context management

The active chat workflow uses `extractive-context-v1` (migration 134), independently
of the model provider. No extra model request is made to compact history.

- Recent messages: whole messages selected backwards within 3,500 tokens and eight
  messages. An oversized message stays in the original transcript and can be
  retrieved rather than silently presenting a chopped prefix as the full message.
- Older history: up to 12 complete-sentence excerpts selected by relevance/recency,
  within 1,800 tokens, with source-message IDs, role and task status.
- Constraints/corrections: source-linked user sentences recognized conservatively
  in Chinese/English, exact duplicates merged, order retained. They remain scoped
  to their original request; later user instructions can supersede earlier ones.
  More than 4,500 tokens of these statements causes an explicit request to
  consolidate the brief, rather than silently discarding them.
- The question, objects, objective, constraints and success criteria in the formal
  project brief remain intact. Source excerpts and assistant summaries never gain
  scientific authority merely by entering context memory.
- The database stores a project/session-scoped rolling index when older entries
  exist. It retains bounded excerpts from the last 80 indexed entries and explicit
  constraints; complete messages stay in the original job ledger. Older history
  outside the current recent-message window remains eligible for lexical retrieval.
- A job checkpoint retains its assembled context for reproducible retry. Native
  provider compaction is not enabled. Prefix caching still depends on the provider
  and is independent of these input-selection rules.

Limitations: extractive summaries do not interpret decisions or resolve conflicts
semantically; a heuristic may miss an implicitly stated preference. Follow-up work
is evaluated semantic summarization, contradiction tests, optional provider-native
compaction, and researcher-visible summary revision. Compression must preserve
user corrections, unresolved tasks and source IDs before optimizing size further.
