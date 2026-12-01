# Installation and distribution

The skill runs in an existing assistant. It does not require the ChemMind web application, a project account, Docker, PostgreSQL or a ChemMind model key. The host assistant provides reasoning and any search integration. Optional local computations use Node.js; the research-record helpers use Python.

## Use the skill alone

Copy the complete `skills/chemmind-research` directory, including `references/` and `scripts/`, into a skill location supported by your host. Do not copy only `SKILL.md`.

For current Codex, the documented user location is `~/.agents/skills/` and a project location is `.agents/skills/`. Preserve an existing installation rather than blindly overwriting it. An existing Codex skill installer can also install the `skills/chemmind-research` path from this GitHub repository once the change is published.

For example, from the repository or extracted distribution, with no existing destination:

```sh
mkdir -p "$HOME/.agents/skills"
test ! -e "$HOME/.agents/skills/chemmind-research" && cp -R skills/chemmind-research "$HOME/.agents/skills/chemmind-research"
```

Invoke `$chemmind-research` in Codex, or select it in the host's skill interface. If it is not discovered after installation, refresh/restart the host. Other clients may use different installation paths and invocation syntax.

Example request:

> Use ChemMind Research to examine these papers and experimental tables. Keep the stated fixed reaction components, compare the next substrate candidates, and prepare an English evidence ledger, proposed condition matrix and research summary. Preserve missing data and uncertainty.

Python 3.11+ is required for the scripts. PDF text extraction needs `pymupdf`; Excel import/export needs `openpyxl`. Check the user's existing environment before adding either package. Without these optional dependencies, text/DOCX sources, local search, records, Markdown/HTML/CSV and JSON exports still work.

## Host plugin packaging

This repository contains two **separate host manifests**:

- `.codex-plugin/plugin.json`: points Codex to `./skills/` using its plugin format.
- `.claude-plugin/plugin.json`: uses Claude Code's standard `skills/` discovery layout. To load locally, start `claude --plugin-dir /absolute/path/to/repository-or-extracted-plugin` and invoke `/chemmind:chemmind-research`.

The manifests package the skill; they do not silently install dependencies, edit global settings or enable a server. A manifest inspection is not a live installation test of every client release. Client-specific loading and MCP support should be checked in the target host. The standalone script and stdio runtime tests are separate from that UI check.

Format references: [Codex skills](https://developers.openai.com/codex/skills/) and [Claude Code plugin manifest](https://code.claude.com/docs/en/plugins-reference). Do not treat either manifest as a universal plugin standard.

## Install optional local computational tools

Node.js 20.19+ is required. The package is built from this repository; these instructions do **not** assume it has been published to npm.

From a source checkout:

```sh
npm --prefix services/mcp-analysis install
npm --prefix services/mcp-analysis run build
node services/mcp-analysis/cli.mjs list
```

The tools package has its own locked dependencies. Its build copies the authoritative chemistry, modeling and priority source files into the distribution and records their hashes; generated copies are not separately maintained implementations.

For the downloadable distribution, from the extracted plugin root:

```sh
npm install --prefix ./tools-runtime ./tools/chemmind-standalone-tools-1.0.0.tgz
./tools-runtime/node_modules/.bin/chemmind-tools list
```

Installation may need the npm registry to obtain dependencies. After installation, the bundled computations run locally without provider credentials or network access. Keep the absolute installation path for host configuration. Source acquisition still needs the host's separate search/network tools.

## Optional MCP connection

Start the server with absolute paths in the host's stdio MCP settings:

```json
{
  "mcpServers": {
    "chemmind": {
      "command": "/absolute/path/to/node",
      "args": [
        "/absolute/path/to/tools-runtime/node_modules/@chemmind/standalone-tools/server.mjs",
        "--chemistry", "--priority", "--modeling"
      ]
    }
  }
}
```

The object above is for clients accepting the `mcpServers` JSON shape. Codex's configuration uses TOML instead:

```toml
[mcp_servers.chemmind]
command = "/absolute/path/to/node"
args = ["/absolute/path/to/tools-runtime/node_modules/@chemmind/standalone-tools/server.mjs", "--chemistry", "--priority", "--modeling"]
```

Adapt paths to the actual installation. Configure only the requested host; do not replace unrelated settings. For a source checkout, the server path is `services/mcp-analysis/server.mjs`. Omitting the three flags exposes only `check_data` and `analyze_yields`, matching the existing platform integration. With all flags, fourteen tools are available.

Stdio is the default. `--http` is an optional loopback-only `/mcp` endpoint on port 4181 (`MCP_EXAMPLE_PORT` changes the port). It is not a public authenticated service. The platform's authenticated `/mcp` gateway is a different, optional integration and is not needed here.

Read [local-tools.md](local-tools.md) for record schemas and research usage. Use `chemmind-tools describe --tool TOOL_NAME` for an exact executable input schema; `list` returns every tool. The package README documents the structured modeling source contract.

## Build a shareable archive

From the repository, run its release builder with the configured project Python:

```sh
python scripts/build-chemmind-release.py --output dist/chemmind-release
```

The destination must be new. The builder creates `chemmind/` with the skill, both manifests, installation instructions and an independent npm archive, plus `chemmind-1.0.0.zip` and SHA-256 checksums. It excludes local research outputs, credentials, dependencies, paper files and platform runtime state. It does not publish or upload the release.

For Bayesian condition optimization, also enable `--optimization` and configure `AUTO_R_PYTHON_EXECUTABLE` to an existing Python runtime with NumPy and SciPy. See [bayesian-optimization.md](bayesian-optimization.md). Other tool groups are unaffected.
