# Auto R Architecture

Auto R is organized as a single repository with independently owned applications and shared packages. Directory boundaries are established now; process and deployment boundaries can remain simple until real usage requires them.

## Current Request Flow

```text
Browser -> apps/web -> apps/api/routes -> apps/api/services
        -> packages/research-core -> apps/api/repositories -> runtime/state
```

## Ownership Boundaries

- `apps/web` owns browser rendering and user interaction. It does not read persistence directly.
- `apps/api/src/routes` owns HTTP parsing and response status codes.
- `apps/api/src/services` coordinates use cases and domain operations.
- `apps/api/src/repositories` owns local or future database persistence.
- `apps/agent` will own model orchestration and tool execution. It is currently a planned boundary only.
- `packages/research-core` owns deterministic research-domain behavior and has no HTTP or storage dependency.
- `packages/chemistry` will own deterministic chemistry validation and safety checks.
- `packages/contracts` will own shared schemas once API contracts stabilize.
- `runtime` contains local mutable data and must not be committed.

## Growth Decisions

The web app and API currently share one server and port. They should become separate deployment processes only when independent scaling, frontend build tooling, or remote deployment makes that separation useful. Agent execution should become a worker process when long-running tool calls are implemented.
