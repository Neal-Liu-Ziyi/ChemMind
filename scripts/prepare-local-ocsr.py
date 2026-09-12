"""Prepare pinned public OCSR assets outside the shared Python environment."""
import hashlib
import json
from pathlib import Path
from huggingface_hub import snapshot_download

MODEL = "UniParser/MolParser-Mobile"
REVISION = "10017d84555dedc7e5fe897fe6ad80a448dd3be2"
FILES = ["README.md", "config.json", "generation_config.json", "model.safetensors",
         "modeling_molparser_mobile.py", "image_processing_molparser_mobile.py",
         "processing_molparser_mobile.py", "tokenization_molparser_mobile.py",
         "preprocessor_config.json", "processor_config.json", "tokenizer_config.json", "vocab.txt"]

if __name__ == "__main__":
    root = Path(__file__).resolve().parents[1] / "runtime/models/molparser-mobile"
    snapshot_download(MODEL, revision=REVISION, local_dir=root, allow_patterns=FILES,
                      token=False, max_workers=3)
    hashes = {}
    for name in FILES:
        with (root / name).open("rb") as handle:
            hashes[name] = hashlib.file_digest(handle, "sha256").hexdigest()
    manifest = {"model": MODEL, "revision": REVISION, "license": "cc-by-nc-sa-4.0",
                "scope": "non-commercial local research evaluation", "files": hashes}
    (root / "auto-r-manifest.json").write_text(json.dumps(manifest, indent=2)+"\n")
    print(json.dumps({"directory": str(root), "model": MODEL, "revision": REVISION}))
    detector = root.parent / "moldet-v2"
    detector_files = ["README.md", "moldet_v2_yolo11n_640_general.onnx"]
    revision = "88b3836ae4fe692dd2d4c123b4aa0d4a5039eb75"
    snapshot_download("UniParser/MolDetv2", revision=revision, local_dir=detector,
                      allow_patterns=detector_files, token=False, max_workers=2)
    hashes = {}
    for name in detector_files:
        with (detector / name).open("rb") as handle:
            hashes[name] = hashlib.file_digest(handle, "sha256").hexdigest()
    (detector / "auto-r-manifest.json").write_text(json.dumps({"model": "UniParser/MolDetv2",
        "revision": revision, "license": "cc-by-nc-sa-4.0", "files": hashes}, indent=2)+"\n")
    print(json.dumps({"directory": str(detector), "model": "UniParser/MolDetv2", "revision": revision}))
