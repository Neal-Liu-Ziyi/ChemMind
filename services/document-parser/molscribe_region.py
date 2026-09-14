"""Development fixed-crop MolScribe worker. No detection or production registration."""
import hashlib
import importlib.util
import json
from pathlib import Path
import sys
import cv2
import numpy as np
import rdkit
import torch

HERE=Path(__file__).resolve().parent
def load(name):
    spec=importlib.util.spec_from_file_location(name,HERE/(name+'.py'))
    module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module);return module
raw=sys.stdin.buffer.read(65537)
if len(raw)>65536: raise ValueError('Request exceeds limit')
request=json.loads(raw);images=request.get('images')
if not isinstance(images,list) or not 1<=len(images)<=16 or any(not isinstance(p,str) or len(p)>2000 for p in images): raise ValueError('Supply one to sixteen local crops')
torch.set_num_threads(2)
model=load('molscribe_neural_compat').MolScribeNeural();convert=load('molscribe_graph_compat').load_graph_converter()
files=['molscribe_region.py','molscribe_neural_compat.py','molscribe_swin_compat.py','molscribe_decoder_compat.py','molscribe_tokenizer_compat.py','molscribe_preprocess.py','molscribe_graph_compat.py']
backend={'model':'yujieq/MolScribe','revision':'a0189776b7415b82795c7ee81eed311bf5c8724b','device':'cpu','weightsSha256':'32821fa4ba8d17f9a92e374601438c5e757947dbf1141e9ad0ef51cccfa1c501','adapterHashes':{name:hashlib.sha256((HERE/name).read_bytes()).hexdigest() for name in files},'rdkit':rdkit.__version__,'torch':torch.__version__,'opencv':cv2.__version__,'numpy':np.__version__}
def recognize(rgb):
    try:
        graph=model.predict_graph(rgb);result=convert(graph,rgb)
        return {'raw':result['smiles'],'graph':graph,'molfile':result['molfile'],'truncated':False,'unknownTokens':False}
    except ValueError as error:
        return {'raw':'','truncated':'Unfinished token' in str(error),'unknownTokens':True,'error':str(error),'tokens':getattr(model.tokenizer,'last_sequence',None)}
predictions=[]
for index,file in enumerate(images):
    rgb=cv2.imread(file)
    if rgb is None: raise ValueError('Cannot read crop')
    rgb=cv2.cvtColor(rgb,cv2.COLOR_BGR2RGB)
    prediction={'imageIndex':index,**recognize(rgb)}
    if request.get('consistency'):
        alternate=recognize(cv2.rotate(rgb,cv2.ROTATE_90_COUNTERCLOCKWISE))
        prediction.update(alternateRaw=alternate['raw'],alternateTruncated=alternate['truncated'],alternateUnknownTokens=alternate['unknownTokens'],alternateGraph=alternate.get('graph'),alternateError=alternate.get('error'))
    predictions.append(prediction)
print(json.dumps({'backend':backend,'predictions':predictions,'scope':'Fixed-crop development recognition; image identity and reaction roles remain unverified.'}))
