"""Offline JSON-lines Qwen reranker. No generated text or source text in responses."""
import hashlib
import json
import os
from pathlib import Path
import sys
import time

os.environ["HF_HUB_OFFLINE"] = "1"
os.environ["TRANSFORMERS_OFFLINE"] = "1"
os.environ["TOKENIZERS_PARALLELISM"] = "false"

MODEL = "Qwen/Qwen3-Reranker-0.6B"
REVISION = "e61197ed45024b0ed8a2d74b80b4d909f1255473"
MAX_TOKENS = 4096
PREFIX = '<|im_start|>system\nJudge whether the Document meets the requirements based on the Query and the Instruct provided. Note that the answer can only be "yes" or "no".<|im_end|>\n<|im_start|>user\n'
SUFFIX = '<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\n'
INSTRUCTION = 'Given a chemistry literature question, retrieve passages that provide evidence relevant to answering it, including relevant contrary findings. Relevance does not establish an experimental relationship.'


def check_manifest(directory):
    manifest = json.loads((directory / "auto-r-manifest.json").read_text())
    if manifest.get("model") != MODEL or manifest.get("revision") != REVISION:
        raise ValueError("RERANK_MODEL_VERSION")
    expected = {"config.json", "generation_config.json", "model.safetensors", "tokenizer.json",
                "tokenizer_config.json", "merges.txt", "vocab.json"}
    if set(manifest.get("files", {})) != expected:
        raise ValueError("RERANK_MODEL_FILES")
    for name, digest in manifest["files"].items():
        with (directory / name).open("rb") as handle:
            if hashlib.file_digest(handle, "sha256").hexdigest() != digest:
                raise ValueError("RERANK_MODEL_HASH")
    return hashlib.sha256(json.dumps(manifest, sort_keys=True).encode()).hexdigest()


def validate_request(request):
    query, candidates = request.get("query"), request.get("candidates")
    if not isinstance(query, str) or not query.strip() or len(query) > 2000:
        raise ValueError("RERANK_INVALID_QUERY")
    if not isinstance(candidates, list) or not 1 <= len(candidates) <= 100:
        raise ValueError("RERANK_INVALID_CANDIDATES")
    ids = set()
    for candidate in candidates:
        if not isinstance(candidate.get("id"), str) or not candidate["id"] or len(candidate["id"]) > 200 or candidate["id"] in ids:
            raise ValueError("RERANK_INVALID_ID")
        ids.add(candidate["id"])
        if not isinstance(candidate.get("text"), str) or not candidate["text"].strip() or len(candidate["text"]) > 16000:
            raise ValueError("RERANK_INVALID_TEXT")
    return query, candidates


def main():
    import torch
    from transformers import AutoModelForCausalLM, AutoTokenizer
    torch.set_num_threads(4)
    directory = Path(sys.argv[1]).resolve()
    manifest_hash = check_manifest(directory)
    requested = sys.argv[2] if len(sys.argv) > 2 else "auto"
    if requested not in {"auto", "cpu", "mps"}:
        raise ValueError("RERANK_INVALID_DEVICE")
    device = "mps" if requested != "cpu" and torch.backends.mps.is_available() else "cpu"
    tokenizer = AutoTokenizer.from_pretrained(directory, local_files_only=True, trust_remote_code=False, padding_side="left")
    model = AutoModelForCausalLM.from_pretrained(directory, local_files_only=True, trust_remote_code=False,
                                                torch_dtype=torch.float32, attn_implementation="sdpa").to(device).eval()
    prefix, suffix = tokenizer.encode(PREFIX, add_special_tokens=False), tokenizer.encode(SUFFIX, add_special_tokens=False)
    yes, no = tokenizer.convert_tokens_to_ids("yes"), tokenizer.convert_tokens_to_ids("no")
    print(json.dumps({"ready": True, "model": MODEL, "revision": REVISION, "manifestHash": manifest_hash,
                      "device": device, "maxTokens": MAX_TOKENS}), flush=True)
    for line in sys.stdin:
        request_id = None
        try:
            if len(line) > 1700000:
                raise ValueError("RERANK_INPUT_LIMIT")
            request = json.loads(line)
            request_id = request.get("requestId")
            query, candidates = validate_request(request)
            started = time.monotonic()
            scores, excluded, tokens = [], [], 0
            for candidate in candidates:
                body = f"<Instruct>: {INSTRUCTION}\n<Query>: {query}\n<Document>: {candidate['text']}"
                encoded = prefix + tokenizer.encode(body, add_special_tokens=False) + suffix
                if len(encoded) > MAX_TOKENS:
                    excluded.append(candidate["id"])
                    continue
                ids = torch.tensor([encoded], device=device)
                with torch.inference_mode():
                    logits = model(input_ids=ids, attention_mask=torch.ones_like(ids), use_cache=False, logits_to_keep=1).logits[0, -1]
                    score = torch.softmax(torch.stack([logits[no], logits[yes]]).float(), dim=0)[1].item()
                if not 0 <= score <= 1:
                    raise ValueError("RERANK_NONFINITE_SCORE")
                scores.append({"id": candidate["id"], "score": score})
                tokens += len(encoded)
            print(json.dumps({"requestId": request_id, "scores": scores, "excluded": excluded,
                              "inputTokens": tokens, "durationMs": round((time.monotonic()-started)*1000)}), flush=True)
        except Exception as error:
            code = str(error) if isinstance(error, ValueError) and str(error).startswith("RERANK_") else "RERANK_INFERENCE_FAILED"
            print(json.dumps({"requestId": request_id, "error": code}), flush=True)


if __name__ == "__main__":
    try:
        main()
    except Exception:
        print(json.dumps({"error": "RERANK_START_FAILED"}), flush=True)
        sys.exit(1)
