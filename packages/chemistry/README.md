# Chemistry Package

Owns deterministic RDKit-backed structure encoding for Reaction Dataset records.

Chemistry Encoding V1 provides:

- local SMILES parsing and canonical SMILES with the official RDKit JavaScript/WebAssembly distribution;
- source-preserving reaction canonicalization;
- selected molecular descriptors;
- Morgan radius-2 2048-bit fingerprints;
- an explicit invalid result instead of accepting an unparseable structure;
- a versioned encoding profile and exact RDKit version for reproducibility.

The source Reaction record remains immutable. Canonical structures, descriptors, fingerprints, errors, and tool provenance are stored in separate append-only PostgreSQL tables.

This profile preserves charge, isotope, stereochemistry, and multi-fragment structures. It does not silently remove salts, neutralize charges, select tautomers, infer structures, atom-map reactions, run inventory or safety checks, or train a predictive model.
