"""Run with the existing shared Python environment; no model weights needed."""
import hashlib
import importlib.util
import json
from pathlib import Path
import sys

import cv2

import torch
import timm

if sys.version_info[:2] != (3, 11):
    raise RuntimeError("Use the shared Python 3.11 environment")
root = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("molscribe_swin_compat", root / "services/document-parser/molscribe_swin_compat.py")
adapter = importlib.util.module_from_spec(spec)
spec.loader.exec_module(adapter)
preprocess_spec = importlib.util.spec_from_file_location("molscribe_preprocess", root / "services/document-parser/molscribe_preprocess.py")
preprocess = importlib.util.module_from_spec(preprocess_spec)
preprocess_spec.loader.exec_module(preprocess)
torch.set_num_threads(2)
torch.manual_seed(0)
registered_models = set(timm.list_models())
network = adapter.load_encoder_module().swin_base(pretrained=False)
assert set(timm.list_models()) == registered_models
network.head = torch.nn.Identity()
network.eval()
with torch.inference_mode():
    features, hidden = network(torch.zeros(1, 3, 384, 384))
assert list(features.shape) == [1, 144, 1024]
# MolScribe's own BasicLayer retains flattened B,L,C states, unlike the
# alternative built-in timm branch's reshaped B,H,W,C helper.
expected = [[1, 9216, 128], [1, 2304, 256], [1, 576, 512], [1, 144, 1024]]
assert [list(value.shape) for value in hidden] == expected, [list(value.shape) for value in hidden]
assert torch.isfinite(features).all() and all(torch.isfinite(value).all() for value in hidden)
image = cv2.cvtColor(cv2.imread(str(root / "runtime/evaluations/ocsr-quality-5BigMx/CASE-031.png")), cv2.COLOR_BGR2RGB)
with torch.inference_mode():
    image_features, image_hidden = network(preprocess.preprocess_rgb(image).unsqueeze(0))
assert list(image_features.shape) == [1, 144, 1024] and torch.isfinite(image_features).all()
assert [list(value.shape) for value in image_hidden] == expected
keys = [(name, list(value.shape)) for name, value in network.state_dict().items()]
try:
    adapter.load_encoder_module().swin_base(pretrained=True)
except ValueError:
    pass
else:
    raise AssertionError("Implicit model downloads must be rejected")
print(json.dumps({"upstreamRevision": adapter.REVISION, "sourceHash": adapter.SOURCE_SHA256, "torch": torch.__version__, "timm": timm.__version__, "features": list(features.shape), "hidden": expected, "parameters": sum(p.numel() for p in network.parameters()), "stateLayoutHash": hashlib.sha256(json.dumps(keys).encode()).hexdigest(), "weightsLoaded": False, "endToEndRecognitionVerified": False}))
