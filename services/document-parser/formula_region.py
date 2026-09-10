"""Transcribe one saved region with the existing local CodeFormulaV2 model."""
import sys
import json
from pathlib import Path
if Path(sys.prefix).name != "autoresearch" or sys.version_info[:2] != (3, 11):
    raise SystemExit("Use the shared autoresearch Python 3.11 runtime")
from PIL import Image
import torch
from docling.models.stages.code_formula.code_formula_model import CodeFormulaModel, CodeFormulaModelOptions
from docling.datamodel.pipeline_options import AcceleratorOptions
device = "cuda" if torch.cuda.is_available() else "cpu"
model = CodeFormulaModel(enabled=True, artifacts_path=None,
                         options=CodeFormulaModelOptions(do_code_enrichment=False),
                         accelerator_options=AcceleratorOptions(device=device, num_threads=4))
inputs = model._processor(text=[model._get_prompt("formula")],
                          images=[Image.open(sys.argv[1]).convert("RGB")], return_tensors="pt").to(model.device)
with torch.inference_mode():
    generated = model._model.generate(**inputs, max_new_tokens=512, use_cache=True, do_sample=False)
new_ids = generated[:, inputs.input_ids.shape[1]:]
outputs = model._processor.batch_decode(new_ids, skip_special_tokens=False)
latex = model._post_process(outputs)[0]
if new_ids.shape[1] >= 512:
    raise SystemExit("Formula transcription exceeded the region output limit")
print(json.dumps({"latex": latex, "device": device, "model": "CodeFormulaV2", "reviewStatus": "unreviewed"}))
