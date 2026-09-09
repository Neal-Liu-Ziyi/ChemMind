"""GPU preference and bounded CPU fallback; does not import model libraries."""
def device_candidates(cuda_available, mps_available):
    return (["cuda"] if cuda_available else []) + (["mps"] if mps_available else []) + ["cpu"]


def gpu_failure_reason(error):
    text = str(error).lower()
    if any(term in text for term in ("out of memory", "allocation failed", "failed to allocate")):
        return "gpu-memory-exhausted"
    if any(term in text for term in ("mps", "metal", "cuda", "cudnn", "cublas", "not implemented", "unsupported device")):
        return "gpu-operation-unsupported"
    return None


def choose_device(torch):
    attempts = []
    for device in device_candidates(torch.cuda.is_available(), torch.backends.mps.is_available()):
        if device == "cpu":
            return device, attempts
        try:
            tensor = torch.ones((8, 8), device=device)
            result = tensor @ tensor
            if device == "mps":
                torch.mps.synchronize()
            else:
                torch.cuda.synchronize()
            del tensor, result
            return device, attempts
        except Exception as error:
            attempts.append({"device": device, "reason": gpu_failure_reason(error) or "gpu-probe-failed"})
    return "cpu", attempts
