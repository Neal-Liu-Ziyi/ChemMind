"""Build a public-model manifest locally, then fetch hash-identical Linux assets.

No credentials, documents, cache tokens, or executable environment are copied.
Only the fixed model directories below enter the manifest.
"""
import argparse
import concurrent.futures
import hashlib
import json
from pathlib import Path
import tempfile
import urllib.request
import urllib.parse
import os

def digest(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()

def inventory(cache, models):
    entries = []
    for folder in sorted(cache.glob('models--docling-project--*')):
        repo = folder.name[len('models--'):].replace('--', '/')
        for ref in sorted((folder/'refs').glob('*')):
            revision = ref.read_text().strip()
            if len(revision) != 40 or any(c not in '0123456789abcdef' for c in revision):
                raise ValueError('Invalid model revision')
            entries.append({'path':f'docling-cache/hub/{folder.name}/refs/{ref.name}', 'text':revision})
            snapshot = folder/'snapshots'/revision
            for source in sorted(snapshot.rglob('*')):
                if source.is_file():
                    filename = source.relative_to(snapshot).as_posix()
                    entries.append({'path':f'docling-cache/hub/{folder.name}/snapshots/{revision}/{filename}',
                        'repo':repo,'revision':revision,'filename':filename,'sha256':digest(source)})
    for name in ['molparser-mobile','moldet-v2','qwen3-reranker-0.6b']:
        folder = models/name
        manifest = json.loads((folder/'auto-r-manifest.json').read_text())
        entries.append({'path':f'{name}/auto-r-manifest.json','text':(folder/'auto-r-manifest.json').read_text()})
        for filename, expected in manifest['files'].items():
            if digest(folder/filename) != expected:
                raise ValueError('Local model hash mismatch')
            entries.append({'path':f'{name}/{filename}','repo':manifest['model'],
                'revision':manifest['revision'],'filename':filename,'sha256':expected})
    return {'version':1,'entries':entries}

def download(manifest, root, endpoint):
    if endpoint not in ['https://huggingface.co','https://hf-mirror.com']:
        raise ValueError('Unsupported public model endpoint')
    root = root.resolve(); root.mkdir(parents=True, exist_ok=True)
    def one(entry):
        dest = root/entry['path']
        if not dest.resolve().is_relative_to(root):
            raise ValueError('Model path escapes output directory')
        dest.parent.mkdir(parents=True, exist_ok=True)
        if 'text' in entry:
            content = entry['text'].encode(); expected = hashlib.sha256(content).hexdigest()
        else:
            content = None; expected = entry['sha256']
        if dest.exists() and digest(dest) == expected:
            return
        temp = None
        try:
            with tempfile.NamedTemporaryFile(dir=dest.parent, delete=False) as output:
                temp = Path(output.name)
                if content is not None:
                    output.write(content)
                else:
                    url = endpoint+'/'+entry['repo']+'/resolve/'+entry['revision']+'/'+urllib.parse.quote(entry['filename'],safe='/')
                    request = urllib.request.Request(url, headers={'User-Agent':'AutoResearch-model-sync/1.0'})
                    with urllib.request.urlopen(request, timeout=60) as response:
                        while chunk := response.read(1024*1024):
                            output.write(chunk)
            if digest(temp) != expected:
                raise ValueError('Downloaded model hash mismatch: '+entry['path'])
            os.replace(temp,dest)
            print(json.dumps({'verified':entry['path']}),flush=True)
        except Exception as error:
            raise RuntimeError(f"Model download failed: {entry['path']}: {type(error).__name__}: {error}") from error
        finally:
            if temp is not None:
                temp.unlink(missing_ok=True)
    with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:
        list(pool.map(one,manifest['entries']))
    print(json.dumps({'verifiedFiles':len(manifest['entries'])}),flush=True)

if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest='mode',required=True)
    inv=sub.add_parser('inventory'); inv.add_argument('cache',type=Path); inv.add_argument('models',type=Path); inv.add_argument('output',type=Path)
    get=sub.add_parser('download'); get.add_argument('manifest',type=Path); get.add_argument('root',type=Path); get.add_argument('--endpoint',default='https://huggingface.co')
    args=parser.parse_args()
    if args.mode=='inventory':
        with args.output.open('x') as output:
            json.dump(inventory(args.cache,args.models),output)
    else:
        download(json.loads(args.manifest.read_text()),args.root,args.endpoint)
