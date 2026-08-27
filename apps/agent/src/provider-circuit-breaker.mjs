export const DEFAULT_PROVIDER_CIRCUIT_POLICY = Object.freeze({
  policyId: "model-provider-circuit-v1",
  version: 1,
  failureThreshold: 3,
  failureWindowSeconds: 60,
  baseOpenSeconds: 10,
  maxOpenSeconds: 300,
  maxConcurrentRequests: 2,
  halfOpenMaxRequests: 1
});

export function initialProviderCircuitState(providerKey, now = new Date()) {
  return {
    providerKey,
    state: "closed",
    consecutiveFailures: 0,
    openCount: 0,
    activeRequests: 0,
    halfOpenInFlight: 0,
    openedAt: null,
    nextProbeAt: null,
    lastFailureAt: null,
    lastSuccessAt: null,
    stateVersion: 1,
    updatedAt: new Date(now).toISOString()
  };
}

function iso(value) {
  return value ? new Date(value).toISOString() : null;
}

function elapsedSeconds(from, to) {
  return from ? (new Date(to).getTime() - new Date(from).getTime()) / 1000 : Number.POSITIVE_INFINITY;
}

export function acquireProviderCircuitPermit({ state, policy = DEFAULT_PROVIDER_CIRCUIT_POLICY, now = new Date() }) {
  const current = { ...state };
  const at = new Date(now);
  if (current.state === "open" && current.nextProbeAt && at < new Date(current.nextProbeAt)) {
    return { allowed: false, reasonCode: "PROVIDER_CIRCUIT_OPEN", state: current, retryAt: iso(current.nextProbeAt) };
  }
  if (current.activeRequests >= policy.maxConcurrentRequests) {
    return { allowed: false, reasonCode: "PROVIDER_BACKPRESSURE", state: current, retryAt: null };
  }
  const halfOpen = current.state === "open" || current.state === "half-open";
  if (halfOpen && current.halfOpenInFlight >= policy.halfOpenMaxRequests) {
    return { allowed: false, reasonCode: "PROVIDER_HALF_OPEN_BUSY", state: current, retryAt: iso(current.nextProbeAt) };
  }
  const next = {
    ...current,
    state: halfOpen ? "half-open" : "closed",
    activeRequests: current.activeRequests + 1,
    halfOpenInFlight: halfOpen ? current.halfOpenInFlight + 1 : 0,
    stateVersion: current.stateVersion + 1,
    updatedAt: at.toISOString()
  };
  return { allowed: true, reasonCode: halfOpen ? "PROVIDER_HALF_OPEN_PROBE" : "PROVIDER_CIRCUIT_CLOSED", state: next, retryAt: null };
}

export function completeProviderCircuitRequest({ state, policy = DEFAULT_PROVIDER_CIRCUIT_POLICY, outcome, now = new Date(), retryAfterSeconds = 0 }) {
  const at = new Date(now);
  const activeRequests = Math.max(0, state.activeRequests - 1);
  const halfOpenInFlight = Math.max(0, state.halfOpenInFlight - 1);
  if (outcome === "success") {
    return {
      ...state,
      state: "closed",
      consecutiveFailures: 0,
      activeRequests,
      halfOpenInFlight: 0,
      openedAt: null,
      nextProbeAt: null,
      lastSuccessAt: at.toISOString(),
      stateVersion: state.stateVersion + 1,
      updatedAt: at.toISOString()
    };
  }
  if (outcome === "neutral") {
    return {
      ...state,
      activeRequests,
      halfOpenInFlight,
      stateVersion: state.stateVersion + 1,
      updatedAt: at.toISOString()
    };
  }
  const inWindow = elapsedSeconds(state.lastFailureAt, at) <= policy.failureWindowSeconds;
  const consecutiveFailures = inWindow ? state.consecutiveFailures + 1 : 1;
  const shouldOpen = state.state === "half-open" || consecutiveFailures >= policy.failureThreshold;
  if (!shouldOpen) {
    return {
      ...state,
      state: "closed",
      consecutiveFailures,
      activeRequests,
      halfOpenInFlight,
      lastFailureAt: at.toISOString(),
      stateVersion: state.stateVersion + 1,
      updatedAt: at.toISOString()
    };
  }
  const openCount = state.openCount + 1;
  const exponentialSeconds = Math.min(policy.maxOpenSeconds, policy.baseOpenSeconds * (2 ** Math.max(0, openCount - 1)));
  const openSeconds = Math.max(exponentialSeconds, Number(retryAfterSeconds || 0));
  return {
    ...state,
    state: "open",
    consecutiveFailures,
    openCount,
    activeRequests,
    halfOpenInFlight: 0,
    openedAt: at.toISOString(),
    nextProbeAt: new Date(at.getTime() + openSeconds * 1000).toISOString(),
    lastFailureAt: at.toISOString(),
    stateVersion: state.stateVersion + 1,
    updatedAt: at.toISOString()
  };
}
