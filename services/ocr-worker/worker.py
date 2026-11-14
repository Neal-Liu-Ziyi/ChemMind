#!/usr/bin/env python3
"""Bounded PaddleOCR document Worker for ChemMind.

The Node Harness copies one approved PDF into Sandbox inputs and sends one JSON
task on stdin. This process has no network, database, credential, approval, or
formal-record authority and emits one JSON result on stdout.
"""

from __future__ import annotations

import contextlib
import hashlib
import io
import json
import os
from pathlib import Path
import subprocess
import sys
import traceback
from typing import Any


WORKER_VERSION = "paddle-ocr-document-worker-v1"
PADDLE_AVX_PROBES = {
    "sysctl machdep.cpu.features | grep -i avx",
    "sysctl machdep.cpu.leaf7_features | grep -i avx",
}


class NoAvxProbe:
    returncode = 1

    def read(self) -> str:
        return ""

    def close(self) -> None:
        return None

    def communicate(self) -> tuple[bytes, bytes]:
        return b"", b""


class LibcVersionProbe:
    """Answer Paddle's exact glibc probe without starting a shell."""
    returncode = 0

    def communicate(self) -> tuple[bytes, bytes]:
        value = os.confstr('CS_GNU_LIBC_VERSION')
        if not value or not value.startswith('glibc '):
            raise RuntimeError('Unsupported Linux libc runtime')
        return value.split(' ', 1)[1].encode(), b''


@contextlib.contextmanager
def suppress_paddle_avx_shell_probe():
    original_os_popen = os.popen
    original_subprocess_popen = subprocess.Popen

    def safe_os_popen(command: str, *args: Any, **kwargs: Any) -> NoAvxProbe:
        if isinstance(command, str) and command in PADDLE_AVX_PROBES:
            return NoAvxProbe()
        raise PermissionError("unexpected subprocess probe during Paddle initialization")

    def safe_subprocess_popen(command: Any, *args: Any, **kwargs: Any) -> NoAvxProbe:
        if sys.platform == 'linux' and command == "ldd --version | awk '/ldd/{print $NF}'" and kwargs.get('shell') is True:
            return LibcVersionProbe()
        if isinstance(command, str) and command in PADDLE_AVX_PROBES and kwargs.get("shell") is True:
            return NoAvxProbe()
        raise PermissionError("unexpected subprocess probe during Paddle initialization")

    os.popen = safe_os_popen
    subprocess.Popen = safe_subprocess_popen
    try:
        yield
    finally:
        os.popen = original_os_popen
        subprocess.Popen = original_subprocess_popen


def required_text(value: Any, field: str) -> str:
    text = str(value or "").strip()
    if not text:
        raise ValueError(f"{field} is required")
    return text


def safe_site_packages(value: str) -> str:
    path = str(Path(value).resolve())
    allowed = ("/Users/Shared/AutoR/", "/opt/homebrew/", "/opt/auto-r/")
    runtime_prefix = Path(sys.prefix).resolve()
    runtime_site = runtime_prefix / "lib" / ("python%d.%d" % sys.version_info[:2]) / "site-packages"
    scoped_conda = runtime_prefix.name == "autoresearch" and runtime_prefix.parent.name == "envs" and runtime_prefix.parent.parent.name == "miniforge3" and path == str(runtime_site)
    if not any(path.startswith(prefix) for prefix in allowed) and not scoped_conda:
        raise ValueError("OCR site-packages path is outside the approved local runtime roots")
    return path


def image_hash(result: Any, document_sha256: str, page_number: int) -> str:
    try:
        images = result.img
        image = images.get("preprocessed_img") or images.get("ocr_res_img")
        body = image.mode.encode("ascii") + str(image.size).encode("ascii") + image.tobytes()
    except Exception:
        body = f"{document_sha256}:page:{page_number}".encode("ascii")
    return "sha256:" + hashlib.sha256(body).hexdigest()


def stage_error(stage: str, error: Exception) -> RuntimeError:
    frames = traceback.extract_tb(error.__traceback__)[-4:]
    locations = " > ".join(f"{Path(frame.filename).name}:{frame.lineno}:{frame.name}" for frame in frames)
    return RuntimeError(f"{stage}: {type(error).__name__}: {error}; at {locations}")


def execute(task: dict[str, Any]) -> dict[str, Any]:
    if task.get("workerVersion") != WORKER_VERSION:
        raise ValueError("workerVersion is not supported")
    document_id = required_text(task.get("documentId"), "documentId")
    document_sha256 = required_text(task.get("documentSha256"), "documentSha256")
    profile = task.get("profile")
    if not isinstance(profile, dict):
        raise ValueError("profile must be an object")
    site_packages = safe_site_packages(required_text(task.get("sitePackages"), "sitePackages"))
    if site_packages not in sys.path:
        sys.path.insert(0, site_packages)
    source_pdf = Path(__file__).resolve().parent.parent / "inputs" / "source.pdf"
    if not source_pdf.is_file():
        raise ValueError("Sandbox source PDF is unavailable")
    source_bytes = source_pdf.read_bytes()
    if hashlib.sha256(source_bytes).hexdigest() != document_sha256:
        raise ValueError("Sandbox source PDF hash does not match the Task")

    paddlex_cache = Path(__file__).resolve().parent / "paddlex-cache"
    paddlex_cache.mkdir(mode=0o700, exist_ok=False)
    os.environ["PADDLE_PDX_CACHE_HOME"] = str(paddlex_cache)

    try:
        with contextlib.redirect_stdout(sys.stderr):
            import paddleocr  # type: ignore
            from paddleocr import PaddleOCR  # type: ignore
    except Exception as error:
        raise stage_error("paddle-import", error) from error

    try:
        with suppress_paddle_avx_shell_probe(), contextlib.redirect_stdout(sys.stderr):
            pipeline = PaddleOCR(
                ocr_version="PP-OCRv5",
                lang="en",
                text_detection_model_name=required_text(profile.get("detectionModel"), "profile.detectionModel"),
                text_detection_model_dir=required_text(profile.get("detectionModelDir"), "profile.detectionModelDir"),
                text_recognition_model_name=required_text(profile.get("recognitionModel"), "profile.recognitionModel"),
                text_recognition_model_dir=required_text(profile.get("recognitionModelDir"), "profile.recognitionModelDir"),
                use_doc_orientation_classify=False,
                use_doc_unwarping=False,
                use_textline_orientation=False,
                device="cpu",
            )
    except Exception as error:
        raise stage_error("pipeline-init", error) from error
    try:
        with contextlib.redirect_stdout(sys.stderr):
            predictions = list(pipeline.predict(str(source_pdf), text_rec_score_thresh=float(profile["scoreThreshold"])))
    except Exception as error:
        raise stage_error("paddle-predict", error) from error

    max_pages = int(profile["maxPages"])
    if len(predictions) > max_pages:
        raise ValueError("OCR result exceeds the page limit")
    pages: list[dict[str, Any]] = []
    total_characters = 0
    for index, prediction in enumerate(predictions):
        payload = prediction.json
        data = payload.get("res", payload)
        page_number = int(data.get("page_index") if data.get("page_index") is not None else index) + 1
        raw_texts = data.get("rec_texts")
        raw_scores = data.get("rec_scores")
        raw_boxes = data.get("rec_boxes")
        texts = list(raw_texts) if raw_texts is not None else []
        scores = [float(value) for value in list(raw_scores)] if raw_scores is not None else []
        boxes = list(raw_boxes) if raw_boxes is not None else []
        count = min(len(texts), len(scores), len(boxes))
        items: list[dict[str, Any]] = []
        for item_index in range(count):
            text = str(texts[item_index] or "").strip()
            box = [float(value) for value in list(boxes[item_index])]
            score = scores[item_index]
            if not text or len(box) != 4 or score < float(profile["scoreThreshold"]):
                continue
            items.append({"text": text, "confidence": score, "boundingBox": box})
        text_content = "\n".join(item["text"] for item in items)
        if len(text_content) > int(profile["maxCharactersPerPage"]):
            raise ValueError("OCR page text exceeds the character limit")
        confidences = [item["confidence"] for item in items]
        page = {
            "pageNumber": page_number,
            "pageImageHash": image_hash(prediction, document_sha256, page_number),
            "textContent": text_content,
            "textItems": items,
            "meanConfidence": sum(confidences) / len(confidences) if confidences else 0.0,
            "minimumConfidence": min(confidences) if confidences else 0.0,
        }
        total_characters += len(text_content)
        pages.append(page)
    if total_characters > int(profile["maxTotalCharacters"]):
        raise ValueError("OCR document text exceeds the character limit")
    return {
        "workerVersion": WORKER_VERSION,
        "paddleOcrVersion": str(paddleocr.__version__),
        "documentId": document_id,
        "documentSha256": document_sha256,
        "profileHash": required_text(profile.get("profileHash"), "profile.profileHash"),
        "modelDigest": required_text(profile.get("modelDigest"), "profile.modelDigest"),
        "runtimeHash": required_text(profile.get("runtimeHash"), "profile.runtimeHash"),
        "pageCount": len(pages),
        "totalCharacters": total_characters,
        "pages": pages,
        "networkAuthority": False,
        "databaseAuthority": False,
        "formalRecordAuthority": False,
    }


def main() -> int:
    try:
        line = sys.stdin.readline()
        if not line or sys.stdin.readline():
            raise ValueError("exactly one JSON Task is required")
        task = json.loads(line)
        if not isinstance(task, dict):
            raise ValueError("Task must be an object")
        result = execute(task)
    except Exception as error:
        result = {"workerVersion": WORKER_VERSION, "status": "failed", "error": {"code": "OCR_WORKER_FAILED", "message": str(error)[:1000]}, "networkAuthority": False, "databaseAuthority": False, "formalRecordAuthority": False}
    sys.stdout.write(json.dumps(result, separators=(",", ":"), ensure_ascii=True) + "\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
