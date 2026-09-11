"""Download a pinned public model; run in the shared autoresearch environment."""
import hashlib
import json
from pathlib import Path

from huggingface_hub import snapshot_download

MODEL = "Qwen/Qwen3-Reranker-0.6B"
REVISION = "e61197ed45024b0ed8a2d74b80b4d909f1255473"
FILES = ["config.json", "generation_config.json", "model.safetensors",
         "tokenizer.json", "tokenizer_config.json", "merges.txt", "vocab.json"]
root = Path(__file__).resolve().parents[1] / "runtime/models/qwen3-reranker-0.6b"

if __name__ == "__main__":
    snapshot_download(MODEL, revision=REVISION, local_dir=root, allow_patterns=FILES,
                      token=False, max_workers=3)
    hashes = {}
    for name in FILES:
        with (root / name).open("rb") as handle:
            hashes[name] = hashlib.file_digest(handle, "sha256").hexdigest()
    manifest = {"model": MODEL, "revision": REVISION, "files": hashes}
    (root / "auto-r-manifest.json").write_text(json.dumps(manifest, indent=2)+"\n")
    print(json.dumps({"directory": str(root), "model": MODEL, "revision": REVISION}))
