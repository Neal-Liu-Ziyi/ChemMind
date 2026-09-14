"""Development MolScribe neural inference; chemical reconstruction is separate."""
import argparse
import ast
import hashlib
import importlib.util
from pathlib import Path
import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F

ROOT = Path(__file__).resolve().parents[2]
VENDOR = ROOT / "runtime/vendor/MolScribe-7296a304/molscribe"
WEIGHT_HASH = "32821fa4ba8d17f9a92e374601438c5e757947dbf1141e9ad0ef51cccfa1c501"


def component(name):
    spec = importlib.util.spec_from_file_location(name, Path(__file__).with_name(name + ".py"))
    module = importlib.util.module_from_spec(spec); spec.loader.exec_module(module)
    return module


def definitions(file, checksum, names, namespace):
    raw = file.read_bytes()
    if hashlib.sha256(raw).hexdigest() != checksum:
        raise ValueError(f"Unreviewed source: {file.name}")
    nodes, found = [], set()
    for node in ast.parse(raw).body:
        name = node.name if isinstance(node, (ast.ClassDef, ast.FunctionDef)) else node.targets[0].id if isinstance(node, ast.Assign) and len(node.targets) == 1 and isinstance(node.targets[0], ast.Name) else None
        if name in names:
            nodes.append(node); found.add(name)
    if found != set(names):
        raise ValueError("Source declaration mismatch")
    exec(compile(ast.Module(body=nodes, type_ignores=[]), str(file), "exec"), namespace)


def strict_load(module, source, prefix):
    if not all(name.startswith(prefix) for name in source):
        raise ValueError("Unexpected weight prefix")
    renamed = {name[len(prefix):]: value for name, value in source.items()}
    target = module.state_dict()
    if set(renamed) != set(target) or any(renamed[name].shape != target[name].shape or renamed[name].dtype != target[name].dtype for name in target):
        raise ValueError("Weight keys/shapes/dtypes do not match")
    module.load_state_dict(renamed, strict=True)


class MolScribeNeural:
    def __init__(self):
        file = ROOT / "runtime/models/MolScribe-a0189776/swin_base_char_aux_1m680k.pth"
        if file.stat().st_size != 1134173494:
            raise ValueError("Unexpected checkpoint size")
        digest = hashlib.sha256()
        with file.open('rb') as stream:
            while block := stream.read(4 * 1024 * 1024):
                digest.update(block)
        if digest.hexdigest() != WEIGHT_HASH:
            raise ValueError("Checkpoint hash changed")
        checkpoint = torch.load(file, map_location='cpu', weights_only=True, mmap=True)
        interface = (VENDOR / 'interface.py').read_bytes()
        if hashlib.sha256(interface).hexdigest() != '3b81bcd29473e1e05e69964abebfd36d33313b7ff49f02d3f4b033634555b10f':
            raise ValueError('Interface source changed')
        owner = next(n for n in ast.parse(interface).body if isinstance(n, ast.ClassDef) and n.name == 'MolScribe')
        method = next(n for n in owner.body if isinstance(n, ast.FunctionDef) and n.name == '_get_args')
        args_scope = {'argparse': argparse}
        exec(compile(ast.Module(body=[method], type_ignores=[]), str(VENDOR / 'interface.py'), 'exec'), args_scope)
        args = args_scope['_get_args'](None, checkpoint['args'])
        if args.encoder != 'swin_base' or args.formats != ['chartok_coords', 'edges'] or args.coord_bins != 64 or not args.sep_xy or args.continuous_coords:
            raise ValueError('Unsupported checkpoint configuration')
        self.preprocess = component('molscribe_preprocess').preprocess_rgb
        self.tokenizer, _ = component('molscribe_tokenizer_compat').load_tokenizer()
        core = component('molscribe_decoder_compat').load_decoder_modules()
        namespace = {'__name__': 'auto_r_molscribe_neural', 'np': np, 'torch': torch, 'nn': nn, 'F': F, 'PAD_ID': 0, 'SOS_ID': 1, 'EOS_ID': 2, 'MASK_ID': 4, 'TransformerDecoder': core.TransformerDecoder, 'Embeddings': core.Embeddings}
        definitions(VENDOR / 'utils.py', '0a12831f3980b2140e85c47122a5d53304c2a529241d8601bb384239dbeefcc4', ['FORMAT_INFO'], namespace)
        definitions(VENDOR / 'inference/decode_strategy.py', '80260d62d65d82613911b014260f28cc3ad859d7b3c4046c2e0382054acecc11', ['DecodeStrategy'], namespace)
        definitions(VENDOR / 'inference/greedy_search.py', 'c0c9fe9b8523780c2073800d530eb56584b00c86efb33bdff32c31a26bfcb0e7', ['sample_with_temperature', 'GreedySearch'], namespace)
        definitions(VENDOR / 'inference/beam_search.py', '97bc0b569850a5f53fb900e7ee38f8028490d27d36481802a950b3d77d38e2e0', ['BeamSearch'], namespace)
        definitions(VENDOR / 'model.py', '4393ab6b57ecc45bddfacacdae1c322692d4ce7d0b6f2e935fe16368a80dd6ee', ['TransformerDecoderBase', 'TransformerDecoderAR', 'GraphPredictor', 'Decoder', 'get_edge_prediction'], namespace)
        self.encoder = component('molscribe_swin_compat').load_encoder_module().swin_base(pretrained=False)
        self.encoder.head = nn.Identity(); args.encoder_dim = self.encoder.num_features
        self.decoder = namespace['Decoder'](args, {'chartok_coords': self.tokenizer})
        strict_load(self.encoder, checkpoint['encoder'], 'module.transformer.')
        strict_load(self.decoder, checkpoint['decoder'], 'module.')
        self.encoder.eval(); self.decoder.eval()

    def predict_graph(self, rgb):
        # One image per call retains a stable upstream positional-encoding
        # context. Batch invariance and alternate search strategies are untested.
        with torch.inference_mode():
            features, hidden = self.encoder(self.preprocess(rgb).unsqueeze(0))
            return self.decoder.decode(features, hidden, beam_size=1, n_best=1)[0]
