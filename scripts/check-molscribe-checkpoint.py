"""Inspect the verified official checkpoint with restricted, CPU-only loading."""
import hashlib
import ast
import argparse
import importlib.util
import json
from pathlib import Path
import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F

root = Path(__file__).resolve().parents[1] / "runtime/models/MolScribe-a0189776"
file = root / "swin_base_char_aux_1m680k.pth"
expected = "32821fa4ba8d17f9a92e374601438c5e757947dbf1141e9ad0ef51cccfa1c501"
if file.stat().st_size != 1134173494:
    raise ValueError("Unexpected checkpoint size")
digest = hashlib.sha256()
with file.open("rb") as stream:
    while block := stream.read(4 * 1024 * 1024):
        digest.update(block)
if digest.hexdigest() != expected:
    raise ValueError("Checkpoint hash differs from pinned upstream LFS object")
# No fallback to unrestricted pickle loading.
checkpoint = torch.load(file, map_location="cpu", weights_only=True, mmap=True)
if not isinstance(checkpoint, dict) or not all(key in checkpoint for key in ["args", "encoder", "decoder"]):
    raise ValueError("Unexpected checkpoint schema")
for group in ["encoder", "decoder"]:
    if not isinstance(checkpoint[group], dict) or not all(isinstance(name, str) and isinstance(value, torch.Tensor) for name, value in checkpoint[group].items()):
        raise ValueError("Model state must contain only named tensors")
project = Path(__file__).resolve().parents[1]
def local_module(name, relative):
    spec = importlib.util.spec_from_file_location(name, project / relative)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module
torch.set_num_threads(2)
swin = local_module("swin_compat", "services/document-parser/molscribe_swin_compat.py")
core = local_module("decoder_compat", "services/document-parser/molscribe_decoder_compat.py").load_decoder_modules()
vendor = project / "runtime/vendor/MolScribe-7296a304/molscribe"
interface = (vendor / "interface.py").read_bytes()
assert hashlib.sha256(interface).hexdigest() == "3b81bcd29473e1e05e69964abebfd36d33313b7ff49f02d3f4b033634555b10f"
owner = next(node for node in ast.parse(interface).body if isinstance(node, ast.ClassDef) and node.name == "MolScribe")
get_args = next(node for node in owner.body if isinstance(node, ast.FunctionDef) and node.name == "_get_args")
configuration = {"argparse": argparse}
exec(compile(ast.Module(body=[get_args], type_ignores=[]), str(vendor / "interface.py"), "exec"), configuration)
args = configuration["_get_args"](None, checkpoint["args"])
if args.encoder != "swin_base" or args.formats != ["chartok_coords", "edges"]:
    raise ValueError("Unsupported checkpoint architecture")
encoder = swin.load_encoder_module().swin_base(pretrained=False)
encoder.head = nn.Identity()
args.encoder_dim = encoder.num_features
model_source = (vendor / "model.py").read_bytes()
assert hashlib.sha256(model_source).hexdigest() == "4393ab6b57ecc45bddfacacdae1c322692d4ce7d0b6f2e935fe16368a80dd6ee"
names = {"TransformerDecoderBase", "TransformerDecoderAR", "GraphPredictor", "Decoder", "get_edge_prediction"}
definitions = [node for node in ast.parse(model_source).body if isinstance(node, (ast.ClassDef, ast.FunctionDef)) and node.name in names]
assert {node.name for node in definitions} == names
namespace = {"__name__": "checkpoint_shape_check", "np": np, "torch": torch, "nn": nn, "F": F, "TransformerDecoder": core.TransformerDecoder, "Embeddings": core.Embeddings, "PAD_ID": 0}
exec(compile(ast.Module(body=definitions, type_ignores=[]), str(vendor / "model.py"), "exec"), namespace)
vocabulary_size = checkpoint["decoder"]["module.decoder.chartok_coords.output_layer.weight"].shape[0]
tokenizer, _ = local_module("tokenizer_compat", "services/document-parser/molscribe_tokenizer_compat.py").load_tokenizer()
assert len(tokenizer) == vocabulary_size
decoder = namespace["Decoder"](args, {"chartok_coords": tokenizer})
def strict_load(model, state, prefix):
    if not all(key.startswith(prefix) for key in state):
        raise ValueError("Unexpected model state prefix")
    renamed = {key[len(prefix):]: value for key, value in state.items()}
    expected = model.state_dict()
    if set(renamed) != set(expected) or any(renamed[key].shape != expected[key].shape or renamed[key].dtype != expected[key].dtype for key in expected):
        raise ValueError("Checkpoint keys, shapes or dtypes differ from the adapter")
    model.load_state_dict(renamed, strict=True)
strict_load(encoder, checkpoint["encoder"], "module.transformer.")
strict_load(decoder, checkpoint["decoder"], "module.")
encoder.eval(); decoder.eval()
with torch.inference_mode():
    features, _ = encoder(torch.zeros(1, 3, 384, 384))
    branch = decoder.decoder["chartok_coords"]
    memory = branch.enc_transform(features)
    embedded, pad_mask = branch.dec_embedding(torch.ones(1, 1, 1, dtype=torch.long))
    branch.decoder.init_state(None, memory, None)
    hidden, *_ = branch.decoder(embedded, memory, tgt_pad_mask=pad_mask, step=0)
    logits = branch.output_layer(hidden)
assert list(logits.shape) == [1, 1, vocabulary_size] and torch.isfinite(logits).all()
print(json.dumps({"strictEncoderKeys": len(checkpoint["encoder"]), "strictDecoderKeys": len(checkpoint["decoder"]), "firstStepLogits": list(logits.shape), "vocabularyMappingVerified": True, "recognitionVerified": False}))
fields = ["encoder", "decoder", "input_size", "dec_num_layers", "dec_hidden_size", "dec_attn_heads", "coord_bins", "formats", "vocab_file", "enc_pos_emb"]
print(json.dumps({"sha256": expected, "restrictedLoad": True, "groups": list(checkpoint), "configuration": {key: getattr(args, key, None) for key in fields}, "states": {group: {"keys": len(checkpoint[group]), "elements": sum(value.numel() for value in checkpoint[group].values()), "shapes": {key: list(value.shape) for key, value in checkpoint[group].items() if "output_layer" in key or "word_lut" in key or "emb_luts" in key}} for group in ["encoder", "decoder"]}, "recognitionVerified": False}))
