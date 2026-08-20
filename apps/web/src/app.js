const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];

let state = null;
let systemStatus = null;
let evidenceFilter = "all";
let toastTimer = null;

const evidenceLabels = {
  literature: "Literature",
  success: "Success",
  failure: "Failure",
  unknown: "Unknown",
  observation: "Observation"
};

const hypothesisStatuses = {
  active: "Under Review",
  leading: "Leading",
  weakened: "Weakened"
};

const factorLabels = {
  informationGain: "Information Gain",
  feasibility: "Feasibility",
  novelty: "Novelty",
  evidenceStrength: "Evidence Strength",
  safety: "Safety",
  costEfficiency: "Cost Efficiency"
};

const candidateCategories = {
  "hypothesis-discrimination": "Hypothesis Discrimination",
  "failure-inversion": "Failure Inversion",
  replication: "Independent Replication",
  "boundary-transfer": "Transfer Boundary"
};

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function formatTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-GB", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  }).format(date);
}

function showToast(message) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 2600);
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    headers: { "Content-Type": "application/json", ...(options.headers ?? {}) },
    ...options
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error || "The operation failed");
  return payload;
}

function setBusy(button, busy, label = "Working...") {
  if (!button) return;
  if (busy) {
    button.dataset.previousLabel = button.textContent;
    button.textContent = label;
    button.disabled = true;
  } else {
    button.textContent = button.dataset.previousLabel || button.textContent;
    button.disabled = false;
  }
}

function renderOverview() {
  $("#projectName").textContent = state.project.name;
  $("#privacyBadge").textContent = state.project.privacy;
  $("#sandboxWarning").textContent = state.meta.warning;
  $("#cycleNumber").textContent = String(state.project.cycle).padStart(2, "0");
  $("#projectObjective").textContent = state.project.objective;
  $("#projectConstraints").innerHTML = state.project.constraints
    .map((constraint) => `<span>${escapeHtml(constraint)}</span>`)
    .join("");

  $("#metricEvidence").textContent = state.metrics.evidenceCount;
  $("#metricHypotheses").textContent = state.metrics.hypothesisCount;
  $("#metricFailures").textContent = state.metrics.failureCount;
  $("#metricAwaiting").textContent = state.metrics.awaitingResultCount;

  const hasOpenCandidates = state.metrics.openCandidateCount > 0;
  $("#generateButton").disabled = hasOpenCandidates;
  $("#generateButtonSecondary").disabled = hasOpenCandidates;
  const generationLabel = hasOpenCandidates ? "Review Current Candidates First" : "Generate Next Candidates";
  $("#generateButton").textContent = generationLabel;
  $("#generateButtonSecondary").textContent = hasOpenCandidates ? "Candidates Await Review" : "Generate Candidates";
}

function renderSystemStatus() {
  const apiOnline = systemStatus?.api?.status === "online";
  const agentConnected = systemStatus?.agent?.status === "connected";
  const apiStatus = $("#apiStatus");
  const agentTopStatus = $("#agentTopStatus");
  const agentBadge = $("#agentConnectionBadge");

  apiStatus.className = `system-status ${apiOnline ? "status-online" : "status-offline"}`;
  apiStatus.innerHTML = `<i></i> ${apiOnline ? "API connected" : "API unavailable"}`;
  agentTopStatus.className = `system-status ${agentConnected ? "status-online" : "status-offline"}`;
  agentTopStatus.innerHTML = `<i></i> ${agentConnected ? "Agent connected" : "Agent not configured"}`;

  $("#apiCapability").textContent = systemStatus?.api?.label || "Unavailable";
  $("#engineCapability").textContent = systemStatus?.engine?.label || "Unavailable";
  $("#storageCapability").textContent = systemStatus?.storage?.label || "Unavailable";
  $("#agentCapability").textContent = systemStatus?.agent?.label || "Not configured";
  $("#agentStatusMessage").textContent = systemStatus?.agent?.message
    || "The current candidate generator is a deterministic research engine, not an LLM agent.";

  agentBadge.className = `agent-connection-badge ${agentConnected ? "is-online" : "is-offline"}`;
  agentBadge.textContent = agentConnected ? "Connected" : "Not Configured";
}

function renderEvidence() {
  const filtered = evidenceFilter === "all"
    ? state.evidence
    : state.evidence.filter((item) => item.type === evidenceFilter);
  const sorted = [...filtered].sort(
    (a, b) => new Date(b.availableToSystemAt) - new Date(a.availableToSystemAt)
  );

  $("#evidenceList").innerHTML = sorted.map((item) => `
    <article class="evidence-card">
      <span class="evidence-type type-${escapeHtml(item.type)}">${escapeHtml(evidenceLabels[item.type] || item.type)}</span>
      <div class="evidence-body">
        <h3>${escapeHtml(item.title)}</h3>
        <p>${escapeHtml(item.summary)}</p>
        <div class="evidence-meta">
          <span>${escapeHtml(item.source)}</span>
          <span>Available to system ${escapeHtml(formatTime(item.availableToSystemAt))}</span>
          <span>Cycle ${escapeHtml(item.cycle)}</span>
        </div>
      </div>
      <span class="confidence-stamp" title="Evidence confidence">${Math.round(item.confidence * 100)}%</span>
    </article>
  `).join("");
}

function renderHypotheses() {
  const hypothesisCount = state.hypotheses.length;
  $("#hypothesisCount").textContent = `${hypothesisCount} active ${hypothesisCount === 1 ? "hypothesis" : "hypotheses"}`;
  $("#hypothesisGrid").innerHTML = [...state.hypotheses]
    .sort((a, b) => b.confidence - a.confidence)
    .map((item) => `
      <article class="hypothesis-card">
        <div class="hypothesis-top">
          <span class="hypothesis-id">${escapeHtml(item.id)}</span>
          <span class="status-chip status-${escapeHtml(item.status)}">${escapeHtml(hypothesisStatuses[item.status] || item.status)}</span>
        </div>
        <h3>${escapeHtml(item.title)}</h3>
        <p>${escapeHtml(item.statement)}</p>
        <div class="confidence-row">
          <span>Evidence-updated confidence</span>
          <strong>${Math.round(item.confidence * 100)}%</strong>
        </div>
        <div class="confidence-track"><i style="width:${Math.round(item.confidence * 100)}%"></i></div>
        <div class="evidence-balance">
          <span>Supporting evidence ${item.supportingEvidence.length}</span>
          <span>Counterevidence ${item.opposingEvidence.length}</span>
        </div>
      </article>
    `).join("");
}

function candidateStatus(item) {
  return {
    approved: "Approved",
    rejected: "Rejected",
    deferred: "Deferred This Cycle",
    completed: "Result Submitted"
  }[item.status] || "";
}

function renderCandidates() {
  const candidates = [...state.candidates].sort((a, b) => {
    if (a.cycle !== b.cycle) return b.cycle - a.cycle;
    return b.score - a.score;
  });
  $("#candidateEmpty").hidden = candidates.length > 0;
  $("#candidateList").innerHTML = candidates.map((item) => {
    const actions = item.status === "proposed"
      ? `<div class="candidate-actions">
          <button class="candidate-action approve-action" data-action="approve" data-id="${escapeHtml(item.id)}" type="button">Approve Experiment</button>
          <button class="candidate-action reject-action" data-action="reject" data-id="${escapeHtml(item.id)}" type="button">Defer</button>
        </div>`
      : `<div class="candidate-status">${escapeHtml(candidateStatus(item))}</div>`;
    const factors = Object.entries(item.factors).map(([key, value]) => `
      <div class="factor">
        <span><em>${escapeHtml(factorLabels[key] || key)}</em><b>${value}</b></span>
        <div class="factor-track"><i style="width:${value}%"></i></div>
      </div>
    `).join("");

    return `
      <article class="candidate-card is-${escapeHtml(item.status)}">
        <div class="candidate-score"><span><strong>${item.score}</strong><small>Overall Score</small></span></div>
        <div class="candidate-main">
          <h3>${escapeHtml(item.name)}</h3>
          <p>${escapeHtml(item.rationale)}</p>
          <div class="candidate-labels">
            <span>${escapeHtml(candidateCategories[item.category] || item.category)}</span>
            <span>Cycle ${item.cycle}</span>
            <span>${item.sources.length} sources</span>
          </div>
        </div>
        <div class="factor-grid">${factors}</div>
        ${actions}
      </article>
    `;
  }).join("");

  $$('[data-action="approve"]').forEach((button) => button.addEventListener("click", approveCandidate));
  $$('[data-action="reject"]').forEach((button) => button.addEventListener("click", rejectCandidate));
}

function renderExperiments() {
  const experiments = [...state.experiments].sort((a, b) => b.cycle - a.cycle);
  if (!experiments.length) {
    $("#experimentQueue").innerHTML = '<div class="queue-empty">No approved experiments yet. Approved candidates will appear here.</div>';
    return;
  }

  $("#experimentQueue").innerHTML = experiments.map((item) => {
    const candidate = state.candidates.find((candidateItem) => candidateItem.id === item.candidateId);
    const right = item.status === "awaiting-result"
      ? `<button class="result-button" data-experiment-id="${escapeHtml(item.id)}" type="button">Submit Result</button>`
      : `<span class="result-summary">${escapeHtml({ supported: "Supported", contradicted: "Contradicted", inconclusive: "Inconclusive" }[item.result?.outcome] || "Completed")}</span>`;
    return `
      <article class="experiment-row">
        <span class="experiment-id">${escapeHtml(item.id)}</span>
        <div class="experiment-copy">
          <strong>${escapeHtml(candidate?.name || "Unknown Candidate")}</strong>
          <small>${escapeHtml(item.protocol.note)}</small>
        </div>
        ${right}
      </article>
    `;
  }).join("");

  $$('[data-experiment-id]').forEach((button) => button.addEventListener("click", openResultDialog));
}

function renderTimeline() {
  const selected = $("#cycleFilter").value || "all";
  const events = selected === "all"
    ? state.events
    : state.events.filter((item) => item.cycle <= Number(selected));
  $("#timelineList").innerHTML = [...events].reverse().map((item) => `
    <article class="timeline-item">
      <span class="timeline-cycle">CYCLE ${String(item.cycle).padStart(2, "0")}</span>
      <div class="timeline-copy">
        <strong>${escapeHtml(item.title)}</strong>
        <p>${escapeHtml(item.detail)}</p>
      </div>
      <span class="timeline-time">${escapeHtml(formatTime(item.timestamp))}</span>
    </article>
  `).join("");
}

function renderCycleOptions() {
  const select = $("#cycleFilter");
  const current = select.value || "all";
  const cycles = [...new Set(state.events.map((item) => item.cycle))].sort((a, b) => a - b);
  select.innerHTML = [
    '<option value="all">Complete Research Record</option>',
    ...cycles.map((cycle) => `<option value="${cycle}">Through Cycle ${cycle}</option>`)
  ].join("");
  select.value = [...select.options].some((option) => option.value === current) ? current : "all";
}

function renderAll() {
  renderOverview();
  renderSystemStatus();
  renderEvidence();
  renderHypotheses();
  renderCandidates();
  renderExperiments();
  renderCycleOptions();
  renderTimeline();
}

async function generateCandidates(event) {
  const button = event.currentTarget;
  setBusy(button, true, "Generating candidates...");
  try {
    state = await api("/api/candidates/generate", { method: "POST" });
    renderAll();
    showToast("Three complementary candidates are ready for researcher review.");
    location.hash = "#candidates";
  } catch (error) {
    showToast(error.message);
  } finally {
    setBusy(button, false);
    if (state) renderOverview();
  }
}

async function approveCandidate(event) {
  const button = event.currentTarget;
  setBusy(button, true, "Approving...");
  try {
    state = await api(`/api/candidates/${encodeURIComponent(button.dataset.id)}/approve`, { method: "POST" });
    renderAll();
    showToast("Researcher approval recorded. The experiment is awaiting a result.");
  } catch (error) {
    showToast(error.message);
    setBusy(button, false);
  }
}

async function rejectCandidate(event) {
  const button = event.currentTarget;
  const reason = window.prompt("Why should this candidate be deferred?", "Insufficient information gain or lower resource priority");
  if (reason === null) return;
  setBusy(button, true, "Recording...");
  try {
    state = await api(`/api/candidates/${encodeURIComponent(button.dataset.id)}/reject`, {
      method: "POST",
      body: JSON.stringify({ reason })
    });
    renderAll();
    showToast("The deferral reason was added to the research audit trail.");
  } catch (error) {
    showToast(error.message);
    setBusy(button, false);
  }
}

function openResultDialog(event) {
  const experimentId = event.currentTarget.dataset.experimentId;
  const experiment = state.experiments.find((item) => item.id === experimentId);
  const candidate = state.candidates.find((item) => item.id === experiment.candidateId);
  $("#resultExperimentId").value = experimentId;
  $("#resultExperimentName").textContent = candidate.name;
  $("#observedYield").value = "";
  $("#resultNotes").value = "";
  $('#resultForm input[name="outcome"][value="supported"]').checked = true;
  $("#resultDialog").showModal();
}

async function submitResult(event) {
  event.preventDefault();
  const submitButton = event.submitter;
  setBusy(submitButton, true, "Adding evidence...");
  const experimentId = $("#resultExperimentId").value;
  const outcome = $('#resultForm input[name="outcome"]:checked').value;
  try {
    state = await api(`/api/experiments/${encodeURIComponent(experimentId)}/result`, {
      method: "POST",
      body: JSON.stringify({
        outcome,
        observedYield: $("#observedYield").value,
        notes: $("#resultNotes").value
      })
    });
    $("#resultDialog").close();
    renderAll();
    showToast("The result was appended to the evidence ledger and the target hypothesis was updated.");
  } catch (error) {
    showToast(error.message);
  } finally {
    setBusy(submitButton, false);
  }
}

async function resetSandbox() {
  const confirmed = window.confirm("Reset the public sandbox? Candidates and results created in this demo will be cleared.");
  if (!confirmed) return;
  try {
    state = await api("/api/reset", { method: "POST" });
    evidenceFilter = "all";
    $$(".filter").forEach((button) => button.classList.toggle("active", button.dataset.filter === "all"));
    renderAll();
    showToast("The public sandbox was restored to its initial research state.");
  } catch (error) {
    showToast(error.message);
  }
}

function setupNavigation() {
  const sections = $$(".workspace-view[id]");
  const links = $$(".nav-link");
  const activateView = () => {
    const requestedId = (location.hash || "#overview").slice(1);
    const target = sections.find((section) => section.id === requestedId) || $("#overview");
    const targetHash = `#${target.id}`;
    sections.forEach((section) => section.classList.toggle("active-view", section === target));
    links.forEach((link) => link.classList.toggle("active", link.getAttribute("href") === targetHash));
    const activeLink = links.find((link) => link.getAttribute("href") === targetHash);
    const label = activeLink?.dataset.viewLabel
      || activeLink?.textContent.replace(/^\d+\s*/, "").trim()
      || "Command Center";
    $("#activeModuleLabel").textContent = label.toUpperCase();
    target.scrollTop = 0;
  };

  window.addEventListener("hashchange", activateView);
  activateView();
}

async function init() {
  try {
    state = await api("/api/state");
    try {
      systemStatus = await api("/api/system/status");
    } catch {
      systemStatus = {
        api: { status: "offline", label: "Unavailable" },
        engine: { label: "Unknown" },
        storage: { label: "Unknown" },
        agent: { status: "not-configured", label: "Not configured" }
      };
    }
    renderAll();
  } catch (error) {
    showToast(`Unable to load the research state: ${error.message}`);
  }

  $("#generateButton").addEventListener("click", generateCandidates);
  $("#generateButtonSecondary").addEventListener("click", generateCandidates);
  $("#resetButton").addEventListener("click", resetSandbox);
  $("#cycleFilter").addEventListener("change", renderTimeline);
  $("#resultForm").addEventListener("submit", submitResult);
  $$(".dialog-close, .cancel-dialog").forEach((button) => button.addEventListener("click", () => $("#resultDialog").close()));
  $("#evidenceFilters").addEventListener("click", (event) => {
    const button = event.target.closest("[data-filter]");
    if (!button) return;
    evidenceFilter = button.dataset.filter;
    $$(".filter").forEach((item) => item.classList.toggle("active", item === button));
    renderEvidence();
  });
  setupNavigation();
}

init();
