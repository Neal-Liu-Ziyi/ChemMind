import importlib.util
import hashlib
import json
from pathlib import Path
import cv2
import torch

root = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('molscribe_neural_compat', root / 'services/document-parser/molscribe_neural_compat.py')
adapter = importlib.util.module_from_spec(spec); spec.loader.exec_module(adapter)
torch.set_num_threads(2)
model = adapter.MolScribeNeural()
graph_spec=importlib.util.spec_from_file_location('molscribe_graph_compat',root/'services/document-parser/molscribe_graph_compat.py')
graph_module=importlib.util.module_from_spec(graph_spec);graph_spec.loader.exec_module(graph_module);convert=graph_module.load_graph_converter()
suite=json.loads((root/'runtime/evaluations/ocsr-quality-5BigMx/frozen-input.json').read_text())
for case in ['CASE-001', 'CASE-031', 'CASE-034']:
    file = root / 'runtime/evaluations/ocsr-quality-5BigMx' / (case + '.png')
    assert hashlib.sha256(file.read_bytes()).hexdigest()==next(c['imageSha256'] for c in suite['cases'] if c['id']==case)
    rgb = cv2.cvtColor(cv2.imread(str(file)), cv2.COLOR_BGR2RGB)
    output = model.predict_graph(rgb)
    atoms = output['chartok_coords']; edges = output['edges']
    assert len(atoms['symbols']) == len(atoms['coords']) == len(edges)
    assert all(len(row) == len(edges) and all(type(bond) is int and 0 <= bond <= 6 for bond in row) for row in edges)
    reconstructed=convert(output,rgb)
    print(json.dumps({'case':case,'output':output,'reconstructed':reconstructed,'imageIdentityVerified':False}), flush=True)
