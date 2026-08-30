# PaddleOCR Document Worker

This Worker processes one Harness-copied PDF inside the existing OS
ProcessSandbox. It uses explicit local PP-OCRv5 mobile English detection and
recognition model directories and performs no model download or network access
during execution.

The Worker returns page text, confidence and pixel bounding boxes only. Node
rechecks the source PDF hash, runtime/model/profile hashes, bounds and confidence
before an append-only OCR Run is eligible for held-out evaluation or researcher
source approval. OCR never infers molecular structures and never writes Evidence
or another formal scientific record.
