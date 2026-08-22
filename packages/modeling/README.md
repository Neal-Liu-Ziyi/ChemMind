# Modeling

Owns deterministic preparation of immutable chemistry modeling datasets.

Modeling Dataset V1:

- evaluates Reaction revisions against an explicit information cutoff;
- requires validated RDKit reaction and component encodings;
- records every inclusion or exclusion decision;
- keeps outcome fields out of the feature payload;
- assigns canonical-reaction groups to temporal train/test partitions without group leakage;
- records an insufficient-split state instead of manufacturing a test set from too little data.

This package does not train models, rank experiments, or recommend laboratory work.
