# Automatic research directions and branch projects

Research directions are evaluated automatically after meaningful project updates: literature parsing/linking, brief or constraint changes, recorded results, completed research conversations/cycles, scheme feedback and project memory. There is no enable switch. The worker waits for active chat, cycle, substrate and scheme work to finish, debounces events for 20 seconds and normally spaces reviews by 15 minutes. Identical input snapshots do not call the model again.

The conversation displays **值得探索的研究分支 / Possible next research directions** only when a proposal has a traceable source and a concrete discriminating test. It compares each branch against continuing the current route, including uncertainty, constraints, counterevidence and alternative experimental outcomes. It may legitimately propose nothing. A multicomponent proposal must describe the added partner's role and contribution to the product; adding a solvent, catalyst or additive alone is not a three-component transformation.

Choosing **建立分支项目并继续 / Create branch project and continue** atomically:

1. Creates a project in the same Program and records a parent–child relationship and origin snapshot.
2. Initializes the research question, objective, background, fixed partners, constraints, proposed hypothesis and validation criteria. Unknown conditions stay unknown. The brief is a draft, not a confirmed successful reaction.
3. Links the parent's current selected literature to the child using the same document IDs, PDF storage, parsed pages/chunks and indexes. Excluded papers remain excluded. Future imports can be reused from the Program library; this does not automatically synchronize later changes to each project's selected literature.
4. Queues an initial literature-based research task in the child and navigates there. Parent results and formal hypothesis records are not copied into the child. Experimental results remain project-specific.

Save and defer decisions are retained, and adopted branches link to the created project. Repeated clicks are idempotent. Historical proposals remain identifiable; changed/withdrawn sources prevent starting them. Exact hypotheses and references to prior directions suppress repeated adopted/deferred proposals unless supporting evidence changes. Paraphrase detection still depends on model comparison and is not a guaranteed semantic-equivalence check.

## Computation and provenance

Each review uses a bounded query-planning call and comparison call, retrieving only current project literature. It does not initiate online discovery or upload new papers. It uses the existing configured conversation model. The input includes a versioned project snapshot, current constraints, selected document identities, validated result lineage, scheme feedback and prior decisions. Quotes must match a supplied source; the model uses short S/P references instead of copying database identifiers.

The queue persists leases and stage checkpoints. Crash recovery reuses completed stages. Transient failures retry at most twice, with a maximum of four reserved model calls per input snapshot. Each call is capped at 16,000 total tokens; older planning context and lower-ranked snippets are reduced before current constraints. Oversized essential context stops that review. Source changes supersede a review; generated proposals are checked again before publication and adoption. Current-source checks do not establish the scientific correctness or novelty of a chemical hypothesis.

## Validation

- `node --test apps/api/test/research-directions.test.mjs`
- `RUN_CHAT_DATABASE_TESTS=1 node --test tests/research-directions.test.mjs` (creates and drops a dedicated test database)
- `RUN_STRUCTURE_BROWSER_TESTS=1 node --test apps/api/test/research-directions-browser.test.mjs`
- `npm run build:web`

Tests use a simulated model and synthetic citations, with real database migrations and browser interactions. They verify workflow behavior, not chemical discovery quality. Migration `176_research_directions.sql` and the API worker take effect when the API starts with this code.
