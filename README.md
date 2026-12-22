<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/chemmind-dark.png">
    <img src="docs/assets/chemmind-light.png" width="300" alt="ChemMind — AI Chemistry Research">
  </picture>
</h1>

ChemMind helps chemists decide which reaction to test next. It keeps literature evidence, proposed conditions and measured outcomes in the same project, so researchers can revisit why a substrate was selected and what changed after an experiment.

[Web platform](#quick-start) · [Standalone skill](skills/chemmind-research/references/installation.md) · [Research data](#research-data) · [Cite ChemMind](#citation)

## Research workflow

1. **Find precedents.** Search project papers, inspect cited passages and explore a [network of terms that occur together](docs/literature-topic-network.md).
2. **Compare substrates.** Keep the reaction partners fixed and rank the variable substrates by evidence, feasibility, information value, novelty, safety and cost efficiency.
3. **Plan a screen.** Select substrates, compare proposed conditions against reported precedents and export the experimental plan to Excel.
4. **Review results.** Import [measured yields](docs/experimental-results.md), check uncertain records and use [Bayesian optimization](docs/bayesian-optimization.md) to suggest untested conditions or replay a completed screen.

Project memory preserves notes, files and decisions across conversations. In the [formal multi-agent workflow](docs/architecture.md), a supervisor coordinates literature and chemistry agents, and a verifier checks evidence and constraints. Researchers decide what to test and how to interpret the results. ChemMind does not operate laboratory equipment.

## Quick start

**Using an existing AI assistant?** Install the [ChemMind Research skill](skills/chemmind-research/references/installation.md) and, optionally, the [local analysis tools](services/mcp-analysis/README.md). This route does not require a ChemMind account, web server or project database. The host assistant provides reasoning and search.

**Running the web platform?** You need Git, Node.js 20.19+ with npm, curl, lsof and Docker with Compose supporting `up --wait --wait-timeout`. On macOS, also install Miniforge or Conda. On Linux, install Python 3, `python3-venv` and Bubblewrap.

```bash
git clone https://github.com/Neal-Liu-Ziyi/ChemMind.git
cd ChemMind
./setup.sh
```

1. Follow the [first administrator prompts](docs/local-setup.md#first-administrator) during setup. After setup verifies Python Worker isolation, run `./start.sh` and sign in at [localhost:4173](http://localhost:4173/). Self-registration and password recovery require [email delivery](docs/account-email.md).
2. As an administrator, open **Settings → Model API**. Enter the provider's HTTPS base URL, model name and API key. Select **Check connection**, then **Save settings**. Restart with `./start.sh` and check the connection again.
3. Select **New project** and attach a paper. New accounts start without projects. Try asking: *Which reaction conditions does this paper report? Cite the supporting pages and flag any missing details.*

See the [local setup guide](docs/local-setup.md) for optional literature services and troubleshooting. Review what you share with external providers before sending unpublished material.

| Action | Command |
| --- | --- |
| Start or restart | `./start.sh` |
| Stop, keeping local data | `./stop.sh` |
| Check setup prerequisites | `./setup.sh --check` |
| Recheck Python Worker isolation | `npm run verify:worker` |

## Research data

The experimental workbooks and retrospective selection traces are not distributed with the software. See the [data guide](data/research/README.md) for synthetic examples and the [replay method](docs/bayesian-optimization.md) for the evaluation procedure. New accounts start without research data.

## Citation

If you use ChemMind in your research, please cite the following manuscript and report the software commit you used.

Ge Gao, Ziyi Liu, Qianghua Lin, Zhuoya Ma, Yaxian Kong, Chonghuan Zhang and Kuangbiao Liao. **ChemMind: Multi-Agent Research Orchestration with Persistent Memory for Chemical Reaction Discovery.** Manuscript (2026).

Ge Gao and Ziyi Liu contributed equally.

```bibtex
@unpublished{gao2026chemmind,
  author = {Gao, Ge and Liu, Ziyi and Lin, Qianghua and Ma, Zhuoya and
            Kong, Yaxian and Zhang, Chonghuan and Liao, Kuangbiao},
  title  = {{ChemMind}: Multi-Agent Research Orchestration with Persistent Memory for Chemical Reaction Discovery},
  year   = {2026},
  note   = {Manuscript}
}
```

Machine-readable citation: [CITATION.cff](CITATION.cff).

## Documentation

- [Research chat and project memory](docs/chat-workspace.md)
- [Literature acquisition](docs/literature-acquisition.md) and [topic networks](docs/literature-topic-network.md)
- [Substrate scoring](docs/recommendation-priority.md) and [condition screening](docs/condition-matrix.md) (in Chinese)
- [Experimental results](docs/experimental-results.md) and [source review](docs/experiment-source-review.md)
- [Model Context Protocol (MCP) integrations](docs/mcp.md) (in Chinese): connect approved tools or expose project services to authorized clients.
- [Architecture](docs/architecture.md) and [API reference](docs/api.md)
- [Server deployment](deploy/public/README.md)

## Development

The repository contains the browser app in `apps/web`, the API and database services in `apps/api`, agent orchestration in `apps/agent`, and shared chemistry, modeling and research logic in `packages`.

```bash
npm test
```

See [test documentation](tests/README.md) for integration checks and their service requirements.

## License

ChemMind is distributed under the [MIT + NO CLAUDE License (MITNC-1.0)](LICENSE). Section 2 excludes Anthropic and the other parties defined there. The license permits commercial use by eligible users and lets independent users choose their own tools for their own non-Anthropic purposes. Redistributors must preserve the required notices and exclusions.

Third-party software, models and data remain subject to their respective terms.
