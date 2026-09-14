"""One bounded computation. Container isolation is enforced by the host runner."""
import json
import math
import resource
import sys

request = json.loads(sys.stdin.buffer.readline(150001))
cpu_seconds = max(1, math.ceil(request["limits"]["maxDurationMs"] / 1000))
resource.setrlimit(resource.RLIMIT_CPU, (cpu_seconds, cpu_seconds))
resource.setrlimit(resource.RLIMIT_FSIZE, (16 * 1024 * 1024, 16 * 1024 * 1024))
scope = {"INPUT": {s["id"]: s["value"] for s in request["sources"]}, "__name__": "__computation__"}
exec(compile(request["program"], "<research-computation>", "exec"), scope)
result = scope.get("RESULT")
if not isinstance(result, dict):
    raise ValueError("Set RESULT to a JSON-compatible dictionary")
print(json.dumps(result, allow_nan=False, separators=(",", ":")))
