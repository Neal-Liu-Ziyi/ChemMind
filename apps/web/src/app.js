const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];

let state = null;
let systemStatus = null;
let projects = [];
let activeProjectId = null;
let evidenceFilter = "all";
let projectFilter = "all";
let projectSearch = "";
let toastTimer = null;
let reactionComponentCounter = 0;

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
  weakened: "Weakened",
  retired: "Retired"
};

const reactionOutcomes = {
  success: "Success",
  failure: "Failure",
  inconclusive: "Inconclusive",
  unknown: "Unknown"
};

const reactionRoles = {
  reactant: "Reactant",
  product: "Product",
  reagent: "Reagent",
  catalyst: "Catalyst",
  ligand: "Ligand",
  base: "Base",
  additive: "Additive",
  solvent: "Solvent"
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

function projectApi(path) {
  const separator = path.includes("?") ? "&" : "?";
  return `${path}${separator}projectId=${encodeURIComponent(activeProjectId)}`;
}

function lines(value) {
  return String(value ?? "").split(/\r?\n/).map((item) => item.trim()).filter(Boolean);
}

function localDateTimeValue(date = new Date()) {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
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
  $("#projectNoticeTitle").textContent = state.project.mode === "public-sandbox"
    ? "Public Simulation Sandbox"
    : "Private Local Research Project";
  $("#projectRecordId").textContent = state.project.id;
  $("#resetButton").hidden = state.project.mode !== "public-sandbox";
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
  const testableHypothesisCount = state.hypotheses.filter((item) => item.status !== "retired").length;
  const hasCompetingHypotheses = testableHypothesisCount >= 2;
  $("#generateButton").disabled = hasOpenCandidates || !hasCompetingHypotheses;
  $("#generateButtonSecondary").disabled = hasOpenCandidates || !hasCompetingHypotheses;
  const generationLabel = !hasCompetingHypotheses
    ? "Two Hypotheses Required"
    : hasOpenCandidates
      ? "Review Current Candidates First"
      : "Generate Next Candidates";
  $("#generateButton").textContent = generationLabel;
  $("#generateButtonSecondary").textContent = !hasCompetingHypotheses
    ? "Two Hypotheses Required"
    : hasOpenCandidates
      ? "Candidates Await Review"
      : "Generate Candidates";
}

function renderProjectSelector() {
  const select = $("#projectSelector");
  const activeProjects = projects.filter((project) => project.status === "active");
  select.innerHTML = activeProjects.map((project) => `
    <option value="${escapeHtml(project.id)}">${escapeHtml(project.name)}</option>
  `).join("");
  select.value = activeProjectId;
}

function renderProjects() {
  const activeCount = projects.filter((project) => project.status === "active").length;
  const archivedCount = projects.length - activeCount;
  $("#activeProjectCount").textContent = activeCount;
  $("#archivedProjectCount").textContent = archivedCount;
  $("#totalProjectCount").textContent = projects.length;

  const query = projectSearch.trim().toLowerCase();
  const visibleProjects = projects.filter((project) => {
    const matchesStatus = projectFilter === "all" || project.status === projectFilter;
    const matchesSearch = !query
      || project.name.toLowerCase().includes(query)
      || project.objective.toLowerCase().includes(query);
    return matchesStatus && matchesSearch;
  });

  $("#projectTableBody").innerHTML = visibleProjects.map((project) => {
    const isPublic = project.mode === "public-sandbox";
    const isArchived = project.status === "archived";
    const isCurrent = project.id === activeProjectId;
    const openAction = isArchived
      ? ""
      : isCurrent
        ? '<span class="project-current">Current</span>'
        : `<button class="table-action" data-project-action="open" data-project-id="${escapeHtml(project.id)}" type="button">Open</button>`;
    const lifecycleActions = isPublic
      ? '<span class="protected-label">Protected</span>'
      : isArchived
        ? `<button class="table-action" data-project-action="restore" data-project-id="${escapeHtml(project.id)}" type="button">Restore</button>
           <button class="table-action table-action-danger" data-project-action="delete" data-project-id="${escapeHtml(project.id)}" type="button">Delete</button>`
        : `<button class="table-action" data-project-action="archive" data-project-id="${escapeHtml(project.id)}" type="button">Archive</button>`;

    return `
      <tr class="${isArchived ? "is-archived" : ""}">
        <td>
          <strong>${escapeHtml(project.name)}</strong>
          <small>${escapeHtml(project.objective)}</small>
        </td>
        <td><span class="project-type">${isPublic ? "Public Sandbox" : "Private Local"}</span></td>
        <td><span class="project-status status-${escapeHtml(project.status)}">${isArchived ? "Archived" : "Active"}</span></td>
        <td>${project.evidenceCount}</td>
        <td>${project.reactionCount}</td>
        <td>${project.cycle}</td>
        <td><time datetime="${escapeHtml(project.updatedAt)}">${escapeHtml(formatTime(project.updatedAt))}</time></td>
        <td><div class="project-row-actions">${openAction}${lifecycleActions}</div></td>
      </tr>`;
  }).join("");

  $("#projectTableEmpty").hidden = visibleProjects.length > 0;
  $(".project-table").hidden = visibleProjects.length === 0;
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

  if (!sorted.length) {
    $("#evidenceList").innerHTML = `
      <div class="ledger-empty">
        <strong>No evidence recorded</strong>
        <span>Use Add Evidence to create the first append-only record for this project.</span>
      </div>`;
    return;
  }

  $("#evidenceList").innerHTML = sorted.map((item) => `
    <article class="evidence-card">
      <span class="evidence-type type-${escapeHtml(item.type)}">${escapeHtml(evidenceLabels[item.type] || item.type)}</span>
      <div class="evidence-body">
        <h3>${escapeHtml(item.title)}</h3>
        <p>${escapeHtml(item.summary)}</p>
        <div class="evidence-meta">
          <span>${escapeHtml(item.sourceTitle || item.source)}</span>
          <span>${escapeHtml(item.evidenceBasis || "reported")}</span>
          <span>Observed ${escapeHtml(formatTime(item.observedAt))}</span>
          <span>Recorded ${escapeHtml(formatTime(item.recordedAt || item.availableToSystemAt))}</span>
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
  const testableCount = state.hypotheses.filter((item) => item.status !== "retired").length;
  const editable = state.project.mode !== "public-sandbox" && state.project.status === "active";
  $("#hypothesisCount").textContent = `${testableCount} testable | ${hypothesisCount} total`;
  $("#addHypothesisButton").hidden = state.project.mode === "public-sandbox";
  $("#addHypothesisButton").disabled = !editable;
  if (!hypothesisCount) {
    $("#hypothesisGrid").innerHTML = `
      <div class="ledger-empty">
        <strong>No hypotheses recorded</strong>
        <span>Create at least two competing, testable explanations before generating experiment candidates.</span>
      </div>`;
    return;
  }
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
        <div class="hypothesis-card-footer">
          <span>Version ${escapeHtml(item.currentVersion || 1)}</span>
          <div class="hypothesis-actions">
            <button type="button" data-hypothesis-action="history" data-hypothesis-id="${escapeHtml(item.id)}">History</button>
            ${editable ? `
              <button type="button" data-hypothesis-action="evidence" data-hypothesis-id="${escapeHtml(item.id)}">Link Evidence</button>
              <button type="button" data-hypothesis-action="revise" data-hypothesis-id="${escapeHtml(item.id)}">Revise</button>
            ` : ""}
          </div>
        </div>
      </article>
    `).join("");
}

function renderReactions() {
  const reactions = state.reactions || [];
  const editable = state.project.mode !== "public-sandbox" && state.project.status === "active";
  const unvalidatedCount = reactions.reduce(
    (total, reaction) => total + reaction.components.filter(
      (component) => component.structureStatus === "unvalidated" && component.smiles
    ).length,
    0
  );
  $("#reactionTotal").textContent = reactions.length;
  $("#reactionSuccess").textContent = reactions.filter((item) => item.outcome === "success").length;
  $("#reactionFailure").textContent = reactions.filter((item) => item.outcome === "failure").length;
  $("#reactionUnvalidated").textContent = unvalidatedCount;
  $("#addReactionButton").hidden = state.project.mode === "public-sandbox";
  $("#addReactionButton").disabled = !editable;
  $("#exportReactionsButton").disabled = reactions.length === 0;

  if (!reactions.length) {
    $("#reactionList").innerHTML = `
      <div class="ledger-empty">
        <strong>No structured reactions recorded</strong>
        <span>${editable
          ? "Record a reaction after adding its source to the Evidence Ledger."
          : "This project does not contain structured reaction records."}</span>
      </div>`;
    return;
  }

  $("#reactionList").innerHTML = [...reactions].reverse().map((reaction) => {
    const componentsFor = (roles) => reaction.components
      .filter((component) => roles.includes(component.role))
      .map((component) => `
        <span><b>${escapeHtml(reactionRoles[component.role] || component.role)}</b>${escapeHtml(component.name || component.smiles)}</span>
      `).join("");
    const conditions = [
      reaction.temperatureC == null ? null : `${reaction.temperatureC} C`,
      reaction.durationHours == null ? null : `${reaction.durationHours} h`,
      reaction.yieldPercent == null ? null : `${reaction.yieldPercent}% yield`,
      reaction.selectivityPercent == null ? null : `${reaction.selectivityPercent}% selectivity`
    ].filter(Boolean);
    return `
      <article class="reaction-record">
        <div class="reaction-record-top">
          <div>
            <span class="reaction-id">${escapeHtml(reaction.id)}</span>
            <h3>${escapeHtml(reaction.title)}</h3>
          </div>
          <div class="reaction-statuses">
            <span class="reaction-outcome outcome-${escapeHtml(reaction.outcome)}">${escapeHtml(reactionOutcomes[reaction.outcome] || reaction.outcome)}</span>
            <span class="structure-status">Unvalidated structures</span>
          </div>
        </div>
        <code class="reaction-smiles">${escapeHtml(reaction.reactionSmiles)}</code>
        <div class="reaction-component-groups">
          <div><small>Inputs</small>${componentsFor(["reactant", "reagent", "catalyst", "ligand", "base", "additive", "solvent"])}</div>
          <div><small>Products</small>${componentsFor(["product"])}</div>
        </div>
        <div class="reaction-record-meta">
          ${conditions.map((item) => `<span>${escapeHtml(item)}</span>`).join("")}
          <span>Source: ${escapeHtml(reaction.sourceEvidenceTitle)}</span>
          <span>Available ${escapeHtml(formatTime(reaction.availableToSystemAt))}</span>
        </div>
      </article>`;
  }).join("");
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
  renderProjects();
  renderOverview();
  renderSystemStatus();
  renderEvidence();
  renderHypotheses();
  renderReactions();
  renderCandidates();
  renderExperiments();
  renderCycleOptions();
  renderTimeline();
}

async function generateCandidates(event) {
  const button = event.currentTarget;
  setBusy(button, true, "Generating candidates...");
  try {
    state = await api(projectApi("/api/candidates/generate"), { method: "POST" });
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
    state = await api(projectApi(`/api/candidates/${encodeURIComponent(button.dataset.id)}/approve`), { method: "POST" });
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
    state = await api(projectApi(`/api/candidates/${encodeURIComponent(button.dataset.id)}/reject`), {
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
    state = await api(projectApi(`/api/experiments/${encodeURIComponent(experimentId)}/result`), {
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
    state = await api(projectApi("/api/reset"), { method: "POST" });
    evidenceFilter = "all";
    $$(".filter").forEach((button) => button.classList.toggle("active", button.dataset.filter === "all"));
    renderAll();
    showToast("The public sandbox was restored to its initial research state.");
  } catch (error) {
    showToast(error.message);
  }
}

async function refreshProjects() {
  const payload = await api("/api/projects");
  projects = payload.projects;
  renderProjectSelector();
  renderProjects();
}

async function loadProject(projectId) {
  activeProjectId = projectId;
  $("#projectSelector").disabled = true;
  try {
    state = await api(projectApi("/api/state"));
    evidenceFilter = "all";
    $$(".filter").forEach((button) => button.classList.toggle("active", button.dataset.filter === "all"));
    renderProjectSelector();
    renderAll();
  } finally {
    $("#projectSelector").disabled = false;
  }
}

async function switchProject(event) {
  try {
    await loadProject(event.currentTarget.value);
    showToast(`Opened ${state.project.name}.`);
  } catch (error) {
    showToast(error.message);
    renderProjectSelector();
  }
}

function openProjectDialog() {
  $("#projectForm").reset();
  $("#projectDialog").showModal();
  $("#newProjectName").focus();
}

async function handleProjectAction(event) {
  const button = event.target.closest("[data-project-action]");
  if (!button) return;
  const project = projects.find((item) => item.id === button.dataset.projectId);
  if (!project) return;

  const action = button.dataset.projectAction;
  if (action === "delete") {
    openDeleteProjectDialog(project);
    return;
  }

  setBusy(button, true, action === "open" ? "Opening..." : "Working...");
  try {
    if (action === "open") {
      await loadProject(project.id);
      location.hash = "#overview";
      showToast(`Opened ${project.name}.`);
      return;
    }

    if (action === "archive") {
      await api(`/api/projects/${encodeURIComponent(project.id)}/archive`, { method: "POST" });
      await refreshProjects();
      if (activeProjectId === project.id) {
        const fallback = projects.find((item) => item.mode === "public-sandbox" && item.status === "active")
          || projects.find((item) => item.status === "active");
        if (fallback) await loadProject(fallback.id);
      }
      showToast(`${project.name} was archived and is now read-only.`);
      return;
    }

    if (action === "restore") {
      await api(`/api/projects/${encodeURIComponent(project.id)}/restore`, { method: "POST" });
      await refreshProjects();
      showToast(`${project.name} was restored.`);
    }
  } catch (error) {
    showToast(error.message);
  } finally {
    setBusy(button, false);
  }
}

function openDeleteProjectDialog(project) {
  $("#deleteProjectId").value = project.id;
  $("#deleteProjectName").textContent = project.name;
  $("#deleteEvidenceCount").textContent = project.evidenceCount;
  $("#deleteHypothesisCount").textContent = project.hypothesisCount;
  $("#deleteReactionCount").textContent = project.reactionCount;
  $("#deleteExperimentCount").textContent = project.experimentCount;
  $("#deleteAuditCount").textContent = project.auditEventCount;
  $("#deleteProjectConfirmation").value = "";
  $("#confirmDeleteProjectButton").disabled = true;
  $("#deleteProjectDialog").showModal();
  $("#deleteProjectConfirmation").focus();
}

function updateDeleteConfirmation() {
  $("#confirmDeleteProjectButton").disabled = $("#deleteProjectConfirmation").value !== $("#deleteProjectName").textContent;
}

async function submitProjectDeletion(event) {
  event.preventDefault();
  const submitButton = event.submitter;
  const projectId = $("#deleteProjectId").value;
  const project = projects.find((item) => item.id === projectId);
  if (!project) return;

  setBusy(submitButton, true, "Deleting project...");
  try {
    await api(`/api/projects/${encodeURIComponent(projectId)}`, {
      method: "DELETE",
      body: JSON.stringify({ confirmationName: $("#deleteProjectConfirmation").value })
    });
    $("#deleteProjectDialog").close();
    await refreshProjects();
    showToast(`${project.name} and its local research records were permanently deleted.`);
  } catch (error) {
    showToast(error.message);
  } finally {
    setBusy(submitButton, false);
  }
}

async function submitProject(event) {
  event.preventDefault();
  const submitButton = event.submitter;
  setBusy(submitButton, true, "Creating project...");
  try {
    state = await api("/api/projects", {
      method: "POST",
      body: JSON.stringify({
        name: $("#newProjectName").value,
        objective: $("#newProjectObjective").value,
        constraints: lines($("#newProjectConstraints").value),
        successCriteria: lines($("#newProjectSuccess").value),
        budgetNotes: $("#newProjectBudget").value,
        safetyConstraints: lines($("#newProjectSafety").value),
        stopConditions: lines($("#newProjectStop").value)
      })
    });
    activeProjectId = state.project.id;
    await refreshProjects();
    $("#projectDialog").close();
    renderAll();
    showToast("Private research project created in PostgreSQL.");
  } catch (error) {
    showToast(error.message);
  } finally {
    setBusy(submitButton, false);
  }
}

function openEvidenceDialog() {
  $("#evidenceForm").reset();
  const now = localDateTimeValue();
  $("#evidenceObservedAt").value = now;
  $("#evidenceAvailableAt").value = now;
  $("#evidenceConfidence").value = "80";
  $("#evidenceConfidenceValue").textContent = "80%";
  $("#evidenceDialog").showModal();
  $("#evidenceTitle").focus();
}

async function submitEvidence(event) {
  event.preventDefault();
  const submitButton = event.submitter;
  setBusy(submitButton, true, "Appending evidence...");
  try {
    state = await api(`/api/projects/${encodeURIComponent(activeProjectId)}/evidence`, {
      method: "POST",
      body: JSON.stringify({
        type: $("#evidenceType").value,
        title: $("#evidenceTitle").value,
        summary: $("#evidenceSummary").value,
        sourceType: $("#evidenceSourceType").value,
        sourceTitle: $("#evidenceSourceTitle").value,
        sourceLocator: $("#evidenceSourceLocator").value,
        evidenceBasis: $("#evidenceBasis").value,
        confidence: Number($("#evidenceConfidence").value) / 100,
        observedAt: new Date($("#evidenceObservedAt").value).toISOString(),
        availableToSystemAt: new Date($("#evidenceAvailableAt").value).toISOString()
      })
    });
    await refreshProjects();
    $("#evidenceDialog").close();
    renderAll();
    showToast("Evidence and its audit event were appended to PostgreSQL.");
  } catch (error) {
    showToast(error.message);
  } finally {
    setBusy(submitButton, false);
  }
}

function reactionComponentRow(role = "reagent") {
  reactionComponentCounter += 1;
  const row = document.createElement("div");
  row.className = "reaction-component-row";
  row.dataset.componentRow = String(reactionComponentCounter);
  row.innerHTML = `
    <label><span>Role</span><select class="component-role" aria-label="Component role">${Object.entries(reactionRoles).map(([value, label]) => `
      <option value="${escapeHtml(value)}" ${value === role ? "selected" : ""}>${escapeHtml(label)}</option>
    `).join("")}</select></label>
    <label><span>Name</span><input class="component-name" type="text" maxlength="240" aria-label="Component name" /></label>
    <label><span>SMILES</span><input class="component-smiles" type="text" maxlength="2000" aria-label="Component SMILES" placeholder="e.g. CCO" /></label>
    <label><span>Amount</span><input class="component-amount" type="number" min="0" step="any" aria-label="Component amount" /></label>
    <label><span>Unit</span><input class="component-unit" type="text" maxlength="40" aria-label="Amount unit" placeholder="mmol" /></label>
    <label><span>Equiv.</span><input class="component-equivalents" type="number" min="0" step="any" aria-label="Equivalents" /></label>
    <button class="component-remove" type="button" aria-label="Remove component" title="Remove component">x</button>
  `;
  updateComponentRequirements(row);
  return row;
}

function updateComponentRequirements(row) {
  const structural = ["reactant", "product"].includes(row.querySelector(".component-role").value);
  const smiles = row.querySelector(".component-smiles");
  smiles.required = structural;
  smiles.placeholder = structural ? "Required SMILES" : "Optional SMILES";
}

function appendReactionComponent(role) {
  $("#reactionComponentRows").append(reactionComponentRow(role));
}

function openReactionDialog() {
  if (!state.evidence.length) {
    showToast("Add source evidence before recording a reaction.");
    location.hash = "#evidence";
    return;
  }
  $("#reactionForm").reset();
  $("#reactionSourceEvidence").innerHTML = [...state.evidence].reverse().map((evidence) => `
    <option value="${escapeHtml(evidence.id)}">${escapeHtml(evidence.title)} | ${escapeHtml(evidenceLabels[evidence.type] || evidence.type)}</option>
  `).join("");
  const now = localDateTimeValue();
  $("#reactionObservedAt").value = now;
  $("#reactionAvailableAt").value = now;
  $("#reactionComponentRows").replaceChildren();
  appendReactionComponent("reactant");
  appendReactionComponent("product");
  $("#reactionDialog").showModal();
  $("#reactionTitle").focus();
}

function optionalNumericInput(selector) {
  const value = $(selector).value;
  return value === "" ? null : Number(value);
}

async function submitReaction(event) {
  event.preventDefault();
  const submitButton = event.submitter;
  const components = $$(".reaction-component-row").map((row) => ({
    role: row.querySelector(".component-role").value,
    name: row.querySelector(".component-name").value,
    smiles: row.querySelector(".component-smiles").value,
    amountValue: row.querySelector(".component-amount").value,
    amountUnit: row.querySelector(".component-unit").value,
    equivalents: row.querySelector(".component-equivalents").value
  }));
  setBusy(submitButton, true, "Recording reaction...");
  try {
    state = await api(`/api/projects/${encodeURIComponent(activeProjectId)}/reactions`, {
      method: "POST",
      body: JSON.stringify({
        title: $("#reactionTitle").value,
        sourceEvidenceId: $("#reactionSourceEvidence").value,
        outcome: $("#reactionOutcome").value,
        temperatureC: optionalNumericInput("#reactionTemperature"),
        durationHours: optionalNumericInput("#reactionDuration"),
        yieldPercent: optionalNumericInput("#reactionYield"),
        selectivityPercent: optionalNumericInput("#reactionSelectivity"),
        observedAt: new Date($("#reactionObservedAt").value).toISOString(),
        availableToSystemAt: new Date($("#reactionAvailableAt").value).toISOString(),
        notes: $("#reactionNotes").value,
        components
      })
    });
    await refreshProjects();
    $("#reactionDialog").close();
    renderAll();
    showToast("The structured reaction and its source relationship were appended.");
  } catch (error) {
    showToast(error.message);
  } finally {
    setBusy(submitButton, false);
  }
}

function handleReactionComponentAction(event) {
  const row = event.target.closest(".reaction-component-row");
  if (!row) return;
  if (event.target.closest(".component-remove")) {
    row.remove();
    return;
  }
  if (event.target.closest(".component-role")) updateComponentRequirements(row);
}

function exportReactions() {
  if (!state.reactions?.length) return;
  const link = document.createElement("a");
  link.href = `/api/projects/${encodeURIComponent(activeProjectId)}/reactions/export.csv`;
  link.download = "";
  document.body.append(link);
  link.click();
  link.remove();
}

function openHypothesisDialog(hypothesis = null) {
  $("#hypothesisForm").reset();
  $("#hypothesisId").value = hypothesis?.id || "";
  $("#hypothesisTitle").value = hypothesis?.title || "";
  $("#hypothesisStatement").value = hypothesis?.statement || "";
  $("#hypothesisStatus").value = hypothesis?.status || "active";
  const confidence = Math.round((hypothesis?.confidence ?? 0.5) * 100);
  $("#hypothesisConfidence").value = String(confidence);
  $("#hypothesisConfidenceValue").textContent = `${confidence}%`;
  $("#hypothesisChangeReason").value = "";
  $("#hypothesisDialogTitle").textContent = hypothesis ? "Revise Hypothesis" : "Create Hypothesis";
  $("#hypothesisDialogDescription").textContent = hypothesis
    ? `Editing version ${hypothesis.currentVersion || 1}. Saving creates a new immutable version.`
    : "Record a testable explanation and why it belongs in the project.";
  $("#saveHypothesisButton").textContent = hypothesis ? "Save New Version" : "Create Hypothesis";
  $("#hypothesisDialog").showModal();
  $("#hypothesisTitle").focus();
}

async function submitHypothesis(event) {
  event.preventDefault();
  const submitButton = event.submitter;
  const hypothesisId = $("#hypothesisId").value;
  const path = hypothesisId
    ? `/api/projects/${encodeURIComponent(activeProjectId)}/hypotheses/${encodeURIComponent(hypothesisId)}`
    : `/api/projects/${encodeURIComponent(activeProjectId)}/hypotheses`;
  setBusy(submitButton, true, hypothesisId ? "Saving version..." : "Creating hypothesis...");
  try {
    state = await api(path, {
      method: hypothesisId ? "PATCH" : "POST",
      body: JSON.stringify({
        title: $("#hypothesisTitle").value,
        statement: $("#hypothesisStatement").value,
        status: $("#hypothesisStatus").value,
        confidence: Number($("#hypothesisConfidence").value) / 100,
        changeReason: $("#hypothesisChangeReason").value
      })
    });
    await refreshProjects();
    $("#hypothesisDialog").close();
    renderAll();
    showToast(hypothesisId
      ? "A new hypothesis version and audit event were recorded."
      : "The hypothesis and its initial version were recorded.");
  } catch (error) {
    showToast(error.message);
  } finally {
    setBusy(submitButton, false);
  }
}

function openHypothesisEvidenceDialog(hypothesis) {
  const linkedIds = new Set([
    ...(hypothesis.supportingEvidence || []),
    ...(hypothesis.opposingEvidence || [])
  ]);
  const availableEvidence = state.evidence.filter((item) => !linkedIds.has(item.id));
  if (!availableEvidence.length) {
    showToast(state.evidence.length
      ? "Every evidence record is already linked to this hypothesis."
      : "Add evidence to the project before linking it to a hypothesis.");
    return;
  }
  $("#hypothesisEvidenceForm").reset();
  $("#hypothesisEvidenceHypothesisId").value = hypothesis.id;
  $("#hypothesisEvidenceName").textContent = hypothesis.title;
  $("#hypothesisEvidenceId").innerHTML = availableEvidence.map((item) => `
    <option value="${escapeHtml(item.id)}">${escapeHtml(item.title)} | ${escapeHtml(evidenceLabels[item.type] || item.type)}</option>
  `).join("");
  $("#hypothesisEvidenceDialog").showModal();
  $("#hypothesisEvidenceId").focus();
}

async function submitHypothesisEvidence(event) {
  event.preventDefault();
  const submitButton = event.submitter;
  const hypothesisId = $("#hypothesisEvidenceHypothesisId").value;
  setBusy(submitButton, true, "Linking evidence...");
  try {
    state = await api(
      `/api/projects/${encodeURIComponent(activeProjectId)}/hypotheses/${encodeURIComponent(hypothesisId)}/evidence`,
      {
        method: "POST",
        body: JSON.stringify({
          evidenceId: $("#hypothesisEvidenceId").value,
          relationship: $("#hypothesisEvidenceRelationship").value,
          rationale: $("#hypothesisEvidenceRationale").value
        })
      }
    );
    await refreshProjects();
    $("#hypothesisEvidenceDialog").close();
    renderAll();
    showToast("The evidence relationship was appended to the hypothesis record.");
  } catch (error) {
    showToast(error.message);
  } finally {
    setBusy(submitButton, false);
  }
}

function historyVersionMarkup(version) {
  return `
    <article class="history-entry">
      <div><strong>Version ${escapeHtml(version.version)}</strong><time>${escapeHtml(formatTime(version.createdAt))}</time></div>
      <h3>${escapeHtml(version.title)}</h3>
      <p>${escapeHtml(version.statement)}</p>
      <div class="history-entry-meta">
        <span>${escapeHtml(hypothesisStatuses[version.status] || version.status)}</span>
        <span>${Math.round(version.confidence * 100)}% confidence</span>
        <span>${escapeHtml(version.changeSource)}</span>
      </div>
      <small>${escapeHtml(version.changeReason)}</small>
    </article>`;
}

async function openHypothesisHistory(hypothesis) {
  $("#hypothesisHistoryTitle").textContent = hypothesis.title;
  $("#hypothesisHistoryDescription").textContent = "Loading version and evidence history...";
  $("#hypothesisHistoryContent").innerHTML = "";
  $("#hypothesisHistoryDialog").showModal();
  try {
    const history = await api(
      `/api/projects/${encodeURIComponent(activeProjectId)}/hypotheses/${encodeURIComponent(hypothesis.id)}/history`
    );
    $("#hypothesisHistoryDescription").textContent = `${history.versions.length} immutable versions | ${history.evidenceLinks.length} evidence relationships`;
    const evidenceMarkup = history.evidenceLinks.length
      ? history.evidenceLinks.map((link) => `
          <article class="history-evidence-link relation-${escapeHtml(link.relationship)}">
            <div><strong>${escapeHtml(link.evidenceTitle)}</strong><span>${escapeHtml(link.relationship)}</span></div>
            <p>${escapeHtml(link.rationale)}</p>
            <small>${escapeHtml(formatTime(link.createdAt))}</small>
          </article>
        `).join("")
      : '<div class="history-empty">No evidence relationships recorded.</div>';
    $("#hypothesisHistoryContent").innerHTML = `
      <section><h3>Version History</h3><div class="history-version-list">${history.versions.map(historyVersionMarkup).join("")}</div></section>
      <section><h3>Evidence Relationships</h3><div class="history-evidence-list">${evidenceMarkup}</div></section>
    `;
  } catch (error) {
    $("#hypothesisHistoryDescription").textContent = error.message;
  }
}

function handleHypothesisAction(event) {
  const button = event.target.closest("[data-hypothesis-action]");
  if (!button) return;
  const hypothesis = state.hypotheses.find((item) => item.id === button.dataset.hypothesisId);
  if (!hypothesis) return;
  if (button.dataset.hypothesisAction === "revise") openHypothesisDialog(hypothesis);
  if (button.dataset.hypothesisAction === "evidence") openHypothesisEvidenceDialog(hypothesis);
  if (button.dataset.hypothesisAction === "history") openHypothesisHistory(hypothesis);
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
  $("#generateButton").addEventListener("click", generateCandidates);
  $("#generateButtonSecondary").addEventListener("click", generateCandidates);
  $("#resetButton").addEventListener("click", resetSandbox);
  $("#cycleFilter").addEventListener("change", renderTimeline);
  $("#resultForm").addEventListener("submit", submitResult);
  $("#projectForm").addEventListener("submit", submitProject);
  $("#evidenceForm").addEventListener("submit", submitEvidence);
  $("#hypothesisForm").addEventListener("submit", submitHypothesis);
  $("#hypothesisEvidenceForm").addEventListener("submit", submitHypothesisEvidence);
  $("#reactionForm").addEventListener("submit", submitReaction);
  $("#deleteProjectForm").addEventListener("submit", submitProjectDeletion);
  $("#projectSelector").addEventListener("change", switchProject);
  $("#newProjectButton").addEventListener("click", openProjectDialog);
  $("#newProjectManagerButton").addEventListener("click", openProjectDialog);
  $("#addEvidenceButton").addEventListener("click", openEvidenceDialog);
  $("#addHypothesisButton").addEventListener("click", () => openHypothesisDialog());
  $("#addReactionButton").addEventListener("click", openReactionDialog);
  $("#exportReactionsButton").addEventListener("click", exportReactions);
  $("#addReactionComponentButton").addEventListener("click", () => appendReactionComponent("reagent"));
  $("#reactionComponentRows").addEventListener("click", handleReactionComponentAction);
  $("#reactionComponentRows").addEventListener("change", handleReactionComponentAction);
  $("#hypothesisGrid").addEventListener("click", handleHypothesisAction);
  $("#projectTableBody").addEventListener("click", handleProjectAction);
  $("#deleteProjectConfirmation").addEventListener("input", updateDeleteConfirmation);
  $("#projectSearch").addEventListener("input", (event) => {
    projectSearch = event.currentTarget.value;
    renderProjects();
  });
  $("#projectFilters").addEventListener("click", (event) => {
    const button = event.target.closest("[data-project-filter]");
    if (!button) return;
    projectFilter = button.dataset.projectFilter;
    $$('[data-project-filter]').forEach((item) => item.classList.toggle("active", item === button));
    renderProjects();
  });
  $("#evidenceConfidence").addEventListener("input", (event) => {
    $("#evidenceConfidenceValue").textContent = `${event.currentTarget.value}%`;
  });
  $("#hypothesisConfidence").addEventListener("input", (event) => {
    $("#hypothesisConfidenceValue").textContent = `${event.currentTarget.value}%`;
  });
  $$('[data-close-dialog]').forEach((button) => button.addEventListener("click", () => {
    $(`#${button.dataset.closeDialog}`).close();
  }));
  $("#evidenceFilters").addEventListener("click", (event) => {
    const button = event.target.closest("[data-filter]");
    if (!button) return;
    evidenceFilter = button.dataset.filter;
    $$(".filter").forEach((item) => item.classList.toggle("active", item === button));
    renderEvidence();
  });
  setupNavigation();

  try {
    await refreshProjects();
    const publicProject = projects.find((project) => project.mode === "public-sandbox");
    activeProjectId = publicProject?.id || projects[0]?.id;
    if (!activeProjectId) throw new Error("No research projects are available");
    state = await api(projectApi("/api/state"));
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
    renderProjectSelector();
    renderAll();
  } catch (error) {
    showToast(`Unable to load the research state: ${error.message}`);
  }
}

init();
