"""PID 1 enforces elapsed time independently of the host and submitted code."""
import json
import os
import selectors
import signal
import subprocess
import sys


def input_timeout(_signum, _frame):
    os._exit(124)


# A disconnected or stalled sender cannot leave an idle container indefinitely.
signal.signal(signal.SIGALRM, input_timeout)
signal.alarm(5)
raw = sys.stdin.buffer.readline(150001)
request = json.loads(raw)
duration = request["limits"]["maxDurationMs"]
output_limit = request["limits"]["maxOutputBytes"]
if type(duration) is not int or not 100 <= duration <= 30000:
    raise ValueError("Invalid computation duration")
if type(output_limit) is not int or not 1024 <= output_limit <= 100000:
    raise ValueError("Invalid computation output limit")
signal.setitimer(signal.ITIMER_REAL, duration / 1000)

# Submitted code runs in a separate process, so changing its Python globals or
# signal handlers cannot cancel this supervisor's timeout. Exiting PID 1 also
# stops any descendants in the private container PID namespace.
child = subprocess.Popen(
    [sys.executable, "-I", "-B", "/app/runner.py"],
    stdin=subprocess.PIPE,
    stdout=subprocess.PIPE,
    stderr=subprocess.PIPE,
    start_new_session=True,
)
try:
    child.stdin.write(raw)
    child.stdin.close()
except BrokenPipeError:
    pass
streams = selectors.DefaultSelector()
streams.register(child.stdout, selectors.EVENT_READ, sys.stdout.buffer)
streams.register(child.stderr, selectors.EVENT_READ, sys.stderr.buffer)
written = 0
while streams.get_map():
    for key, _ in streams.select():
        chunk = os.read(key.fd, min(8192, output_limit - written + 1))
        if not chunk:
            streams.unregister(key.fileobj)
            key.fileobj.close()
            continue
        written += len(chunk)
        if written > output_limit:
            os._exit(125)
        key.data.write(chunk)
        key.data.flush()
# The PID 1 alarm also bounds stalled stdin writes, forwarding and descendants
# that retain a pipe, not only time spent waiting for the direct child.
code = child.wait()
sys.exit(code if code >= 0 else 128 - code)
