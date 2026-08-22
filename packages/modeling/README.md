# Modeling

Owns deterministic preparation of immutable chemistry modeling datasets and transparent baseline evaluation.

Modeling Dataset V1:

- evaluates Reaction revisions against an explicit information cutoff;
- requires validated RDKit reaction and component encodings;
- records every inclusion or exclusion decision;
- keeps outcome fields out of the feature payload;
- assigns canonical-reaction groups to temporal train/test partitions without group leakage;
- records an insufficient-split state instead of manufacturing a test set from too little data.

Modeling Dataset V1 does not train models. Training begins only through the separate Baseline ML readiness gate below.

Baseline ML V1:

- blocks training until an immutable snapshot has adequate train/test and target coverage;
- derives a fixed, interpretable feature profile from frozen reaction conditions, roles, descriptors, and Morgan summaries;
- trains deterministic ridge regression for yield or multinomial logistic regression for outcome;
- compares held-out performance with a training-mean or majority-class baseline;
- reports deterministic bootstrap intervals, diagnostics, artifacts, and row-level predictions.

Baseline model output remains a researcher-reviewed analysis. It does not rank or authorize experiments.
