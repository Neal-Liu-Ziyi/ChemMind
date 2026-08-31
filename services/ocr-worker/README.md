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

Install the isolated runtime only after host authorization:

```sh
./install-paddleocr-worker.sh
```

The installer writes only `/Users/Shared/AutoR/paddleocr`. Configure the four
`AUTO_R_*PADDLE_OCR*` values shown in `.env.example`; keep execution disabled
until an exact held-out Set and deployment decision exist.

The real integration test is default-skipped and requires two existing
image-only chemistry PDFs:

```sh
RUN_REAL_PADDLE_OCR_TESTS=1 \
AUTO_R_OCR_HELDOUT_ONE=/absolute/heldout-one.pdf \
AUTO_R_OCR_HELDOUT_TWO=/absolute/heldout-two.pdf \
node --env-file-if-exists=.env --test tests/paddle-ocr-real-integration.test.mjs
```

It creates and removes `auto_r_ocr_test`, runs both held-out Cases through the
OS ProcessSandbox, activates only the exact passing Profile inside that isolated
database, then verifies an ordinary Run, researcher source approval, search,
Evidence coordinates and fresh-process replay. It never activates the main
database or copies evaluation documents into a production Program.
