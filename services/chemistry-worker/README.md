# Chemistry Worker

This is the first Python Worker behind the ChemMind Node Harness. It implements
`worker-protocol-v1` over one JSON request on stdin and one JSON response on
stdout.

Current operations:

- `health`: report protocol and available operations.
- `reaction-input-audit`: check bounded component input and report missing
  reactant/product structure fields. It does not perform RDKit encoding.

The Worker has no database, credential, network, Tool, approval, Workflow, or
formal-record authority. The Node Harness validates both envelopes, applies
budgets and secret scanning, and remains responsible for Sandbox execution,
verification, audit and persistence. Host execution is blocked by default until
an isolated ProcessSandbox transport is connected.
