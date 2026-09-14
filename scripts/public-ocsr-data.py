"""Read the pinned public UOB data without executing dataset-provided code."""
import hashlib
import io
import json
from pathlib import Path
import sys
import urllib.request

if Path(sys.prefix).name != 'autoresearch' or sys.version_info[:2] != (3, 11):
    raise SystemExit('Use the shared autoresearch Python 3.11 runtime')
import pyarrow
import pyarrow.parquet as pq
from PIL import Image
if pyarrow.__version__ != '23.0.1':
    raise SystemExit('Revalidate the pinned Parquet reader before changing its version')

REVISION = '912e727a0d2caa5ac86b957b4ed0539fc8424f9d'
SHA256 = '22d370e9dd8768684ce315b72f65842e5701e8ee01c1c2981c065d8fdb062a0a'
URL = f'https://huggingface.co/datasets/hheiden/UOB_OCSR_benchmark/resolve/{REVISION}/data/train-00000-of-00001.parquet'
ROOT = Path(__file__).resolve().parents[1] / 'runtime/benchmarks/uob-ocsr'
ROOT.mkdir(parents=True, exist_ok=True)
dataset = ROOT / f'{SHA256}.parquet'
if not dataset.exists():
    with urllib.request.urlopen(URL, timeout=60) as response:
        data = response.read(25_000_000)
    if hashlib.sha256(data).hexdigest() != SHA256:
        raise SystemExit('Public dataset checksum mismatch')
    with dataset.open('xb') as out:
        out.write(data)
with dataset.open('rb') as source:
    if hashlib.file_digest(source, 'sha256').hexdigest() != SHA256:
        raise SystemExit('Cached dataset checksum mismatch')
rows = pq.read_table(dataset, columns=['id', 'image', 'mol', 'smiles']).to_pylist()
if len(rows) != 5740:
    raise SystemExit('Unexpected benchmark size')

if sys.argv[1] == 'metadata':
    metadata = []
    for index, row in enumerate(rows):
        data = row['image']['bytes']
        with Image.open(io.BytesIO(data)) as image:
            size = image.size
        metadata.append({'index': index, 'sourceId': str(row['id']), 'referenceSmiles': row['smiles'],
                         'referenceMol': row['mol'], 'imageSha256': hashlib.sha256(data).hexdigest(),
                         'molSha256': hashlib.sha256(row['mol'].encode()).hexdigest(),
                         'width': size[0], 'height': size[1]})
    print(json.dumps({'revision': REVISION, 'datasetSha256': SHA256, 'url': URL, 'rows': metadata}))
elif sys.argv[1] == 'extract':
    request = json.load(sys.stdin)
    destination = Path(request['directory']).resolve()
    allowed = (Path(__file__).resolve().parents[1] / 'runtime/evaluations').resolve()
    if not destination.is_relative_to(allowed):
        raise SystemExit('Write only to the local evaluation directory')
    output = []
    for item in request['cases']:
        row = rows[item['index']]
        data = row['image']['bytes']
        if hashlib.sha256(data).hexdigest() != item['imageSha256'] or str(row['id']) != item['sourceId']:
            raise SystemExit('Selected image binding changed')
        if not item['id'].startswith('UOB-') or not item['id'][4:].isdigit():
            raise SystemExit('Invalid local image identity')
        target = destination / (item['id'] + '.png')
        with target.open('xb') as handle:
            handle.write(data)
        output.append(str(target))
    print(json.dumps(output))
else:
    raise SystemExit('Use metadata or extract')
