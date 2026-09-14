import importlib.util
import json
from pathlib import Path

root = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("molscribe_tokenizer_compat", root / "services/document-parser/molscribe_tokenizer_compat.py")
adapter = importlib.util.module_from_spec(spec); spec.loader.exec_module(adapter)
tokenizer, atomwise = adapter.load_tokenizer()
suite = json.loads((root / "runtime/evaluations/ocsr-quality-5BigMx/frozen-input.json").read_text())
structures = list(dict.fromkeys(c['referenceSmiles'] for c in suite['cases'])) + ['ClCBr', 'C%12CCCCC%12']
for smiles in structures:
    atoms = [s for s in atomwise(smiles) if tokenizer.is_atom_token(s)]
    coords = [[i/max(1,len(atoms)-1), 1-i/max(1,len(atoms)-1)] for i in range(len(atoms))]
    sequence, indices = tokenizer.smiles_to_sequence(smiles, coords=coords)
    result = tokenizer.sequence_to_smiles(sequence[1:])
    assert result['smiles'] == smiles and result['symbols'] == atoms and result['indices'] == indices
    assert all(abs(a-b) <= 0.5/63+1e-12 for xy, expected in zip(result['coords'],coords) for a,b in zip(xy,expected))
for i in range(64):
    assert tokenizer.x_to_id(i/63) == 101+i and tokenizer.y_to_id(i/63) == 165+i
    assert [j for j, masked in enumerate(tokenizer.get_output_mask(101+i)) if not masked] == list(range(165,229))
c = tokenizer.stoi['C']; x = tokenizer.x_to_id(0.5); y = tokenizer.y_to_id(0.5)
for invalid in [[], [c,x,y], [c,2], [c,x,2], [c,x,999,2], [3,x,y,2], [c,x,y,2,c], [x,y,c,x,y,2], [True,2]]:
    try: tokenizer.sequence_to_smiles(invalid)
    except ValueError: pass
    else: raise AssertionError(f'Invalid sequence accepted: {invalid}')
print(json.dumps({'vocabulary':len(tokenizer),'characterItems':tokenizer.offset,'coordinateBinsPerAxis':64,'roundTripStructures':len(structures),'invalidSequencesRejected':9,'recognitionVerified':False}))
