#!/usr/bin/env python3
"""Build a local, portable ChemMind skill/plugin distribution; never publish it."""
from pathlib import Path
import argparse
import hashlib
import json
import shutil
import subprocess
import tempfile
import zipfile


def build(output):
    repository = Path(__file__).resolve().parents[1]
    output = output.expanduser().resolve()
    if output.exists():
        raise ValueError(f"Output already exists: {output}")
    manifest = json.loads((repository / ".codex-plugin/plugin.json").read_text())
    package = json.loads((repository / "services/mcp-analysis/package.json").read_text())
    if manifest["version"] != package["version"]:
        raise ValueError("Plugin and tool package versions must agree before distribution.")
    license_file = repository / "LICENSE"
    for component in ("skills/chemmind-research", "services/mcp-analysis"):
        if (repository / component / "LICENSE").read_bytes() != license_file.read_bytes():
            raise ValueError(f"{component}/LICENSE must match the repository license.")
    with tempfile.TemporaryDirectory(prefix="chemmind-release-") as temporary:
        staging = Path(temporary)
        plugin = staging / "chemmind"
        plugin.mkdir()
        shutil.copyfile(license_file, plugin / "LICENSE")
        for name in (".codex-plugin", ".claude-plugin"):
            shutil.copytree(repository / name, plugin / name)
        shutil.copytree(repository / "skills/chemmind-research", plugin / "skills/chemmind-research",
                        ignore=shutil.ignore_patterns("__pycache__", "*.pyc", ".DS_Store"))
        installation = (repository / "skills/chemmind-research/references/installation.md").read_text(encoding="utf-8")
        (plugin / "INSTALL.md").write_text(installation.replace("(local-tools.md)", "(skills/chemmind-research/references/local-tools.md)"), encoding="utf-8")
        tools = plugin / "tools"
        tools.mkdir()
        result = subprocess.run(["npm", "pack", "--json", "--pack-destination", str(tools),
                                 "--cache", str(staging / "npm-cache")],
                                cwd=repository / "services/mcp-analysis", check=True, capture_output=True, text=True)
        packed = json.loads(result.stdout)
        if len(packed) != 1 or not (tools / packed[0]["filename"]).is_file():
            raise ValueError("npm did not produce the expected single package.")
        output.mkdir(parents=True)
        shutil.copytree(plugin, output / "chemmind")
        archive = output / f"chemmind-{manifest['version']}.zip"
        with zipfile.ZipFile(archive, "w", compression=zipfile.ZIP_DEFLATED) as bundle:
            for file in sorted(plugin.rglob("*")):
                if file.is_file():
                    bundle.write(file, file.relative_to(staging))
        deliverables = [archive, output / "chemmind/tools" / packed[0]["filename"]]
        (output / "SHA256SUMS").write_text("".join(
            f"{hashlib.sha256(file.read_bytes()).hexdigest()}  {file.relative_to(output)}\n"
            for file in deliverables), encoding="utf-8")
    return {"output": str(output), "archive": str(archive), "toolPackage": str(deliverables[1])}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    try:
        print(json.dumps(build(args.output), indent=2))
    except (OSError, ValueError, subprocess.CalledProcessError) as error:
        parser.exit(1, f"ChemMind release: {error}\n")
