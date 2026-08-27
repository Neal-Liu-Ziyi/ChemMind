# Agent Application

This application owns versioned Agent Role Contracts, Prompt governance, Workflow Protocol definitions, and the provider-neutral Harness Runtime boundary.

The current implementation creates a deterministic, researcher-reviewable Task Plan from an approved Research Brief. It does not call a language model, provision an execution Sandbox for a Run, invoke Tools, publish scientific records, or control laboratory equipment. Model execution remains blocked until the evaluated ProcessSandboxProvider is wired into Run lifecycle together with Tool Proxy, Capability Token, Context Compiler, Verifier, and recovery boundaries.

The V2.2 security foundation now defines a versioned Role Permission Matrix, path-enforced local Sandbox filesystem provider, input/scratch/output areas, quotas and file-type limits, symlink/traversal guards, a tested macOS `sandbox-exec` process provider, deny-by-default network egress plus resolved-address authorization, opaque Credential References, and short-lived non-transferable Capability Tokens whose raw values are never persisted. ProcessSandboxProvider and Tool Proxy are not yet wired into Agent Run execution. Linux process isolation is intentionally disabled until a minimal root filesystem is available.
