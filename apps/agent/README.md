# Agent Application

This application owns versioned Agent Role Contracts, Prompt governance, Workflow Protocol definitions, and the provider-neutral Harness Runtime boundary.

The current implementation creates a deterministic, researcher-reviewable Task Plan from an approved Research Brief. It does not call a language model, provision a Sandbox, invoke Tools, publish scientific records, or control laboratory equipment. Model execution remains blocked until the Sandbox, Tool Proxy, Capability Token, Context Compiler, Verifier, and recovery boundaries are connected and evaluated.

The V2.2 security foundation now defines a versioned Role Permission Matrix, path-enforced local Sandbox filesystem provider, input/scratch/output areas, quotas and file-type limits, symlink/traversal guards, deny-by-default network egress authorization, and short-lived non-transferable Capability Tokens whose raw values are never persisted. Process/container isolation and Tool execution remain disconnected.
