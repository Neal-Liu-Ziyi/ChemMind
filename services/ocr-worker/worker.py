#!/usr/bin/env python3
"""Bounded PaddleOCR document Worker for Auto R.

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
import sys
from typing import Any


WORKER_VERSION = "paddle-ocr-document-worker-v1"


def required_text(value: Any, field: str) -> str:
    text = str(value or "").strip()
    if not text:
        raise ValueError(f"{field} is required")
    return text


def safe_site_packages(value: str) -> str:
    path = str(Path(value).resolve())
    allowed = ("/Users/Shared/AutoR/", "/opt/homebrew/")
    if not any(path.startswith(prefix) for prefix in allowed):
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

    with contextlib.redirect_stdout(sys.stderr):
        import paddleocr  # type: ignore
        from paddleocr import PaddleOCR  # type: ignore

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
        predictions = list(pipeline.predict(str(source_pdf), text_rec_score_thresh=float(profile["scoreThreshold"])))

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
