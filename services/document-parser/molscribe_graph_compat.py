"""Strict wrapper around pinned MolScribe graph-to-molecule reconstruction."""
import ast
import contextlib
import copy
import hashlib
import importlib.util
import io
import itertools
import math
import multiprocessing
from pathlib import Path
import re
import traceback
from typing import List
import numpy as np
import rdkit
from rdkit import Chem

ROOT = Path(__file__).resolve().parents[2]


def load_graph_converter():
    spec = importlib.util.spec_from_file_location('molscribe_tokenizer_compat', Path(__file__).with_name('molscribe_tokenizer_compat.py'))
    tokenizer = importlib.util.module_from_spec(spec); spec.loader.exec_module(tokenizer)
    _, atomwise = tokenizer.load_tokenizer()
    vendor = ROOT / 'runtime/vendor/MolScribe-7296a304/molscribe'
    namespace = {'__name__':'auto_r_molscribe_graph','np':np,'rdkit':rdkit,'Chem':Chem,'copy':copy,'traceback':traceback,'itertools':itertools,'multiprocessing':multiprocessing,'re':re,'List':List,'atomwise_tokenizer':atomwise}
    for name, expected, functions_only in [('constants.py','e18046ca69881da71db6aa44ef0a621f27fa1bc7296996871f19a82b0829a6e7',False),('chemistry.py','cbb0fd55c2e81f2fdd291880f6dd4654c2a69fa698f4a4c61674a9402a6ea94a',True)]:
        file=vendor/name;raw=file.read_bytes()
        if hashlib.sha256(raw).hexdigest()!=expected:
            raise ValueError('Graph reconstruction source changed')
        nodes=[n for n in ast.parse(raw).body if isinstance(n,ast.FunctionDef)] if functions_only else [n for n in ast.parse(raw).body if not isinstance(n,(ast.Import,ast.ImportFrom))]
        exec(compile(ast.Module(body=nodes,type_ignores=[]),str(file),'exec'),namespace)

    def convert(prediction, image):
        atoms=prediction['chartok_coords'];symbols=atoms['symbols'];coords=atoms['coords'];edges=prediction['edges'];n=len(symbols)
        if not 1<=n<=160 or len(coords)!=n or len(edges)!=n or any(not isinstance(s,str) or not s or len(s)>512 for s in symbols):
            raise ValueError('Invalid atom bindings')
        if any(len(xy)!=2 or any(type(v) not in (int,float) or not math.isfinite(v) or not 0<=v<=1 for v in xy) for xy in coords):
            raise ValueError('Invalid atom coordinates')
        if any(len(row)!=n or any(type(v) is not int or not 0<=v<=6 for v in row) for row in edges):
            raise ValueError('Invalid bond matrix')
        # debug=True makes upstream chirality errors propagate to its failure
        # result instead of silently retaining an incompletely processed graph.
        diagnostics=io.StringIO()
        with contextlib.redirect_stdout(diagnostics):
            smiles,molblock,mol,success=namespace['_convert_graph_to_smiles'](copy.deepcopy(coords),list(symbols),copy.deepcopy(edges),image=image,debug=True)
        parsed=Chem.MolFromSmiles(smiles) if success else None
        if parsed is None or not molblock or any(a.GetAtomicNum()==0 for a in parsed.GetAtoms()):
            raise ValueError('Graph reconstruction is invalid or contains unresolved groups')
        return {'smiles':Chem.MolToSmiles(parsed,isomericSmiles=True),'molfile':molblock,'rdkitVersion':rdkit.__version__,'imageIdentityVerified':False}
    return convert
