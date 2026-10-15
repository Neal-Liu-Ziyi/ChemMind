FROM python:3.11.16-slim-bookworm@sha256:528257d48c1da0dcecc2e725d1ae34498d60c965f1241e39cd6a85a8859bdf84
ARG RUNNER_SHA256
ARG SUPERVISOR_SHA256
LABEL org.auto-r.computation.version="2" org.auto-r.computation.runner-sha256=$RUNNER_SHA256 org.auto-r.computation.supervisor-sha256=$SUPERVISOR_SHA256
WORKDIR /app
COPY runner.py /app/runner.py
COPY supervisor.py /app/supervisor.py
RUN chmod 0444 /app/runner.py /app/supervisor.py && chmod 0755 /app
USER 65534:65534
WORKDIR /tmp
ENTRYPOINT ["python", "-I", "-B", "/app/supervisor.py"]
