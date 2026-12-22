<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/chemmind-dark.png">
    <img src="docs/assets/chemmind-light.png" width="300" alt="ChemMind — AI Chemistry Research">
  </picture>
</h1>

A chemistry research workspace for literature exploration, reaction planning and experimental follow-up.

ChemMind brings conversations, papers, molecular structures and experimental data into a shared project. Researchers can inspect source passages, compare candidate experiments, record results and carry relevant findings into the next research question.

## What You Can Do

- Ask chemistry questions using project papers, images and data, with citations linked to source pages.
- Explore literature topics and reaction precedents, then review candidate substrates and experimental plans.
- Maintain project notes, hypotheses, reaction records and experimental feedback across conversations.
- Inspect research progress, model requests and the sources behind generated reports.

## First-time Setup

To use ChemMind's research workflows in an existing assistant without running the platform, use the [ChemMind Research skill and optional local tools](skills/chemmind-research/references/installation.md). The skill lives in `skills/chemmind-research`; it includes literature provenance, substrate exploration, experiment planning, local records and research exports. Host-specific plugin manifests and a shareable archive builder are included.

Running the web platform requires Node.js 20.19+ with npm, a running Docker installation with Compose, and curl. macOS also requires Miniforge or Conda; Linux requires Python 3, `python3-venv` and Bubblewrap.

1. From the repository root, install dependencies and start ChemMind:

   ```bash
   ./setup-auto-r.sh
   ./start-auto-r.sh
   ```

2. Open [localhost:4173](http://localhost:4173/).
3. In **Settings → Model API**, enter your provider's HTTPS URL, model name and API key. Select **Check connection**, then **Save settings**. Run `./start-auto-r.sh` again and recheck the connection in Settings.

See the [local setup guide](docs/local-setup.md) for download instructions, optional literature services and troubleshooting.

## Daily Use

| Action | Command |
| --- | --- |
| Start or restart | `./start-auto-r.sh` |
| Stop, keeping local data | `./stop-auto-r.sh` |
| Check setup prerequisites | `./setup-auto-r.sh --check` |

New installations and newly registered accounts start with an empty Chemistry Research program and no projects. Select **New project**, describe your research question and attach relevant files. Project notes and files are shared across its conversations. Review cited sources and proposed experiments before recording scientific conclusions.

## Documentation

- [Research chat and project memory](docs/chat-workspace.md)
- [Literature acquisition](docs/literature-acquisition.md) and [topic networks](docs/literature-topic-network.md)
- [Experimental results](docs/experimental-results.md) and [source review](docs/experiment-source-review.md)
- [Architecture](docs/architecture.md) and [API reference](docs/api.md)
- [Server deployment](deploy/public/README.md)

## Development

The repository contains the browser app in `apps/web`, the API and database services in `apps/api`, agent orchestration in `apps/agent`, and shared chemistry, modeling and research logic in `packages`.

```bash
npm test
```

See [test documentation](tests/README.md) for integration checks and their service requirements.

## Research Data

The research workbook is not imported into user workspaces automatically. Model suggestions and reports require researcher review; they are not experimental observations. ChemMind does not control laboratory equipment. Credentials, uploaded files, logs and generated runtime data remain outside Git.
