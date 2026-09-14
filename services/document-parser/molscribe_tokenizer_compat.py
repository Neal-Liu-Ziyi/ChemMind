"""Pinned character/coordinate tokenizer with explicit incomplete-output guards."""
import ast
import hashlib
import json
import os
from pathlib import Path
import random
import numpy as np

ROOT = Path(__file__).resolve().parents[2] / "runtime/vendor"


def checked_source(relative, expected):
    file = ROOT / relative
    raw = file.read_bytes()
    if hashlib.sha256(raw).hexdigest() != expected:
        raise ValueError(f"Unreviewed tokenizer source: {relative}")
    return file, raw


def load_tokenizer():
    prefile, pretext = checked_source("SmilesPE-e5f27dfe/SmilesPE/pretokenizer.py", "a62087b5ccbb84a3abf90a1f7474656f7875a1a9daec3875bb13fd3b13e32f4b")
    namespace = {"__name__": "auto_r_molscribe_tokenizer", "os": os, "json": json, "random": random, "np": np}
    atomwise = [node for node in ast.parse(pretext).body if isinstance(node, ast.FunctionDef) and node.name == "atomwise_tokenizer"]
    if len(atomwise) != 1:
        raise ValueError("Missing atomwise tokenizer")
    exec(compile(ast.Module(body=atomwise, type_ignores=[]), str(prefile), "exec"), namespace)
    file, source = checked_source("MolScribe-7296a304/molscribe/tokenizer.py", "70f946eed18769b22e424f5b85daf833e31c9a1d6dfb865035d63f5d98da7b8b")
    vocab, _ = checked_source("MolScribe-7296a304/molscribe/vocab/vocab_chars.json", "74a1bea43c1488383498d68521cf4f5527aacfb084450a6e455583ed2c0cdfb1")
    names = {"PAD", "SOS", "EOS", "UNK", "MASK", "PAD_ID", "SOS_ID", "EOS_ID", "UNK_ID", "MASK_ID", "Tokenizer", "NodeTokenizer", "CharTokenizer"}
    selected, found = [], set()
    for node in ast.parse(source).body:
        name = node.name if isinstance(node, ast.ClassDef) else node.targets[0].id if isinstance(node, ast.Assign) and len(node.targets) == 1 and isinstance(node.targets[0], ast.Name) else None
        if name in names:
            selected.append(node); found.add(name)
    if found != names:
        raise ValueError("Tokenizer declarations changed")
    exec(compile(ast.Module(body=selected, type_ignores=[]), str(file), "exec"), namespace)
    base = namespace["CharTokenizer"]
    atomwise_tokenizer = namespace["atomwise_tokenizer"]

    class CheckedTokenizer(base):
        def sequence_to_smiles(self, sequence):
            self.last_sequence = list(sequence)
            if not sequence or len(sequence) > 4096 or any(type(i) is not int or not 0 <= i < len(self) for i in sequence):
                raise ValueError("Invalid token sequence")
            ids = list(sequence)
            if ids[0] == 1:
                ids = ids[1:]
            if 2 not in ids:
                raise ValueError("Unfinished token sequence")
            end = ids.index(2)
            if any(i != 0 for i in ids[end+1:]) or any(i in [0, 1, 3, 4] for i in ids[:end]):
                raise ValueError("Unresolved token sequence")
            ids = ids[:end+1]
            result = super().sequence_to_smiles(ids)
            tokens = atomwise_tokenizer(result["smiles"])
            atoms = [token for token in tokens if self.is_atom_token(token)]
            if not atoms or ''.join(tokens) != result['smiles'] or atoms != result['symbols'] or len(result['coords']) != len(atoms):
                raise ValueError("Incomplete atom/coordinate binding")
            if sum(self.is_x(i) for i in ids) != len(atoms) or sum(self.is_y(i) for i in ids) != len(atoms):
                raise ValueError("Unbound coordinate tokens")
            return result

    tokenizer = CheckedTokenizer(input_size=64, path=str(vocab), sep_xy=True, continuous_coords=False)
    if len(tokenizer) != 229 or tokenizer.offset != 101 or any(tokenizer.stoi[name] != i for i, name in enumerate(["<pad>", "<sos>", "<eos>", "<unk>", "<mask>"])):
        raise ValueError("Unexpected checkpoint vocabulary")
    return tokenizer, atomwise_tokenizer
