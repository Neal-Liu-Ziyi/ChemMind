"""Compare with selected, hash-checked upstream functions without installing them."""
import ast
import hashlib
import importlib.util
import json
from pathlib import Path
from types import SimpleNamespace

import cv2
import numpy as np

root = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("molscribe_preprocess", root / "services/document-parser/molscribe_preprocess.py")
adapter = importlib.util.module_from_spec(spec)
spec.loader.exec_module(adapter)


def definitions(file, checksum, names, namespace):
    raw = file.read_bytes()
    assert hashlib.sha256(raw).hexdigest() == checksum
    nodes = [node for node in ast.parse(raw).body if isinstance(node, (ast.FunctionDef, ast.ClassDef)) and node.name in names]
    assert {node.name for node in nodes} == set(names)
    exec(compile(ast.Module(body=nodes, type_ignores=[]), str(file), "exec"), namespace)


class BaseTransform:
    def __init__(self, **_kwargs):
        pass
    def update_params(self, params, **_kwargs):
        return params


namespace = {"np": np, "cv2": cv2, "A": SimpleNamespace(DualTransform=BaseTransform, augmentations=SimpleNamespace(pad_with_params=lambda img, top, bottom, left, right, border_mode, value: cv2.copyMakeBorder(img, top, bottom, left, right, border_mode, value=value)))}
definitions(root / "runtime/vendor/MolScribe-7296a304/molscribe/augment.py", "1a31b214709217a7c26a98cef42fef49f2e0548ff5890ec06aeaf3670878641a", ["CropWhite"], namespace)
definitions(root / "runtime/vendor/Albumentations-1.1.0/albumentations/augmentations/functional.py", "2bf08c95ecf75d2065d2f1ea3544977cf5b5af446b956fca848ad3331db80870", ["normalize", "to_gray"], namespace)
crop = namespace["CropWhite"](pad=5)


def reference(image):
    params = crop.update_params({}, image=image)
    padded = crop.apply(image, **params)
    resized = cv2.resize(padded, (384, 384), interpolation=cv2.INTER_LINEAR)
    gray = namespace["to_gray"](resized)
    return namespace["normalize"](gray, [0.485, 0.456, 0.406], [0.229, 0.224, 0.225]).transpose(2, 0, 1)


rng = np.random.default_rng(20260914)
images = [np.full((17, 31, 3), 255, dtype=np.uint8), np.zeros((1, 1, 3), dtype=np.uint8), rng.integers(0, 256, (37, 81, 3), dtype=np.uint8), np.full((374, 374, 3), 127, dtype=np.uint8)]
for position in [(0, 0), (22, 40), (11, 20)]:
    image = np.full((23, 41, 3), 255, dtype=np.uint8)
    image[position] = [255, 254, 255]
    images.append(image)
suite = json.loads((root / "runtime/evaluations/ocsr-quality-5BigMx/frozen-input.json").read_text())
for case in suite["cases"]:
    image_path = Path(case["imagePath"])
    assert hashlib.sha256(image_path.read_bytes()).hexdigest() == case["imageSha256"]
    images.append(cv2.cvtColor(cv2.imread(str(image_path)), cv2.COLOR_BGR2RGB))
for image in images:
    saved = image.copy()
    actual = adapter.preprocess_rgb(image).numpy()
    assert actual.shape == (3, 384, 384) and actual.dtype == np.float32
    np.testing.assert_array_equal(actual, reference(image))
    np.testing.assert_array_equal(image, saved)
for invalid in [np.zeros((2, 2, 3), dtype=np.float32), np.zeros((2, 2), dtype=np.uint8), np.empty((0, 1, 3), dtype=np.uint8)]:
    try:
        adapter.preprocess_rgb(invalid)
    except ValueError:
        pass
    else:
        raise AssertionError("Invalid inference input was accepted")
for action in [lambda: adapter.get_transforms(384, augment=True), lambda: adapter.get_transforms(384, debug=True), lambda: adapter.get_transforms(384)(image=images[0], keypoints=[(1, 1)])]:
    try:
        action()
    except ValueError:
        pass
    else:
        raise AssertionError("Unsupported training interface was accepted")
print(json.dumps({"profile": adapter.PROFILE, "images": len(images), "exactTensorMatches": len(images), "numpy": np.__version__, "opencv": cv2.__version__, "weightsLoaded": False, "recognitionVerified": False}))
