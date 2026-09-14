"""Load hash-pinned inference definitions without importing training frameworks.

The selected upstream class/function bodies are unmodified. Licenses remain
in the vendor checkouts. This neither installs nor pretends to install onmt.
"""
import ast
import hashlib
import math
from pathlib import Path
from types import SimpleNamespace
import warnings

import torch
import torch.nn as nn
import torch.nn.functional as F

ROOT = Path(__file__).resolve().parents[2] / "runtime/vendor"
SOURCES = [
    ("OpenNMT-py-2.2.0/onmt/utils/misc.py", "deaec0ea2619844f909721e479259240f19e0375ade0fc979f67beee31a97955", ["sequence_mask", "generate_relative_positions_matrix", "relative_matmul"]),
    ("OpenNMT-py-2.2.0/onmt/modules/util_class.py", "5a94328563b1d7be325a169589802bda4089b64108e0302143d413ff152b6a72", ["Elementwise"]),
    ("OpenNMT-py-2.2.0/onmt/decoders/decoder.py", "95fe3d8cf20c23090a08c7e9feaf13fc8bca8e52570777a1400cc0be5c54d26c", ["DecoderBase"]),
    ("OpenNMT-py-2.2.0/onmt/modules/position_ffn.py", "a9de4aa971d700927c3a0f78aaa7cce4621ae96dbd27f5c124250c37015e92b1", ["ActivationFunction", "ACTIVATION_FUNCTIONS", "PositionwiseFeedForward"]),
    ("OpenNMT-py-2.2.0/onmt/modules/multi_headed_attn.py", "2faa727affb34409da736cbb0090f9a8863ff474c41ac89e33b034a269e7e15d", ["MultiHeadedAttention"]),
    ("OpenNMT-py-2.2.0/onmt/modules/average_attn.py", "1714558e9c38a9ed8f87a9715a75fb4a9d310810a7615b7c6a104a3002c3e9ca", ["AverageAttention"]),
    ("MolScribe-7296a304/molscribe/transformer/embedding.py", "8b25c0c79f175bb404e8ddd49d9bcf015e25d71d7e829348394df43209484024", ["SequenceTooLongError", "PositionalEncoding", "Embeddings"]),
    ("MolScribe-7296a304/molscribe/transformer/decoder.py", "92eefb877de0158a216878c4caae274d3fab3ec6e1c4dc5262923d269987931d", ["TransformerDecoderLayerBase", "TransformerDecoderLayer", "TransformerDecoderBase", "TransformerDecoder"]),
]


def load_decoder_modules():
    namespace = {"__name__": "auto_r_molscribe_decoder", "torch": torch, "nn": nn, "F": F, "math": math, "warnings": warnings}
    for relative, expected_hash, names in SOURCES:
        file = ROOT / relative
        raw = file.read_bytes()
        if hashlib.sha256(raw).hexdigest() != expected_hash:
            raise ValueError(f"Unreviewed decoder source: {relative}")
        nodes, found = [], set()
        for node in ast.parse(raw).body:
            name = node.name if isinstance(node, (ast.ClassDef, ast.FunctionDef)) else node.targets[0].id if isinstance(node, ast.Assign) and len(node.targets) == 1 and isinstance(node.targets[0], ast.Name) else None
            if name in names:
                nodes.append(node)
                found.add(name)
        if found != set(names):
            raise ValueError(f"Decoder source layout changed: {relative}")
        exec(compile(ast.Module(body=nodes, type_ignores=[]), str(file), "exec"), namespace)
    return SimpleNamespace(TransformerDecoder=namespace["TransformerDecoder"], Embeddings=namespace["Embeddings"])
