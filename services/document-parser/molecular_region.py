"""Offline, pinned MolParser-Mobile inference in the shared Python runtime."""
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import sys
import types

if Path(sys.prefix).name != "autoresearch" or sys.version_info[:2] != (3, 11):
    raise SystemExit("Use the shared autoresearch Python 3.11 runtime")
os.environ.update(HF_HUB_OFFLINE="1", TRANSFORMERS_OFFLINE="1", TOKENIZERS_PARALLELISM="false")
ROOT = Path(__file__).resolve().parents[2] / "runtime/models/molparser-mobile"
EXPECTED = {
    "config.json": "06ef5f24160d2ace476ece44d8e5b0d404496bc06b7bdc51fe0d3aeef7424905",
    "model.safetensors": "391f048a599089680992e52891bde4b2f0c63051cc393e9a9b1d690332774cdb",
    "modeling_molparser_mobile.py": "0944125a6b190651398af627b767f20994a92f79d0a3ca313eb54f721b47c37f",
    "image_processing_molparser_mobile.py": "d03db45115e5fbda258a3ce3b3567f38a4ebf541e629a390c9585e8bb6e10cf5",
    "tokenization_molparser_mobile.py": "ea33f3484caf2d8da6f67b959a324e71b78050d8a6b07d935b9ea7ab22bac6f3",
    "tokenizer_config.json": "d3fc6714165fc73fdfd9c471c57ad9d89ae62ce14416a589646298f9d71626fb",
}

def module(name):
    spec = importlib.util.spec_from_file_location(name, ROOT / f"{name}.py")
    obj = importlib.util.module_from_spec(spec)
    sys.modules[name] = obj
    spec.loader.exec_module(obj)
    return obj

def load():
    import importlib.metadata as metadata
    if metadata.version("timm") != "1.0.26" or metadata.version("transformers") != "4.57.6":
        raise ValueError("Revalidate the local OCSR runtime before changing timm/Transformers versions")
    for filename, expected in EXPECTED.items():
        target = ROOT / filename
        if target.is_symlink():
            raise ValueError("Model symlinks are not allowed")
        with target.open("rb") as handle:
            if hashlib.file_digest(handle, "sha256").hexdigest() != expected:
                raise ValueError(f"Model integrity check failed: {filename}")
    import torch
    from safetensors.torch import load_file
    torch.set_num_threads(4)
    code = module("modeling_molparser_mobile")
    config = code.MolParserVisionEncoderDecoderConfig.from_dict(json.loads((ROOT / "config.json").read_text()))
    code.assert_mobile_config(config)
    config.encoder.timm_pretrained = False
    # Construct normally to avoid the upstream Transformers-5-specific meta-init
    # override. Safetensors and strict parameter coverage are retained.
    model = code.MolParserVisionEncoderDecoderModel(config).float().eval()
    state = load_file(str(ROOT / "model.safetensors"), device="cpu")
    model.tie_weights()
    result = model.load_state_dict(state, strict=False)
    named = dict(model.named_parameters(remove_duplicate=False))
    loaded_ptrs = {named[key].data_ptr() for key in state if key in named}
    if result.unexpected_keys or any(key not in named or named[key].data_ptr() not in loaded_ptrs for key in result.missing_keys):
        raise ValueError(f"Model parameter coverage mismatch: {result}")
    tokenizer = module("tokenization_molparser_mobile").MolParserTokenizer.from_pretrained(str(ROOT))
    processor = module("image_processing_molparser_mobile").MolParserImageProcessor()
    return model, tokenizer, processor

def detect_molecules(image):
    import cv2
    import numpy as np
    import onnxruntime as ort
    ort.disable_telemetry_events()
    target = ROOT.parent / "moldet-v2/moldet_v2_yolo11n_640_general.onnx"
    with target.open("rb") as handle:
        if hashlib.file_digest(handle, "sha256").hexdigest() != "17a4b980fdaa8106838a268217efd7320d2b8db35dd7a043c5d4a51d656b5f19":
            raise ValueError("Molecule detector integrity check failed")
    options = ort.SessionOptions()
    options.intra_op_num_threads = 4
    session = ort.InferenceSession(str(target), options, providers=["CPUExecutionProvider"])
    session.disable_fallback()
    array = np.asarray(image)
    height, width = array.shape[:2]
    scale = min(640 / width, 640 / height)
    rw, rh = round(width * scale), round(height * scale)
    left, top = round((640-rw)/2-0.1), round((640-rh)/2-0.1)
    resized = cv2.resize(array, (rw, rh), interpolation=cv2.INTER_LINEAR)
    padded = np.full((640, 640, 3), 114, dtype=np.uint8)
    padded[top:top+rh, left:left+rw] = resized
    tensor = padded.transpose(2, 0, 1)[None].astype(np.float32)/255
    raw = session.run(None, {"images": tensor})[0]
    if raw.shape != (1, 5, 8400):
        raise ValueError("Unexpected detector output")
    candidates = []
    for cx, cy, w, h, score in raw[0].T:
        if score < 0.5:
            continue
        box = [max(0, (cx-w/2-left)/scale), max(0, (cy-h/2-top)/scale),
               min(width, (cx+w/2-left)/scale), min(height, (cy+h/2-top)/scale)]
        if box[2]-box[0] >= 8 and box[3]-box[1] >= 8:
            candidates.append((float(score), box))
    candidates.sort(key=lambda c: (-c[0], c[1]))
    kept = []
    for score, box in candidates:
        area = (box[2]-box[0])*(box[3]-box[1])
        overlaps = False
        for _, prior in kept:
            intersection = max(0, min(box[2], prior[2])-max(box[0], prior[0]))*max(0, min(box[3], prior[3])-max(box[1], prior[1]))
            union = area+(prior[2]-prior[0])*(prior[3]-prior[1])-intersection
            if union > 0 and intersection/union > 0.45:
                overlaps = True
                break
        if not overlaps:
            kept.append((score, box))
    output = []
    for score, box in kept[:16]:
        box = [max(0, int(box[0])-3), max(0, int(box[1])-3), min(width, int(box[2])+4), min(height, int(box[3])+4)]
        output.append((image.crop(box), [box[0]/width, box[1]/height, box[2]/width, box[3]/height], score))
    return output, max(0, len(kept)-16)

if __name__ == "__main__":
    from PIL import Image
    import torch
    request = json.load(sys.stdin)
    paths = request.get("images", [])
    if not 1 <= len(paths) <= 16 or any(not isinstance(p, str) for p in paths):
        raise SystemExit("Supply one to sixteen local molecule crops")
    model, tokenizer, processor = load()
    predictions = []
    omitted = 0
    for image_index, filename in enumerate(paths):
        with Image.open(filename) as source:
            if source.width * source.height > 16000000:
                raise ValueError("Image exceeds the pixel limit")
            image = source.convert("RGB")
        crops, extra = detect_molecules(image) if request.get("detect") else ([(image, [0, 0, 1, 1], None)], 0)
        omitted += extra
        for crop, bbox, score in crops:
            inputs = processor(images=crop, return_tensors="pt")
            with torch.inference_mode():
                ids = model.generate(**inputs, max_length=256, num_beams=1, do_sample=False,
                                     decoder_start_token_id=0, eos_token_id=2, pad_token_id=1)
            raw = tokenizer.batch_decode(ids, skip_special_tokens=True)[0]
            prediction = {"raw": raw, "unknownTokens": bool((ids == tokenizer.unk_token_id).any()), "truncated": ids.shape[1] >= 256, "imageIndex": image_index,
                          "bbox": bbox, "detectorConfidence": score}
            if request.get("consistency"):
                rotated = crop.transpose(Image.Transpose.ROTATE_90)
                with torch.inference_mode():
                    alternate_ids = model.generate(**processor(images=rotated, return_tensors="pt"), max_length=256,
                        num_beams=1, do_sample=False, decoder_start_token_id=0, eos_token_id=2, pad_token_id=1)
                prediction.update(alternateRaw=tokenizer.batch_decode(alternate_ids, skip_special_tokens=True)[0],
                                  alternateTruncated=alternate_ids.shape[1] >= 256,
                                  alternateUnknownTokens=bool((alternate_ids == tokenizer.unk_token_id).any()))
            predictions.append(prediction)
    print(json.dumps({"model": "UniParser/MolParser-Mobile", "revision": "10017d84555dedc7e5fe897fe6ad80a448dd3be2",
                      "device": "cpu", "predictions": predictions, "reviewStatus": "unreviewed",
                      "license": "cc-by-nc-sa-4.0", "omittedDetections": omitted, "consistencyRequested": bool(request.get("consistency")),
                      "runtime": {"python": sys.version.split()[0], "torch": torch.__version__}}))
