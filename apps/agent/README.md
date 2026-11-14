# Agent Kernel and Adapters — ChemMind V3

This package owns versioned Agent Role Contracts, Prompt governance, Workflow
Protocols, provider-neutral Model/Tool/Worker adapters, governed Context/Memory
assembly, retrieval planning, verification and the Harness Runtime.

V3's default research chat is coordinated by
`apps/api/src/services/research-chat-service.mjs`. It reuses selected adapters
from this package but does not create a governed Run, Step, Context Manifest or
independent Role instance for every message. Its two durable queue consumers are
not a two-agent collaboration topology.

The V3 shared project-memory path is implemented in the API's
`research-project-memory-repository.mjs` and `research-memory-policy.mjs`.
Its typed notes and conditional Program summaries are distinct from this
package's existing `memory-selector.mjs`, `context-compiler.mjs` and governed
Program Playbook. Those systems retain their own contracts; V3 does not implicitly
enable all Graph, structure or four-channel Agentic branches in chat.

The retained governed kernel supports Brief/Run/Step state, Role-scoped
capabilities, Tool/Skill discovery/authorization/loading, source-bound retrieval,
Node/Python/OCR Worker boundaries, independent verification, versioned drafts,
researcher-confirmed scientific records, recovery and replay. Each adapter's
feature/profile/runtime/deployment prerequisites remain specific to that path.
Historical default-off rollout descriptions should not be read as the current
first-time setup configuration.

Memory or model output is not itself formal scientific Evidence. Neither the
chat coordinator nor this package executes a physical laboratory experiment or
manufactures observed results.

See [Agent architecture](../../docs/agent架构.md) for the V3 execution paths and
retained V2 kernel specification, [Architecture](../../docs/architecture.md)
for service/storage ownership, [V3 chat](../../docs/chat-workspace.md) for
current behavior and limits, and [Roadmap](../../docs/development-roadmap.md)
for implemented versus planned capabilities.
