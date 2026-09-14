"""Development-only adapter for MolScribe's pinned, vendored Swin network.

Upstream tensor operations are unchanged. This loads no weights, downloads
nothing, and does not register or replace models in the installed timm package.
The upstream checkout retains its MIT licenses and copyright notices.
"""
import hashlib
from pathlib import Path
import types

import torch.nn as nn
from timm.layers import trunc_normal_

REVISION = "7296a30413eb55436702011efdff78131f66d162"
SOURCE_SHA256 = "d2d8c253006a13aa95ad8a422c3982c44f6a5b22bab750f08d59836f43f44d5c"
SOURCE = Path(__file__).resolve().parents[2] / "runtime/vendor/MolScribe-7296a304/molscribe/transformer/swin_transformer.py"


def _build_model(model_class, variant, pretrained, default_cfg, **kwargs):
    if pretrained:
        raise ValueError("Implicit pretrained downloads are disabled")
    kwargs.pop("pretrained_filter_fn", None)
    kwargs.pop("pretrained_strict", None)
    if kwargs.get("weight_init", ""):
        raise ValueError("Only the upstream default initialization is supported")
    model = model_class(**kwargs)
    model.default_cfg = dict(default_cfg)
    return model


def _overlay(default_cfg, kwargs):
    default_cfg.update(kwargs.pop("external_default_cfg", {}))


def _initialize(module, name="", head_bias=0.0, jax_impl=False):
    if jax_impl or name:
        raise ValueError("Unsupported initialization variant")
    # The upstream default calls this through Module.apply without a name.
    if isinstance(module, nn.Linear):
        trunc_normal_(module.weight, std=0.02)
        if module.bias is not None:
            nn.init.zeros_(module.bias)
    elif isinstance(module, nn.LayerNorm):
        nn.init.zeros_(module.bias)
        nn.init.ones_(module.weight)


def load_encoder_module():
    raw = SOURCE.read_bytes()
    if hashlib.sha256(raw).hexdigest() != SOURCE_SHA256:
        raise ValueError("MolScribe source differs from the reviewed pinned file")
    source = raw.decode("utf-8")
    patches = {
        "from timm.models.helpers import build_model_with_cfg, overlay_external_default_cfg": "",
        "from timm.models.registry import register_model": "",
        "from timm.models.vision_transformer import checkpoint_filter_fn, _init_vit_weights": "from timm.models.vision_transformer import checkpoint_filter_fn",
        "from timm.models.layers import Mlp, DropPath, to_2tuple, trunc_normal_": "from timm.layers import Mlp, DropPath, to_2tuple, trunc_normal_",
    }
    for original, replacement in patches.items():
        if source.count(original) != 1:
            raise ValueError("Unexpected source import layout")
        source = source.replace(original, replacement)
    module = types.ModuleType("auto_r_molscribe_swin")
    module.__file__ = str(SOURCE)
    module.__dict__.update(
        build_model_with_cfg=_build_model,
        overlay_external_default_cfg=_overlay,
        register_model=lambda function: function,
        _init_vit_weights=_initialize,
    )
    exec(compile(source, str(SOURCE), "exec"), module.__dict__)
    return module
