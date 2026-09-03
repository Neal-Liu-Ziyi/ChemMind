#!/usr/bin/env bash

set -euo pipefail

if [[ "$(uname -s)" == "Linux" ]]; then
  DEFAULT_PYTHON_BIN="/usr/bin/python3"
else
  DEFAULT_PYTHON_BIN="/Library/Developer/CommandLineTools/usr/bin/python3"
fi
PYTHON_BIN="${AUTO_R_PADDLE_OCR_PYTHON:-$DEFAULT_PYTHON_BIN}"
INSTALL_ROOT="${AUTO_R_PADDLE_OCR_INSTALL_ROOT:-/Users/Shared/AutoR/paddleocr}"
INSTALL_MODE="${AUTO_R_PADDLE_OCR_INSTALL_MODE:-target}"
SITE_PACKAGES="${AUTO_R_PADDLE_OCR_SITE_PACKAGES:-$INSTALL_ROOT/site-packages}"
MODEL_ROOT="$INSTALL_ROOT/models"
DETECTION_DIR="$MODEL_ROOT/PP-OCRv5_mobile_det"
RECOGNITION_DIR="$MODEL_ROOT/en_PP-OCRv5_mobile_rec"
DETECTION_URL="https://paddle-model-ecology.bj.bcebos.com/paddlex/official_inference_model/paddle3.0.0/PP-OCRv5_mobile_det_infer.tar"
RECOGNITION_URL="https://paddle-model-ecology.bj.bcebos.com/paddlex/official_inference_model/paddle3.0.0/en_PP-OCRv5_mobile_rec_infer.tar"

if [[ ! -x "$PYTHON_BIN" ]]; then
  echo "Configured PaddleOCR Python executable is unavailable: $PYTHON_BIN"
  exit 1
fi

case "$INSTALL_ROOT" in
  /Users/Shared/AutoR/*|/opt/homebrew/*|/opt/auto-r/*) ;;
  *)
    echo "PaddleOCR install root must be under /Users/Shared/AutoR, /opt/homebrew or /opt/auto-r."
    exit 1
    ;;
esac

mkdir -p "$SITE_PACKAGES" "$MODEL_ROOT"

if [[ "$INSTALL_MODE" == "environment" ]]; then
  expected_site_packages="$("$PYTHON_BIN" -I -c 'import sysconfig; print(sysconfig.get_paths()["purelib"])')"
  if [[ "$SITE_PACKAGES" != "$expected_site_packages" ]]; then
    echo "Configured site-packages does not belong to the managed Python environment."
    exit 1
  fi
  "$PYTHON_BIN" -m pip install --upgrade \
    --index-url "https://www.paddlepaddle.org.cn/packages/stable/cpu/" \
    "paddlepaddle==3.2.1"
  "$PYTHON_BIN" -m pip install --upgrade \
    -r "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/environments/paddleocr-requirements.txt"
elif [[ "$INSTALL_MODE" == "target" ]]; then
  "$PYTHON_BIN" -m pip install --upgrade --target "$SITE_PACKAGES" \
    --index-url "https://www.paddlepaddle.org.cn/packages/stable/cpu/" \
    "paddlepaddle==3.2.1"
  "$PYTHON_BIN" -m pip install --upgrade --target "$SITE_PACKAGES" \
    -r "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/environments/paddleocr-requirements.txt"
else
  echo "AUTO_R_PADDLE_OCR_INSTALL_MODE must be environment or target."
  exit 1
fi

install_model() {
  local model_url="$1"
  local extracted_name="$2"
  local destination="$3"

  if [[ -f "$destination/inference.json" || -f "$destination/inference.pdmodel" ]]; then
    return 0
  fi
  local temp_dir
  temp_dir="$(mktemp -d)"
  curl -fL --retry 3 --connect-timeout 20 "$model_url" -o "$temp_dir/model.tar"
  "$PYTHON_BIN" - "$temp_dir/model.tar" "$temp_dir" <<'PY'
import os
from pathlib import Path
import sys
import tarfile

archive_path, destination = sys.argv[1:]
destination_path = Path(destination).resolve()
with tarfile.open(archive_path, "r") as archive:
    for member in archive.getmembers():
        target = (destination_path / member.name).resolve()
        if target != destination_path and destination_path not in target.parents:
            raise SystemExit("Model archive contains a path escape")
        if member.issym() or member.islnk() or member.isdev():
            raise SystemExit("Model archive contains an unsupported link or device")
    archive.extractall(destination_path)
PY
  if [[ ! -d "$temp_dir/$extracted_name" ]]; then
    echo "Downloaded model archive did not contain $extracted_name"
    exit 1
  fi
  if [[ -e "$destination" ]]; then
    echo "Incomplete model destination already exists and was not overwritten: $destination"
    exit 1
  fi
  mv "$temp_dir/$extracted_name" "$destination"
}

install_model "$DETECTION_URL" "PP-OCRv5_mobile_det_infer" "$DETECTION_DIR"
install_model "$RECOGNITION_URL" "en_PP-OCRv5_mobile_rec_infer" "$RECOGNITION_DIR"

"$PYTHON_BIN" -I - "$SITE_PACKAGES" "$DETECTION_DIR" "$RECOGNITION_DIR" <<'PY'
import json
from pathlib import Path
import sys

site_packages, detection_dir, recognition_dir = sys.argv[1:]
sys.path.insert(0, site_packages)
import paddle
import paddleocr

for model_dir in (detection_dir, recognition_dir):
    if not Path(model_dir).is_dir() or not any(Path(model_dir).iterdir()):
        raise SystemExit(f"Model directory is unavailable: {model_dir}")

print(json.dumps({
    "python": sys.version.split()[0],
    "paddle": paddle.__version__,
    "paddleocr": paddleocr.__version__,
    "sitePackages": site_packages,
    "detectionModelDir": detection_dir,
    "recognitionModelDir": recognition_dir,
}, indent=2))
PY

echo "PaddleOCR Worker runtime installed."
echo "AUTO_R_PADDLE_OCR_PYTHON=$PYTHON_BIN"
echo "AUTO_R_PADDLE_OCR_SITE_PACKAGES=$SITE_PACKAGES"
echo "AUTO_R_PADDLE_OCR_MODEL_ROOT=$MODEL_ROOT"
echo "AUTO_R_ENABLE_PADDLE_OCR=false"
