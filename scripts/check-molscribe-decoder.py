"""Validate actual decoder operations in shared Python; no weights or training."""
import hashlib
import importlib.util
import json
from pathlib import Path
import sys
import torch

if sys.version_info[:2] != (3, 11):
    raise RuntimeError("Use the shared Python 3.11 environment")
root = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("molscribe_decoder_compat", root / "services/document-parser/molscribe_decoder_compat.py")
adapter = importlib.util.module_from_spec(spec)
spec.loader.exec_module(adapter)
modules = adapter.load_decoder_modules()
torch.set_num_threads(2)
torch.manual_seed(0)
decoder = modules.TransformerDecoder(num_layers=6, d_model=256, heads=8, d_ff=1024, copy_attn=False, self_attn_type="scaled-dot", dropout=0., attention_dropout=0., max_relative_positions=0, aan_useffn=False, full_context_alignment=False, alignment_layer=0, alignment_heads=0, pos_ffn_activation_fn="gelu").eval()
embedding = modules.Embeddings(word_vec_size=256, word_vocab_size=128, word_padding_idx=0, position_encoding=True, dropout=0.).eval()
memory = torch.randn(2, 144, 256)
tokens = torch.randint(1, 128, (2, 7, 1))
mask = torch.zeros(2, 1, 144, dtype=torch.bool)
mask[:, :, -16:] = True
with torch.inference_mode():
    encoded = embedding(tokens)
    assert list(encoded.shape) == [2, 7, 256]
    full, _, hidden = decoder(encoded, memory, src_pad_mask=mask)
    assert list(full.shape) == [2, 7, 256] and len(hidden) == 6 and torch.isfinite(full).all()
    decoder.init_state(None, memory, None)
    outputs = [decoder(encoded[:, i:i+1], memory, src_pad_mask=mask, step=i)[0] for i in range(7)]
    incremental = torch.cat(outputs, dim=1)
    torch.testing.assert_close(incremental, full, atol=1e-5, rtol=1e-5)
    decoder.init_state(None, memory, None)
    for i in range(2):
        decoder(encoded[:, i:i+1], memory, src_pad_mask=mask, step=i)
    order = torch.tensor([1, 0])
    decoder.map_state(lambda value, dim: value.index_select(dim, order))
    swapped = decoder(encoded.index_select(0, order)[:, 2:3], memory.index_select(0, order), src_pad_mask=mask.index_select(0, order), step=2)[0]
    torch.testing.assert_close(swapped, full.index_select(0, order)[:, 2:3], atol=1e-5, rtol=1e-5)
keys = [(name, list(value.shape)) for name, value in decoder.state_dict().items()]
assert "onmt" not in sys.modules
print(json.dumps({"output": list(full.shape), "layers": len(hidden), "cachedMaxError": float((incremental-full).abs().max()), "cacheReorderVerified": True, "stateLayoutHash": hashlib.sha256(json.dumps(keys).encode()).hexdigest(), "frameworkInstalled": False, "weightsLoaded": False, "moleculeRecognitionVerified": False}))
