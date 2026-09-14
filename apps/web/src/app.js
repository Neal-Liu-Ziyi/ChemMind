import {
  getDocument,
  GlobalWorkerOptions,
  Util
} from "/vendor/pdfjs/pdf.mjs";

GlobalWorkerOptions.workerSrc = "/vendor/pdfjs/pdf.worker.mjs";

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];

let state = null;
let systemStatus = null;
let projects = [];
let programs = [];
let activeProjectId = null;
let activeProgramId = null;
let evidenceFilter = "all";
let projectFilter = "all";
let programFilter = "all";
let projectSearch = "";
let programLandscape = {
  claims: [],
  opportunities: [],
  availableEvidence: [],
  metrics: { claimCount: 0, gapCount: 0, opportunityCount: 0, prioritizedCount: 0 }
};
let projectConnections = {
  editable: false,
  relations: [],
  inheritedRecords: [],
  availableProjects: [],
  availableRecords: [],
  availableResults: [],
  knowledgeReturns: [],
  landscapeTargets: [],
  opportunityTargets: [],
  metrics: { activeRelations: 0, inheritedRecords: 0, knowledgeReturns: 0 }
};
let toastTimer = null;
let reactionComponentCounter = 0;
let literatureDocuments = [];
let selectedLiteratureId = null;
let literatureSearchResults = [];
let literatureLifecycleFilter = "active";
let literaturePdfLoadTask = null;
let literaturePdfDocument = null;
let literaturePdfDocumentId = null;
let literaturePdfPageNumber = 1;
let literaturePdfScale = 1;
let literaturePdfFitWidth = true;
let literaturePdfHighlight = "";
let literaturePdfRenderVersion = 0;
let literaturePdfRenderTask = null;
let literaturePdfResizeTimer = null;
let workspaceContextReady = false;
let modelingDatasetSnapshots = [];
let modelingDatasetPreview = null;
let selectedModelingDatasetSnapshot = null;
let baselineModelRuns = [];
let baselineModelReadiness = null;
let selectedBaselineModelRun = null;

const textSizePreferenceKey = "auto-r-text-size";
const workspaceContextPreferenceKey = "auto-r-workspace-context";
const validTextSizes = new Set(["standard", "comfortable", "large"]);

const evidenceLabels = {
  literature: "Literature",
  success: "Success",
  failure: "Failure",
  unknown: "Unknown",
  observation: "Observation"
};

const evidenceReferenceLabels = {
  hypotheses: ["Hypothesis", "Hypotheses"],
  reactions: ["Reaction", "Reactions"],
  landscapeClaims: ["Landscape claim", "Landscape claims"],
  opportunities: ["Opportunity", "Opportunities"],
  inheritedProjects: ["Project inheritance", "Project inheritances"],
  knowledgeReturns: ["Knowledge return", "Knowledge returns"],
  candidates: ["Experiment candidate", "Experiment candidates"],
  modelingDatasets: ["Modeling dataset row", "Modeling dataset rows"]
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

const chemistryEncodingLabels = {
  validated: "RDKit validated",
  invalid: "Encoding issue",
  unvalidated: "Needs encoding",
  not_provided: "No structure supplied"
};

const landscapeClaimTypes = {
  theme: "Theme",
  "known-result": "Known Result",
  "competing-approach": "Competing Approach",
  conflict: "Conflict",
  gap: "Gap",
  constraint: "Constraint"
};

const opportunityStatuses = {
  draft: "Draft",
  "under-review": "Under Review",
  prioritized: "Prioritized",
  "promoted-to-project": "Project Created",
  closed: "Closed"
};

const inheritedRecordLabels = {
  evidence: "Evidence",
  hypothesis: "Hypothesis",
  reaction: "Reaction Dataset"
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

function compactText(value, maxLength = 72) {
  const normalized = String(value ?? "").replace(/\s+/g, " ").trim();
  return normalized.length > maxLength
    ? `${normalized.slice(0, Math.max(0, maxLength - 3)).trimEnd()}...`
    : normalized;
}

function evidenceShortId(evidence) {
  return String(evidence?.id || "").replace(/^EVD-/, "").slice(-8);
}

function evidencePageLabel(evidence) {
  const locator = String(evidence?.sourceLocator || evidence?.evidenceSourceLocator || "");
  const title = String(evidence?.title || evidence?.evidenceTitle || "");
  const match = locator.match(/(?:PDF\s*)?p(?:age)?\.?\s*(\d+)/i)
    || title.match(/\|\s*p(?:age)?\.?\s*(\d+)\s*$/i);
  return match ? `Page ${match[1]}` : "";
}

function evidenceDisplayHeading(evidence, maxLength = 88) {
  const page = evidencePageLabel(evidence);
  const summary = compactText(evidence?.summary || evidence?.evidenceSummary, maxLength);
  if (page && summary) return `${page} | ${summary}`;
  return compactText(evidence?.title || evidence?.evidenceTitle, maxLength)
    || summary
    || "Untitled Evidence";
}

function evidenceChoiceLabel(evidence) {
  const shortId = evidenceShortId(evidence);
  return `${evidenceDisplayHeading(evidence, 82)}${shortId ? ` | EVD ${shortId}` : ""}`;
}

function hypothesisEvidenceListMarkup(hypothesis) {
  const groups = [
    ["supporting", "Supporting", hypothesis.supportingEvidence || []],
    ["opposing", "Opposing", hypothesis.opposingEvidence || []],
    ["context", "Context", hypothesis.contextEvidence || []]
  ];
  const rows = groups.flatMap(([relationship, label, evidenceIds]) => evidenceIds.map((evidenceId) => {
    const evidence = state.evidence.find((item) => item.id === evidenceId);
    return `
      <div class="hypothesis-evidence-row relationship-${relationship}">
        <span>${label}</span>
        <div>
          <strong>${escapeHtml(evidence ? evidenceChoiceLabel(evidence) : evidenceId)}</strong>
          <small>${escapeHtml(evidence?.sourceTitle || evidence?.source || `Evidence ID ${evidenceId}`)}</small>
        </div>
      </div>`;
  }));
  return rows.length
    ? `<div class="hypothesis-linked-evidence">${rows.join("")}</div>`
    : '<div class="hypothesis-linked-evidence is-empty">No Evidence linked yet.</div>';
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
  const supportsPopover = typeof toast.showPopover === "function";
  if (supportsPopover) {
    if (!toast.matches(":popover-open")) toast.showPopover();
  } else {
    const openDialogs = [...document.querySelectorAll("dialog[open]")];
    const host = openDialogs.at(-1) || document.body;
    if (toast.parentElement !== host) host.append(toast);
  }
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.classList.remove("show");
    if (supportsPopover) {
      setTimeout(() => {
        if (!toast.classList.contains("show") && toast.matches(":popover-open")) {
          toast.hidePopover();
        }
      }, 180);
    }
  }, 2600);
}

function currentTextSize() {
  return validTextSizes.has(document.documentElement.dataset.textSize)
    ? document.documentElement.dataset.textSize
    : "comfortable";
}

function applyTextSize(textSize, persist = true) {
  const resolved = validTextSizes.has(textSize) ? textSize : "comfortable";
  document.documentElement.dataset.textSize = resolved;
  if (persist) {
    try {
      localStorage.setItem(textSizePreferenceKey, resolved);
    } catch {
      showToast("Text size changed for this session, but the browser could not save the preference.");
    }
  }
  renderSettings();
  if ($("#literaturePdfDialog")?.open && literaturePdfDocument && literaturePdfFitWidth) {
    renderLiteraturePdfPage().catch((error) => showToast(error.message));
  }
}

function readWorkspaceContext() {
  try {
    const value = JSON.parse(localStorage.getItem(workspaceContextPreferenceKey) || "null");
    return value && typeof value === "object" ? value : {};
  } catch {
    return {};
  }
}

function persistWorkspaceContext(viewId = (location.hash || "#overview").slice(1)) {
  if (!workspaceContextReady) return;
  try {
    localStorage.setItem(workspaceContextPreferenceKey, JSON.stringify({
      programId: activeProgramId,
      projectId: activeProjectId,
      viewId
    }));
  } catch {
    // The URL hash still preserves the current page when browser storage is unavailable.
  }
}

function renderSettings() {
  const textSize = currentTextSize();
  $$('#textSizeControl [data-text-size]').forEach((button) => {
    const selected = button.dataset.textSize === textSize;
    button.classList.toggle("is-selected", selected);
    button.setAttribute("aria-checked", String(selected));
  });
  const locations = systemStatus?.storage?.locations;
  $("#settingsDatabaseLabel").textContent = locations?.database?.label || "Docker-managed PostgreSQL volume";
  $("#settingsDatabaseLocation").textContent = locations?.database?.name || "Unavailable";
  $("#settingsLiteratureLocation").textContent = locations?.literature?.path || "Unavailable";
  $("#settingsLogLocation").textContent = locations?.logs?.path || "Unavailable";
  const maintenance = systemStatus?.storage?.maintenance;
  const maintenancePanel = $("#storageMaintenanceStatus");
  const maintenanceOk = maintenance?.status === "ok";
  maintenancePanel.classList.toggle("is-failed", maintenance?.status === "failed");
  maintenancePanel.classList.toggle("is-complete", maintenanceOk);
  if (maintenance?.status === "failed") {
    $("#storageMaintenanceTitle").textContent = "Storage check stopped without deleting files";
    $("#storageMaintenanceDetail").textContent = maintenance.errorMessage
      || "The database or storage folder could not be verified.";
  } else if (maintenanceOk) {
    const checkedAt = formatTime(maintenance.checkedAt);
    const reclaimed = formatBytes(maintenance.bytesReclaimed);
    const orphanBytes = formatBytes(maintenance.orphanBytes);
    $("#storageMaintenanceTitle").textContent = `Storage verified ${checkedAt}`;
    $("#storageMaintenanceDetail").textContent = [
      `${maintenance.referencedFileCount} referenced PDFs`,
      maintenance.orphanFileCount
        ? `${maintenance.orphanFileCount} unreferenced files preserved (${orphanBytes})`
        : "No unreferenced managed files",
      `${maintenance.filesDeleted} confirmed source files removed`,
      `${maintenance.emptyDirectoriesRemoved} empty folders removed`,
      `${reclaimed} reclaimed`,
      maintenance.missingReferencedFileCount
        ? `${maintenance.missingReferencedFileCount} referenced files missing`
        : "No referenced files missing",
      maintenance.unmanagedEntryCount
        ? `${maintenance.unmanagedEntryCount} unmanaged entries preserved`
        : "No unmanaged entries"
    ].join(" | ");
  } else {
    $("#storageMaintenanceTitle").textContent = "Storage check has not run";
    $("#storageMaintenanceDetail").textContent = "The service checks database references without automatically deleting original PDFs.";
  }
  $("#checkLiteratureStorageButton").disabled = !locations?.literature?.path;
  $("#copyLiteraturePathButton").disabled = !locations?.literature?.path;
  $("#openLiteratureFolderButton").disabled = !locations?.literature?.path;
}

function formatBytes(value) {
  const bytes = Number(value || 0);
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
}

function openSettingsDialog() {
  renderSettings();
  $("#settingsDialog").showModal();
}

async function copyLiteraturePath() {
  const storagePath = systemStatus?.storage?.locations?.literature?.path;
  if (!storagePath) return;
  try {
    await navigator.clipboard.writeText(storagePath);
  } catch {
    const textarea = document.createElement("textarea");
    textarea.value = storagePath;
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.append(textarea);
    textarea.select();
    document.execCommand("copy");
    textarea.remove();
  }
  showToast("The literature PDF path was copied.");
}

async function openLiteratureFolder(event) {
  const button = event.currentTarget;
  setBusy(button, true, "Opening...");
  try {
    await api("/api/system/storage/open", {
      method: "POST",
      body: JSON.stringify({ target: "literature" })
    });
    showToast("The literature PDF folder was opened in Finder.");
  } catch (error) {
    showToast(error.message);
  } finally {
    setBusy(button, false);
  }
}

async function checkLiteratureStorage(event) {
  const button = event.currentTarget;
  setBusy(button, true, "Checking...");
  try {
    const payload = await api("/api/system/storage/check", { method: "POST" });
    systemStatus.storage.maintenance = payload.maintenance;
    renderSettings();
    showToast(payload.maintenance.status === "ok"
      ? "Literature storage was checked safely."
      : "Storage check stopped without deleting files.");
  } catch (error) {
    showToast(error.message);
  } finally {
    setBusy(button, false);
  }
}

function handleTextSizeChange(event) {
  const button = event.target.closest("[data-text-size]");
  if (!button) return;
  applyTextSize(button.dataset.textSize);
  showToast(`${button.querySelector("strong").textContent} text size applied.`);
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

function resolveInitialWorkspaceContext(savedContext) {
  const activePrograms = programs.filter((program) => program.status === "active");
  const activeProgramIds = new Set(activePrograms.map((program) => program.id));
  const activeProjects = projects.filter(
    (project) => project.status === "active" && activeProgramIds.has(project.programId)
  );
  const savedProject = activeProjects.find((project) => project.id === savedContext.projectId);
  if (savedProject) {
    return { programId: savedProject.programId, projectId: savedProject.id };
  }

  const savedProgram = activePrograms.find((program) => program.id === savedContext.programId);
  if (savedProgram) {
    const programProject = activeProjects.find((project) => project.programId === savedProgram.id);
    return { programId: savedProgram.id, projectId: programProject?.id || null };
  }

  const fallbackProject = activeProjects.find((project) => project.mode === "public-sandbox")
    || activeProjects[0];
  return {
    programId: fallbackProject?.programId || activePrograms[0]?.id || null,
    projectId: fallbackProject?.id || null
  };
}

function lines(value) {
  return String(value ?? "").split(/\r?\n/).map((item) => item.trim()).filter(Boolean);
}

function localDateTimeValue(date = new Date()) {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

function newSubmissionKey() {
  const id = globalThis.crypto?.randomUUID?.()
    || `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  return `experiment-result-${id}`;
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
  const activeProjects = projects.filter(
    (project) => project.status === "active" && project.programId === activeProgramId
  );
  if (!activeProjects.length) {
    select.innerHTML = '<option value="">No active projects</option>';
    select.disabled = true;
    return;
  }
  select.innerHTML = activeProjects.map((project) => `
    <option value="${escapeHtml(project.id)}">${escapeHtml(project.name)}</option>
  `).join("");
  select.value = activeProjectId;
  select.disabled = false;
}

function renderPrograms() {
  const activePrograms = programs.filter((program) => program.status === "active");
  if (!activePrograms.length) {
    $("#globalProgramSelector").innerHTML = '<option value="">No active programs</option>';
    $("#globalProgramSelector").disabled = true;
    $("#programSelector").innerHTML = '<option value="">No active programs</option>';
    $("#programSelector").disabled = true;
    $("#newProjectButton").disabled = true;
    $("#newProjectManagerButton").disabled = true;
    renderProgramTable();
    renderProjectSelector();
    renderContextHeader();
    return;
  }
  if (!activePrograms.some((program) => program.id === activeProgramId)) {
    activeProgramId = activePrograms[0].id;
  }
  const activeProgram = activePrograms.find((program) => program.id === activeProgramId) || activePrograms[0];
  const selectorMarkup = activePrograms.map((program) => `
    <option value="${escapeHtml(program.id)}">${escapeHtml(program.name)}</option>
  `).join("");
  $("#globalProgramSelector").innerHTML = selectorMarkup;
  $("#globalProgramSelector").value = activeProgram.id;
  $("#globalProgramSelector").disabled = false;
  $("#programSelector").innerHTML = selectorMarkup;
  $("#programSelector").value = activeProgram.id;
  $("#programSelector").disabled = false;
  $("#activeProgramTitle").textContent = activeProgram.name;
  $("#activeProgramDescription").textContent = activeProgram.description || "Chemistry research program with related projects and shared provenance.";
  $("#programStats").innerHTML = `
    <span><strong>${activeProgram.activeProjectCount}</strong> active projects</span>
    <span><strong>${activeProgram.projectCount}</strong> total projects</span>
    <span><strong>${activeProgram.literatureCount}</strong> literature files</span>
    <span><strong>${activeProgram.evidenceCount}</strong> evidence records</span>
  `;
  $("#newProjectProgram").innerHTML = activePrograms.map((program) => `
    <option value="${escapeHtml(program.id)}">${escapeHtml(program.name)}</option>
  `).join("");
  $("#newProjectProgram").value = activeProgram.id;
  $("#newProjectButton").disabled = false;
  $("#newProjectManagerButton").disabled = false;
  renderProgramTable();
  renderProjectSelector();
  renderContextHeader();
}

function renderProgramTable() {
  const activeCount = programs.filter((program) => program.status === "active").length;
  $("#activeProgramCount").textContent = activeCount;
  $("#archivedProgramCount").textContent = programs.length - activeCount;
  $("#totalProgramCount").textContent = programs.length;

  const visiblePrograms = programs.filter(
    (program) => programFilter === "all" || program.status === programFilter
  );
  $("#programTableBody").innerHTML = visiblePrograms.map((program) => {
    const archived = program.status === "archived";
    const current = !archived && program.id === activeProgramId;
    const contextAction = archived
      ? ""
      : current
        ? '<span class="project-current">Current</span>'
        : `<button class="table-action" data-program-action="open" data-program-id="${escapeHtml(program.id)}" type="button">Set Active</button>`;
    let lifecycleAction;
    if (program.protected) {
      lifecycleAction = '<span class="protected-label">Protected</span>';
    } else if (archived) {
      const hasRetainedRecords = program.projectCount
        || program.literatureCount
        || program.landscapeCount
        || program.opportunityCount;
      const deletionTitle = hasRetainedRecords
        ? "Delete is blocked while Projects, literature, Landscape claims, or Opportunities remain"
        : "Permanently delete this empty Program";
      lifecycleAction = `
        <button class="table-action" data-program-action="restore" data-program-id="${escapeHtml(program.id)}" type="button">Restore</button>
        <button class="table-action table-action-danger" data-program-action="delete" data-program-id="${escapeHtml(program.id)}" type="button" title="${deletionTitle}" ${hasRetainedRecords ? "disabled" : ""}>Delete</button>`;
    } else {
      const archiveTitle = program.activeProjectCount
        ? "Archive every active project before archiving this Program"
        : "Archive this Program without changing its projects";
      lifecycleAction = `<button class="table-action" data-program-action="archive" data-program-id="${escapeHtml(program.id)}" type="button" title="${archiveTitle}" ${program.activeProjectCount ? "disabled" : ""}>Archive</button>`;
    }

    return `
      <tr class="${archived ? "is-archived" : ""}">
        <td><strong>${escapeHtml(program.name)}</strong><small>${escapeHtml(program.description || "Chemistry research direction")}</small></td>
        <td><span class="project-status status-${escapeHtml(program.status)}">${archived ? "Archived" : "Active"}</span></td>
        <td>${program.activeProjectCount}</td>
        <td>${program.projectCount}</td>
        <td>${program.literatureCount}</td>
        <td>${program.evidenceCount}</td>
        <td><time datetime="${escapeHtml(program.updatedAt)}">${escapeHtml(formatTime(program.updatedAt))}</time></td>
        <td><div class="project-row-actions">${contextAction}${lifecycleAction}</div></td>
      </tr>`;
  }).join("");
  $("#programTableEmpty").hidden = visiblePrograms.length > 0;
  $(".program-table").hidden = visiblePrograms.length === 0;
}

function renderContextHeader() {
  const activeProgram = programs.find(
    (program) => program.id === activeProgramId && program.status === "active"
  );
  const activeProject = projects.find(
    (project) => project.id === activeProjectId
      && project.programId === activeProgramId
      && project.status === "active"
  );
  $("#activeProgramBreadcrumb").textContent = (activeProgram?.name || "NO ACTIVE PROGRAM").toUpperCase();
  const programLevelView = (location.hash || "#overview") === "#landscape";
  if (programLevelView && activeProgram) {
    $("#projectName").textContent = `${activeProgram.name} Landscape`;
    $("#privacyBadge").textContent = "Program scope | Local PostgreSQL";
  } else if (activeProject) {
    $("#projectName").textContent = activeProject.name;
    $("#privacyBadge").textContent = activeProject.privacy;
  } else {
    $("#projectName").textContent = activeProgram
      ? `${activeProgram.name} / No active project`
      : "No active research context";
    $("#privacyBadge").textContent = "No active project";
    $("#resetButton").hidden = true;
  }
  $$('[data-requires-project="true"]').forEach((link) => {
    const disabled = !activeProject;
    link.classList.toggle("context-disabled", disabled);
    link.setAttribute("aria-disabled", String(disabled));
  });
}

function landscapeEvidenceMarkup(link) {
  return `
    <div class="landscape-evidence-link relation-${escapeHtml(link.relationship)}">
      <span>${escapeHtml(link.relationship)}</span>
      <div>
        <strong>${escapeHtml(evidenceChoiceLabel({
          id: link.evidenceId,
          title: link.evidenceTitle,
          summary: link.evidenceSummary,
          sourceLocator: link.evidenceSourceLocator
        }))}</strong>
        <small>${escapeHtml(link.evidenceProjectName)} | ${escapeHtml(link.rationale)}</small>
      </div>
    </div>`;
}

function opportunityActionMarkup(opportunity, editable) {
  if (!editable || ["closed", "promoted-to-project"].includes(opportunity.status)) {
    return opportunity.status === "promoted-to-project" && opportunity.promotedProjectId
      ? `<button class="table-action" type="button" data-opportunity-action="open-project" data-opportunity-id="${escapeHtml(opportunity.id)}">Open Project</button>`
      : "";
  }
  const primary = opportunity.status === "draft"
    ? `<button class="table-action" type="button" data-opportunity-action="review" data-opportunity-id="${escapeHtml(opportunity.id)}">Submit for Review</button>`
    : opportunity.status === "under-review"
      ? `<button class="table-action" type="button" data-opportunity-action="prioritize" data-opportunity-id="${escapeHtml(opportunity.id)}">Prioritize</button>`
      : opportunity.status === "prioritized"
        ? `<button class="primary-button compact-action" type="button" data-opportunity-action="promote" data-opportunity-id="${escapeHtml(opportunity.id)}">Create Project</button>`
        : "";
  const edit = ["draft", "under-review"].includes(opportunity.status)
    ? `<button class="table-action" type="button" data-opportunity-action="edit" data-opportunity-id="${escapeHtml(opportunity.id)}">Edit</button>`
    : "";
  const remove = opportunity.canDelete
    ? `<button class="table-action table-action-danger" type="button" data-opportunity-action="delete" data-opportunity-id="${escapeHtml(opportunity.id)}">Delete</button>`
    : `<button class="table-action" type="button" data-opportunity-action="close" data-opportunity-id="${escapeHtml(opportunity.id)}">Close</button>`;
  return `${primary}${edit}${remove}`;
}

function renderLandscape() {
  const activeProgram = programs.find((program) => program.id === activeProgramId);
  const editable = activeProgram?.status === "active";
  const metrics = programLandscape.metrics || {};
  $("#landscapeClaimCount").textContent = metrics.claimCount || 0;
  $("#landscapeGapCount").textContent = metrics.gapCount || 0;
  $("#opportunityCount").textContent = metrics.opportunityCount || 0;
  $("#opportunityPrioritizedCount").textContent = metrics.prioritizedCount || 0;
  $("#landscapeEvidenceCount").textContent = `${programLandscape.availableEvidence.length} available Evidence`;
  $("#addLandscapeClaimButton").disabled = !editable || !programLandscape.availableEvidence.length;
  $("#addLandscapeClaimButton").title = !editable
    ? "Restore the Program before adding Landscape claims"
    : programLandscape.availableEvidence.length
      ? "Add an Evidence-grounded Program claim"
      : "Record private Project Evidence in this Program first";

  if (!programLandscape.claims.length) {
    $("#landscapeClaimList").innerHTML = `
      <div class="landscape-empty">
        <strong>No Landscape claims yet</strong>
        <span>${programLandscape.availableEvidence.length
          ? "Add a theme, known result, conflict, gap, or constraint grounded in Program Evidence."
          : "Create Evidence in a private Project before building the Program Landscape."}</span>
      </div>`;
  } else {
    $("#landscapeClaimList").innerHTML = programLandscape.claims.map((claim) => `
      <article class="landscape-claim claim-${escapeHtml(claim.claimType)} status-${escapeHtml(claim.status)}">
        <div class="landscape-record-heading">
          <span class="landscape-type">${escapeHtml(landscapeClaimTypes[claim.claimType] || claim.claimType)}${claim.status === "retired" ? " | Retired" : ""}</span>
          <time datetime="${escapeHtml(claim.createdAt)}">${escapeHtml(formatTime(claim.createdAt))}</time>
        </div>
        <h4>${escapeHtml(claim.title)}</h4>
        <p>${escapeHtml(claim.statement)}</p>
        <div class="landscape-evidence-list">${claim.evidenceLinks.map(landscapeEvidenceMarkup).join("")}</div>
        ${editable && claim.status === "active" ? `
          <div class="landscape-record-actions">
            <span>Version ${claim.currentVersion} | ${claim.opportunityCount} ${claim.opportunityCount === 1 ? "Opportunity" : "Opportunities"}</span>
            <div class="landscape-action-buttons">
              ${claim.claimType === "gap" ? `<button class="table-action" type="button" data-landscape-action="opportunity" data-claim-id="${escapeHtml(claim.id)}">Create Opportunity</button>` : ""}
              <button class="table-action" type="button" data-landscape-action="edit" data-claim-id="${escapeHtml(claim.id)}">Edit</button>
              ${claim.canDelete
                ? `<button class="table-action table-action-danger" type="button" data-landscape-action="delete" data-claim-id="${escapeHtml(claim.id)}">Delete</button>`
                : `<button class="table-action" type="button" data-landscape-action="retire" data-claim-id="${escapeHtml(claim.id)}">Retire</button>`}
            </div>
          </div>` : ""}
      </article>`).join("");
  }

  if (!programLandscape.opportunities.length) {
    $("#opportunityList").innerHTML = `
      <div class="landscape-empty">
        <strong>No Opportunities in review</strong>
        <span>Create one from an Evidence-grounded gap in the Landscape.</span>
      </div>`;
  } else {
    $("#opportunityList").innerHTML = programLandscape.opportunities.map((opportunity) => `
      <article class="opportunity-record status-${escapeHtml(opportunity.status)}">
        <div class="landscape-record-heading">
          <span class="opportunity-status">${escapeHtml(opportunityStatuses[opportunity.status] || opportunity.status)}</span>
          <time datetime="${escapeHtml(opportunity.updatedAt)}">${escapeHtml(formatTime(opportunity.updatedAt))}</time>
        </div>
        <h4>${escapeHtml(opportunity.title)}</h4>
        <p class="opportunity-question">${escapeHtml(opportunity.researchQuestion)}</p>
        <small>Source gap: ${escapeHtml(opportunity.sourceClaimTitle)}</small>
        <div class="opportunity-provenance">Version ${opportunity.currentVersion} | ${opportunity.evidenceLinks.length} Evidence ${opportunity.evidenceLinks.length === 1 ? "reference" : "references"} | ${opportunity.statusHistory.length} status events</div>
        <div class="opportunity-actions">${opportunityActionMarkup(opportunity, editable)}</div>
      </article>`).join("");
  }
}

function renderProjects() {
  const programProjects = projects.filter((project) => project.programId === activeProgramId);
  const activeCount = programProjects.filter((project) => project.status === "active").length;
  const archivedCount = programProjects.length - activeCount;
  $("#activeProjectCount").textContent = activeCount;
  $("#archivedProjectCount").textContent = archivedCount;
  $("#totalProjectCount").textContent = programProjects.length;

  const query = projectSearch.trim().toLowerCase();
  const visibleProjects = programProjects.filter((project) => {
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
        <td><span class="project-type">${escapeHtml(project.programName || "Chemistry Research")}</span></td>
        <td><span class="project-type">${isPublic ? "Public Sandbox" : "Private Local"}</span></td>
        <td><span class="project-status status-${escapeHtml(project.status)}">${isArchived ? "Archived" : "Active"}</span></td>
        <td>${project.evidenceCount}</td>
        <td>${project.literatureCount}</td>
        <td>${project.reactionCount}</td>
        <td>${project.cycle}</td>
        <td><time datetime="${escapeHtml(project.updatedAt)}">${escapeHtml(formatTime(project.updatedAt))}</time></td>
        <td><div class="project-row-actions">${openAction}${lifecycleActions}</div></td>
      </tr>`;
  }).join("");

  const activeProgram = programs.find((program) => program.id === activeProgramId);
  $("#projectTableEmpty").textContent = programProjects.length
    ? "No projects match the current status or search filters."
    : `No projects belong to ${activeProgram?.name || "this program"} yet.`;
  $("#projectTableEmpty").hidden = visibleProjects.length > 0;
  $(".project-table").hidden = visibleProjects.length === 0;
}

function projectRelationLabel(relation) {
  if (relation.relationshipType === "parent") return "Parent Project";
  if (relation.relationshipType === "child") return "Child Project";
  if (relation.relationshipType === "parallel") return "Parallel Project";
  return relation.direction === "follows" ? "Follows" : "Continued By";
}

function inheritedRecordMarkup(record) {
  const version = record.sourceVersion ? ` | Version ${record.sourceVersion}` : "";
  return `
    <div class="inherited-record inherited-${escapeHtml(record.recordType)}">
      <span>${escapeHtml(inheritedRecordLabels[record.recordType] || record.recordType)}</span>
      <div>
        <strong>${escapeHtml(record.title)}</strong>
        <small>${escapeHtml(record.sourceProjectName)}${escapeHtml(version)} | ${escapeHtml(record.status || "recorded")}</small>
      </div>
    </div>`;
}

function renderConnections() {
  if (!state || !projectConnections) return;
  const metrics = projectConnections.metrics || {};
  $("#activeRelationCount").textContent = metrics.activeRelations || 0;
  $("#inheritedRecordCount").textContent = metrics.inheritedRecords || 0;
  $("#knowledgeReturnCount").textContent = metrics.knowledgeReturns || 0;
  $("#connectionProjectName").textContent = state.project.name;
  $("#connectProjectButton").disabled = !projectConnections.editable
    || !projectConnections.availableProjects.some((project) => !project.alreadyConnected);
  $("#returnKnowledgeButton").disabled = !projectConnections.editable
    || !projectConnections.availableResults.length;

  if (!projectConnections.relations.length) {
    $("#projectRelationList").innerHTML = `
      <div class="connection-empty">
        <strong>No Project relationships</strong>
        <span>This Project currently stands alone in its Program.</span>
      </div>`;
  } else {
    $("#projectRelationList").innerHTML = projectConnections.relations.map((relation) => {
      const inherited = projectConnections.inheritedRecords.filter(
        (record) => record.relationId === relation.id
      );
      return `
        <article class="project-relation-record status-${escapeHtml(relation.status)}">
          <div class="connection-record-heading">
            <span class="relationship-type">${escapeHtml(projectRelationLabel(relation))}</span>
            <span class="relationship-status">${relation.status === "active" ? "Active" : "Ended"}</span>
          </div>
          <h4>${escapeHtml(relation.relatedProjectName)}</h4>
          <small>${escapeHtml(formatTime(relation.createdAt))} | ${inherited.length} inherited ${inherited.length === 1 ? "record" : "records"}</small>
          ${inherited.length ? `<div class="inherited-record-list">${inherited.map(inheritedRecordMarkup).join("")}</div>` : ""}
          ${relation.status === "ended" ? `<p class="relationship-end-reason">${escapeHtml(relation.endReason)}</p>` : ""}
          ${projectConnections.editable && relation.status === "active" ? `
            <div class="connection-record-actions">
              <button class="table-action" type="button" data-connection-action="end" data-relation-id="${escapeHtml(relation.id)}">End Relationship</button>
            </div>` : ""}
        </article>`;
    }).join("");
  }

  if (!projectConnections.knowledgeReturns.length) {
    $("#knowledgeReturnList").innerHTML = `
      <div class="connection-empty">
        <strong>No approved returns</strong>
        <span>Observed results remain inside this Project until a researcher returns them.</span>
      </div>`;
  } else {
    $("#knowledgeReturnList").innerHTML = projectConnections.knowledgeReturns.map((returned) => `
      <article class="knowledge-return-record">
        <div class="connection-record-heading">
          <span class="relationship-type">${escapeHtml(returned.targetType.replaceAll("-", " "))}</span>
          <time datetime="${escapeHtml(returned.createdAt)}">${escapeHtml(formatTime(returned.createdAt))}</time>
        </div>
        <h4>${escapeHtml(returned.title)}</h4>
        <p>${escapeHtml(returned.summary)}</p>
        <dl>
          <div><dt>Evidence</dt><dd>${escapeHtml(returned.evidenceTitle)}</dd></div>
          <div><dt>Destination</dt><dd>${escapeHtml(returned.targetTitle)}</dd></div>
          <div><dt>Action</dt><dd>${escapeHtml(returned.action.replaceAll("-", " "))}</dd></div>
        </dl>
      </article>`).join("");
  }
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
  $("#chemistryCapability").textContent = systemStatus?.chemistry?.label || "Unavailable";
  $("#agentCapability").textContent = systemStatus?.agent?.label || "Not configured";
  $("#agentStatusMessage").textContent = systemStatus?.agent?.message
    || "The current candidate generator is a deterministic research engine, not an LLM agent.";

  agentBadge.className = `agent-connection-badge ${agentConnected ? "is-online" : "is-offline"}`;
  agentBadge.textContent = agentConnected ? "Connected" : "Not Configured";
  renderSettings();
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

  const editable = state.project.mode !== "public-sandbox" && state.project.status === "active";
  $("#evidenceList").innerHTML = sorted.map((item) => {
    const usage = item.referenceUsage || { total: item.linkedHypotheses?.length || 0 };
    const referenceSummary = Object.entries(evidenceReferenceLabels)
      .filter(([key]) => Number(usage[key] || 0) > 0)
      .map(([key, labels]) => {
        const count = Number(usage[key]);
        return `${count} ${labels[count === 1 ? 0 : 1]}`;
      })
      .join(" | ");
    const referenced = Number(usage.total || 0) > 0;
    return `
      <article class="evidence-card">
        <span class="evidence-type type-${escapeHtml(item.type)}">${escapeHtml(evidenceLabels[item.type] || item.type)}</span>
        <div class="evidence-body">
          <h3>${escapeHtml(evidenceDisplayHeading(item))}</h3>
          <div class="evidence-identity">
            <span>${escapeHtml(item.sourceTitle || item.source || item.title)}</span>
            <code>EVD ${escapeHtml(evidenceShortId(item))}</code>
          </div>
          <p>${escapeHtml(item.summary)}</p>
          <div class="evidence-meta">
            ${evidencePageLabel(item) ? `<span>${escapeHtml(evidencePageLabel(item))}</span>` : ""}
            <span>${escapeHtml(item.evidenceBasis || "reported")}</span>
            <span>Observed ${escapeHtml(formatTime(item.observedAt))}</span>
            <span>Recorded ${escapeHtml(formatTime(item.recordedAt || item.availableToSystemAt))}</span>
            <span>Available to system ${escapeHtml(formatTime(item.availableToSystemAt))}</span>
            <span>Cycle ${escapeHtml(item.cycle)}</span>
          </div>
          <div class="evidence-lifecycle ${referenced ? "is-protected" : "is-unused"}">
            <strong>${referenced ? `Protected by ${usage.total} research reference${usage.total === 1 ? "" : "s"}` : "Unused Evidence"}</strong>
            <span>${referenced ? escapeHtml(referenceSummary) : "No downstream research record currently depends on this Evidence."}</span>
          </div>
        </div>
        <div class="evidence-card-aside">
          <span class="confidence-stamp" title="Recorded assessment">${item.confidence == null ? "Not assessed" : `${Math.round(item.confidence * 100)}%`}</span>
          ${editable && !referenced ? `
            <button class="evidence-delete-action" type="button" data-evidence-action="delete" data-evidence-id="${escapeHtml(item.id)}" title="Delete this unused Evidence">Delete</button>
          ` : ""}
        </div>
      </article>`;
  }).join("");
}

function literatureStatusLabel(status) {
  return {
    processing: "Processing",
    ready: "Searchable",
    "ocr-required": "OCR Required",
    failed: "Failed"
  }[status] || status;
}

function selectedLiterature() {
  return literatureDocuments.find((document) => document.id === selectedLiteratureId) || null;
}

function renderLiterature() {
  const editable = state.project.mode !== "public-sandbox" && state.project.status === "active";
  const activeDocuments = literatureDocuments.filter((item) => item.lifecycleStatus === "active");
  const archivedDocuments = literatureDocuments.filter((item) => item.lifecycleStatus === "archived");
  const visibleDocuments = literatureLifecycleFilter === "archived"
    ? archivedDocuments
    : activeDocuments;
  if (!visibleDocuments.some((item) => item.id === selectedLiteratureId)) {
    selectedLiteratureId = visibleDocuments[0]?.id || null;
    literatureSearchResults = [];
    closeLiteraturePdf();
  }

  $("#uploadLiteratureButton").hidden = state.project.mode === "public-sandbox";
  $("#uploadLiteratureButton").disabled = !editable;
  $("#literatureTotal").textContent = literatureDocuments.length;
  $("#literatureLinked").textContent = literatureDocuments.filter((item) => item.linkedToProject).length;
  $("#literatureReady").textContent = literatureDocuments.filter((item) => item.status === "ready").length;
  $("#literatureOcr").textContent = literatureDocuments.filter((item) => item.status === "ocr-required").length;
  $("#literatureFailed").textContent = literatureDocuments.filter((item) => item.status === "failed").length;
  $("#literatureActiveCount").textContent = activeDocuments.length;
  $("#literatureArchivedCount").textContent = archivedDocuments.length;
  $("#literatureDocumentCount").textContent = `${visibleDocuments.length} ${literatureLifecycleFilter} ${visibleDocuments.length === 1 ? "file" : "files"}`;
  $$('[data-literature-filter]').forEach((button) => {
    button.classList.toggle("active", button.dataset.literatureFilter === literatureLifecycleFilter);
  });

  if (!visibleDocuments.length) {
    $("#literatureDocumentList").innerHTML = `
      <div class="literature-library-empty">
        <strong>No ${literatureLifecycleFilter} literature PDFs</strong>
        <span>${literatureLifecycleFilter === "archived"
          ? "Archived source documents will appear here."
          : editable
            ? "Upload a text-based PDF to begin."
            : "This project has no active local literature documents."}</span>
      </div>`;
  } else {
    $("#literatureDocumentList").innerHTML = visibleDocuments.map((document) => `
      <button class="literature-document-row ${document.id === selectedLiteratureId ? "is-selected" : ""} ${document.lifecycleStatus === "archived" ? "is-archived" : ""}" data-literature-id="${escapeHtml(document.id)}" type="button">
        <span class="literature-document-badges">
          <span class="document-status status-${escapeHtml(document.status)}">${escapeHtml(literatureStatusLabel(document.status))}</span>
          <span class="document-status ${document.linkedToProject ? "project-linked" : "program-available"}">${document.linkedToProject ? `In ${escapeHtml(state.project.name)}` : "Available in Program"}</span>
          ${document.lifecycleStatus === "archived" ? '<span class="document-status lifecycle-archived">Archived</span>' : ""}
          ${document.fileAvailable === false ? '<span class="document-status status-missing">Source missing</span>' : ""}
        </span>
        <strong>${escapeHtml(document.title)}</strong>
        <small>${escapeHtml(document.originalFilename)}</small>
        <em>${document.pageCount || "--"} ${document.pageCount === 1 ? "page" : "pages"} | ${document.linkedProjectCount} Project ${document.linkedProjectCount === 1 ? "link" : "links"} | ${document.evidenceReferenceCount} Evidence ${document.evidenceReferenceCount === 1 ? "ref" : "refs"}</em>
      </button>
    `).join("");
  }

  const document = selectedLiterature();
  $("#literatureReviewEmpty").hidden = Boolean(document);
  $("#literatureReview").hidden = !document;
  if (!document) return;
  $("#literatureReviewId").textContent = document.id;
  $("#literatureReviewTitle").textContent = document.title;
  $("#literatureReviewMeta").textContent = [
    document.doi ? `DOI ${document.doi}` : "No DOI recorded",
    `${document.pageCount || "--"} ${document.pageCount === 1 ? "page" : "pages"}`,
    `${document.extractedPageCount} text ${document.extractedPageCount === 1 ? "page" : "pages"}`,
    literatureStatusLabel(document.status),
    document.lifecycleStatus === "archived" ? "Archived Program source" : "Active Program source",
    `Used by ${document.linkedProjectCount} ${document.linkedProjectCount === 1 ? "Project" : "Projects"}`
  ].join(" | ");
  const archived = document.lifecycleStatus === "archived";
  const protectedByEvidence = document.evidenceReferenceCount > 0;
  const protectedByProjects = document.linkedProjectCount > 0;
  const linkedToProject = document.linkedToProject;
  const sourceFileMissing = document.fileAvailable === false;
  const canReprocess = editable && !archived && ["processing", "failed"].includes(document.status);
  $("#openLiteraturePdfButton").disabled = sourceFileMissing;
  $("#reprocessLiteratureButton").hidden = !canReprocess;
  $("#reprocessLiteratureButton").disabled = false;
  $("#reprocessLiteratureButton").title = document.status === "processing"
    ? "Retry a PDF that has remained in processing for more than one minute"
    : "Run page extraction again without deleting the original PDF";
  $("#linkLiteratureButton").hidden = linkedToProject || archived || !editable;
  $("#unlinkLiteratureButton").hidden = !linkedToProject || !editable;
  $("#unlinkLiteratureButton").disabled = document.projectEvidenceReferenceCount > 0;
  $("#unlinkLiteratureButton").title = document.projectEvidenceReferenceCount > 0
    ? `${document.projectEvidenceReferenceCount} Evidence record${document.projectEvidenceReferenceCount === 1 ? "" : "s"} in this Project depend on the PDF.`
    : `Remove this source from ${state.project.name} without deleting it from the Program`;
  $("#archiveLiteratureButton").hidden = archived || !editable;
  $("#restoreLiteratureButton").hidden = !archived || !editable;
  $("#deleteLiteratureButton").hidden = !editable;
  $("#deleteLiteratureButton").disabled = false;
  $("#deleteLiteratureButton").title = protectedByEvidence || protectedByProjects
    ? `Cannot permanently delete while ${document.linkedProjectCount} Project link${document.linkedProjectCount === 1 ? "" : "s"} or ${document.evidenceReferenceCount} Evidence record${document.evidenceReferenceCount === 1 ? "" : "s"} remain.`
    : "Permanently delete this unreferenced PDF";
  $("#literatureReferenceNotice").classList.toggle("is-protected", (protectedByEvidence || protectedByProjects) && !sourceFileMissing);
  $("#literatureReferenceNotice").classList.toggle("is-missing", sourceFileMissing);
  $("#literatureReferenceNotice").classList.toggle("is-available", !linkedToProject && !sourceFileMissing);
  $("#literatureReferenceNotice").textContent = sourceFileMissing
    ? `${document.fileAvailabilityMessage || "The original PDF file is missing from local storage."} Search remains available from extracted text; Project links and Evidence provenance are retained.`
    : !linkedToProject
      ? `Available from the ${state.project.programName} Program. Add it to ${state.project.name} before creating Project-specific Evidence.`
      : document.projectEvidenceReferenceCount > 0
        ? `${state.project.name} has ${document.projectEvidenceReferenceCount} Evidence record${document.projectEvidenceReferenceCount === 1 ? "" : "s"} from this shared PDF, so its Project link is protected.`
    : protectedByEvidence
    ? `Shared source: ${document.evidenceReferenceCount} Evidence record${document.evidenceReferenceCount === 1 ? "" : "s"} across ${document.linkedProjectCount} linked Project${document.linkedProjectCount === 1 ? "" : "s"} depend on this PDF.`
    : protectedByProjects
      ? `Shared source: used by ${document.linkedProjectCount} Project${document.linkedProjectCount === 1 ? "" : "s"}. Remove every Project link before permanent deletion.`
    : archived
      ? "Archived Program source: the PDF remains searchable and can be restored or permanently deleted because it has no Project or Evidence references."
      : "Unused Program source: permanent deletion is available with exact-title confirmation.";
  $("#literatureSearchInput").disabled = document.status !== "ready";
  $("#literatureSearchForm").querySelector('button[type="submit"]').disabled = document.status !== "ready";

  if (document.status !== "ready") {
    $("#literatureSearchResults").innerHTML = `
      <div class="literature-result-empty">
        <strong>${escapeHtml(literatureStatusLabel(document.status))}</strong>
        <span>${escapeHtml(document.errorMessage || (document.status === "processing"
          ? "Page text is not available for search yet. Retry parsing if this has remained in Processing for more than one minute."
          : "Page text is not available for search."))}</span>
      </div>`;
    return;
  }

  if (!literatureSearchResults.length) {
    $("#literatureSearchResults").innerHTML = `
      <div class="literature-result-empty">
        <strong>Search within this PDF</strong>
        <span>Results will include the extracted page number and source context.</span>
      </div>`;
    return;
  }
  $("#literatureSearchResults").innerHTML = literatureSearchResults.map((result, index) => `
    <article class="literature-search-result">
      <div class="literature-result-page">
        <span>PDF PAGE</span>
        <strong>${result.pageNumber}</strong>
        ${result.printedPageLabel ? `<small>Label ${escapeHtml(result.printedPageLabel)}</small>` : ""}
      </div>
      <p>${escapeHtml(result.context)}</p>
      <div class="literature-result-actions">
        <button type="button" data-literature-result-action="page" data-result-index="${index}" ${sourceFileMissing ? "disabled" : ""}>Open Page</button>
        ${editable && linkedToProject && !archived && !sourceFileMissing ? `<button type="button" data-literature-result-action="evidence" data-result-index="${index}">Create Evidence</button>` : ""}
      </div>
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
    .sort((a, b) => (b.confidence ?? -1) - (a.confidence ?? -1))
    .map((item) => `
      <article class="hypothesis-card">
        <div class="hypothesis-top">
          <span class="hypothesis-id">${escapeHtml(item.id)}</span>
          <span class="status-chip status-${escapeHtml(item.status)}">${escapeHtml(hypothesisStatuses[item.status] || item.status)}</span>
        </div>
        <h3>${escapeHtml(item.title)}</h3>
        <p>${escapeHtml(item.statement)}</p>
        <div class="confidence-row">
          <span>Recorded assessment (not calibrated)</span>
          <strong>${item.confidence == null ? "Not assessed" : `${Math.round(item.confidence * 100)}%`}</strong>
        </div>
        ${item.confidence == null ? '' : `<div class="confidence-track"><i style="width:${Math.round(item.confidence * 100)}%"></i></div>`}
        <div class="evidence-balance">
          <span>Supporting evidence ${item.supportingEvidence.length}</span>
          <span>Counterevidence ${item.opposingEvidence.length}</span>
        </div>
        ${hypothesisEvidenceListMarkup(item)}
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
  const unencodedCount = reactions.filter((reaction) => reaction.encodingStatus === "unvalidated").length;
  const validatedCount = reactions.filter((reaction) => reaction.encodingStatus === "validated").length;
  $("#reactionTotal").textContent = reactions.length;
  $("#reactionSuccess").textContent = reactions.filter((item) => item.outcome === "success").length;
  $("#reactionFailure").textContent = reactions.filter((item) => item.outcome === "failure").length;
  $("#reactionValidated").textContent = validatedCount;
  $("#addReactionButton").hidden = state.project.mode === "public-sandbox";
  $("#addReactionButton").disabled = !editable;
  $("#exportReactionsButton").disabled = reactions.length === 0;
  $("#encodeReactionsButton").hidden = state.project.mode === "public-sandbox";
  $("#encodeReactionsButton").disabled = !editable || unencodedCount === 0;
  $("#encodeReactionsButton").textContent = unencodedCount
    ? `Encode Existing (${unencodedCount})`
    : "All Structures Encoded";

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
    const componentEncodingRows = reaction.components.map((component) => {
      const descriptors = component.descriptors || {};
      const descriptorSummary = component.structureStatus === "validated"
        ? [
            Number.isFinite(descriptors.molecularWeight) ? `MW ${descriptors.molecularWeight.toFixed(2)}` : null,
            Number.isFinite(descriptors.cLogP) ? `cLogP ${descriptors.cLogP.toFixed(2)}` : null,
            Number.isFinite(descriptors.topologicalPolarSurfaceArea) ? `tPSA ${descriptors.topologicalPolarSurfaceArea.toFixed(2)}` : null,
            component.fingerprintBits ? `Morgan r${component.fingerprintRadius}, ${component.fingerprintBits} bits` : null
          ].filter(Boolean)
        : [];
      const structureDetail = component.structureStatus === "validated"
        ? `<code>${escapeHtml(component.canonicalSmiles)}</code>`
        : component.structureStatus === "invalid"
          ? `<strong class="encoding-error">${escapeHtml(component.encodingError)}</strong>`
          : component.smiles
            ? `<code>${escapeHtml(component.smiles)}</code>`
            : `<span class="encoding-muted">Name-only component</span>`;
      return `
        <div class="component-encoding-row">
          <div>
            <b>${escapeHtml(component.name || reactionRoles[component.role] || component.role)}</b>
            <span>${escapeHtml(reactionRoles[component.role] || component.role)} · ${escapeHtml(chemistryEncodingLabels[component.structureStatus] || component.structureStatus)}</span>
          </div>
          <div class="component-encoding-structure">${structureDetail}</div>
          <div class="component-descriptors">${descriptorSummary.map((item) => `<span>${escapeHtml(item)}</span>`).join("")}</div>
        </div>`;
    }).join("");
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
            ${editable ? `<button class="secondary-button reaction-edit-button" type="button" data-edit-reaction-id="${escapeHtml(reaction.id)}">Edit</button>` : ""}
            <span class="reaction-outcome outcome-${escapeHtml(reaction.outcome)}">${escapeHtml(reactionOutcomes[reaction.outcome] || reaction.outcome)}</span>
            <span class="structure-status status-${escapeHtml(reaction.encodingStatus)}">${escapeHtml(chemistryEncodingLabels[reaction.encodingStatus] || reaction.encodingStatus)}</span>
          </div>
        </div>
        <div class="reaction-structure-lines">
          <span>Recorded SMILES</span>
          <code class="reaction-smiles">${escapeHtml(reaction.reactionSmiles)}</code>
          ${reaction.canonicalReactionSmiles ? `
            <span>Canonical reaction</span>
            <code class="reaction-smiles canonical">${escapeHtml(reaction.canonicalReactionSmiles)}</code>
          ` : ""}
          ${reaction.encodingError ? `<strong class="reaction-encoding-error">${escapeHtml(reaction.encodingError)}</strong>` : ""}
        </div>
        <div class="reaction-component-groups">
          <div><small>Inputs</small>${componentsFor(["reactant", "reagent", "catalyst", "ligand", "base", "additive", "solvent"])}</div>
          <div><small>Products</small>${componentsFor(["product"])}</div>
        </div>
        <div class="reaction-record-meta">
          ${conditions.map((item) => `<span>${escapeHtml(item)}</span>`).join("")}
          <span>Source: ${escapeHtml(reaction.sourceEvidenceTitle)}</span>
          ${reaction.encodingToolkit ? `<span>${escapeHtml(reaction.encodingToolkit)} ${escapeHtml(reaction.encodingToolkitVersion)} · ${escapeHtml(reaction.encodingProfile)}</span>` : ""}
          <span>Available ${escapeHtml(formatTime(reaction.availableToSystemAt))}</span>
        </div>
        <details class="chemistry-encoding-details">
          <summary>Structure encoding details</summary>
          <div class="component-encoding-list">${componentEncodingRows}</div>
        </details>
      </article>`;
  }).join("");
}

function modelingTargetLabel(target) {
  return target === "outcome" ? "Outcome class" : "Yield (%)";
}

function resetModelingDatasetState({ resetForm = false } = {}) {
  modelingDatasetSnapshots = [];
  modelingDatasetPreview = null;
  selectedModelingDatasetSnapshot = null;
  baselineModelRuns = [];
  baselineModelReadiness = null;
  selectedBaselineModelRun = null;
  if (resetForm && $("#modelingDatasetForm")) {
    $("#modelingDatasetTarget").value = "yield-percent";
    $("#modelingDatasetTestFraction").value = "0.2";
    $("#modelingDatasetCutoff").value = localDateTimeValue(new Date());
    const date = new Intl.DateTimeFormat("en-CA", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    }).format(new Date());
    $("#modelingDatasetName").value = `${state?.project?.name || "Chemistry"} yield snapshot ${date}`;
    $("#baselineModelRunName").value = `${state?.project?.name || "Chemistry"} baseline ${date}`;
    $("#baselineModelSeed").value = "20260822";
    $("#baselineModelRegularization").value = "1";
  }
}

function modelingDatasetConfiguration() {
  return {
    target: $("#modelingDatasetTarget").value,
    informationCutoff: new Date($("#modelingDatasetCutoff").value).toISOString(),
    splitStrategy: "temporal-grouped",
    testFraction: Number($("#modelingDatasetTestFraction").value)
  };
}

function modelingRowMarkup(row) {
  const included = row.eligibilityStatus === "included";
  const details = included
    ? [
        row.partition === "test" ? "Test partition" : "Train partition",
        `Target: ${row.targetValue}`,
        row.groupKey,
        row.features?.canonicalReactionSmiles
      ].filter(Boolean)
    : (row.exclusionReasons || []).map((reason) => reason.message || reason.code);
  return `
    <article class="modeling-row ${included ? "is-included" : "is-excluded"}">
      <div class="modeling-row-main">
        <strong>${escapeHtml(row.reactionTitle || row.sourceReactionId)}</strong>
        <small>Revision ${escapeHtml(row.reactionRevisionNumber)} | Evidence: ${escapeHtml(compactText(row.sourceEvidenceTitle || row.sourceEvidenceId, 78))} | Available ${escapeHtml(formatTime(row.reactionAvailableAt))}</small>
      </div>
      <span class="modeling-row-status">${included ? "Included" : "Excluded"}</span>
      <div class="modeling-row-detail">
        ${details.map((detail) => `<span>${escapeHtml(detail)}</span>`).join("")}
      </div>
    </article>`;
}

function renderModelingDatasets() {
  const editable = state.project.mode !== "public-sandbox" && state.project.status === "active";
  const displayedDataset = modelingDatasetPreview || selectedModelingDatasetSnapshot;
  const metrics = displayedDataset?.metrics;
  $("#modelingSnapshotTotal").textContent = modelingDatasetSnapshots.length;
  $("#modelingEligibleTotal").textContent = metrics ? metrics.includedCount : "--";
  $("#modelingExcludedTotal").textContent = metrics ? metrics.excludedCount : "--";
  $("#modelingSplitStatus").textContent = metrics
    ? (metrics.splitReady ? `${metrics.trainCount} train / ${metrics.testCount} test` : "More reaction groups needed")
    : "Not previewed";
  $("#modelingPreviewCutoff").textContent = displayedDataset
    ? `${modelingDatasetPreview ? "PREVIEW" : "FROZEN"} ${formatTime(displayedDataset.informationCutoff)}`
    : "NO CUTOFF";
  $("#freezeModelingDatasetButton").disabled = !editable
    || !modelingDatasetPreview
    || !modelingDatasetPreview.metrics.includedCount;

  if (!displayedDataset) {
    $("#modelingDatasetPreview").innerHTML = `
      <div class="modeling-empty">
        <strong>No dataset preview yet</strong>
        <span>Choose a target and cutoff, then preview the exact rows and exclusion decisions before freezing a snapshot.</span>
      </div>`;
  } else if (!displayedDataset.rows.length) {
    $("#modelingDatasetPreview").innerHTML = `
      <div class="modeling-empty">
        <strong>No Reaction rows found</strong>
        <span>Record structured reactions in this Project before preparing a modeling dataset.</span>
      </div>`;
  } else {
    const sourceLabel = modelingDatasetPreview
      ? `${modelingTargetLabel(displayedDataset.target)} preview`
      : `${displayedDataset.name} | ${modelingTargetLabel(displayedDataset.target)}`;
    $("#modelingDatasetPreview").innerHTML = `
      <div class="modeling-preview-context">
        <strong>${escapeHtml(sourceLabel)}</strong>
        <span>${escapeHtml(displayedDataset.schemaVersion)} | ${escapeHtml(displayedDataset.featureProfile)}</span>
      </div>
      ${displayedDataset.rows.map(modelingRowMarkup).join("")}`;
  }

  $("#modelingDatasetSnapshotList").innerHTML = modelingDatasetSnapshots.length
    ? modelingDatasetSnapshots.map((snapshot) => {
      const selected = selectedModelingDatasetSnapshot?.id === snapshot.id;
      return `
      <article class="modeling-snapshot-record ${selected ? "is-selected" : ""}">
        <h4>${escapeHtml(snapshot.name)}</h4>
        <p>${escapeHtml(modelingTargetLabel(snapshot.target))} | cutoff ${escapeHtml(formatTime(snapshot.informationCutoff))}</p>
        <div class="modeling-snapshot-meta">
          <span>${snapshot.metrics.includedCount} included</span>
          <span>${snapshot.metrics.excludedCount} excluded</span>
          <span>${snapshot.metrics.splitReady ? `${snapshot.metrics.trainCount}/${snapshot.metrics.testCount} split` : "Train only"}</span>
        </div>
        <div class="modeling-snapshot-actions">
          <button type="button" data-modeling-action="inspect" data-snapshot-id="${escapeHtml(snapshot.id)}" aria-pressed="${selected}">${selected ? "Viewing" : "Inspect"}</button>
          <button type="button" data-modeling-action="export" data-snapshot-id="${escapeHtml(snapshot.id)}">Export CSV</button>
        </div>
      </article>`;
    }).join("")
    : `
      <div class="modeling-empty">
        <strong>No frozen snapshots</strong>
        <span>A frozen snapshot remains unchanged when source Reaction records are corrected later.</span>
      </div>`;
}

function baselineAlgorithmLabel(algorithm) {
  return algorithm === "multinomial-logistic-regression"
    ? "Multinomial logistic regression"
    : "Ridge regression";
}

function baselineAlgorithmForSnapshot(snapshot) {
  return snapshot?.target === "outcome"
    ? "multinomial-logistic-regression"
    : "ridge-regression";
}

function metricText(value, digits = 3) {
  return Number.isFinite(Number(value)) ? Number(value).toFixed(digits) : "N/A";
}

function baselinePrimaryMetric(run) {
  if (!run?.metrics?.model?.test) return "--";
  return run.target === "outcome"
    ? `${metricText(run.metrics.model.test.accuracy)} accuracy`
    : `${metricText(run.metrics.model.test.mae)} MAE`;
}

function baselineSnapshotOptions() {
  const select = $("#baselineModelSnapshot");
  const current = select.value;
  select.innerHTML = modelingDatasetSnapshots.length
    ? modelingDatasetSnapshots.map((snapshot) => `
      <option value="${escapeHtml(snapshot.id)}">
        ${escapeHtml(snapshot.name)} | ${escapeHtml(modelingTargetLabel(snapshot.target))} | ${snapshot.metrics.splitReady ? `${snapshot.metrics.trainCount}/${snapshot.metrics.testCount}` : "train only"}
      </option>`).join("")
    : '<option value="">No frozen snapshots</option>';
  if (modelingDatasetSnapshots.some((snapshot) => snapshot.id === current)) {
    select.value = current;
  } else {
    const preferred = modelingDatasetSnapshots.find((snapshot) => snapshot.metrics.splitReady)
      || modelingDatasetSnapshots[0];
    select.value = preferred?.id || "";
  }
  const snapshot = modelingDatasetSnapshots.find((item) => item.id === select.value);
  $("#baselineModelAlgorithm").value = snapshot
    ? baselineAlgorithmLabel(baselineAlgorithmForSnapshot(snapshot))
    : "No snapshot selected";
  return snapshot;
}

function baselineReadinessMarkup(readiness) {
  const warnings = readiness.warnings || [];
  return `
    <div class="baseline-readiness-intro ${readiness.ready ? "is-ready" : "is-blocked"}">
      <strong>${readiness.ready ? "Ready for baseline evaluation" : "Training is blocked"}</strong>
      <span>${escapeHtml(readiness.snapshotName)} | ${escapeHtml(baselineAlgorithmLabel(readiness.algorithm))} | ${readiness.counts.train} train / ${readiness.counts.test} test</span>
    </div>
    <div class="baseline-check-list">
      ${readiness.checks.map((check) => `
        <div class="baseline-check ${check.passed ? "is-passed" : "is-failed"}">
          <span aria-hidden="true">${check.passed ? "OK" : "!"}</span>
          <div><strong>${escapeHtml(check.label)}</strong><small>${escapeHtml(check.detail)}</small></div>
        </div>`).join("")}
    </div>
    ${warnings.length ? `
      <div class="baseline-warning-list">
        ${warnings.map((warning) => `<p><strong>${escapeHtml(warning.code)}</strong> ${escapeHtml(warning.message)}</p>`).join("")}
      </div>` : ""}`;
}

function modelMetricGrid(run) {
  const model = run.metrics.model;
  const comparator = run.metrics.comparator;
  if (run.target === "outcome") {
    return `
      <div class="baseline-metric-grid">
        <span><small>Held-out accuracy</small><strong>${metricText(model.test.accuracy)}</strong></span>
        <span><small>Held-out macro F1</small><strong>${metricText(model.test.macroF1)}</strong></span>
        <span><small>Held-out log loss</small><strong>${metricText(model.test.logLoss)}</strong></span>
        <span><small>Majority accuracy</small><strong>${metricText(comparator.test.accuracy)}</strong></span>
      </div>`;
  }
  return `
    <div class="baseline-metric-grid">
      <span><small>Held-out MAE</small><strong>${metricText(model.test.mae)}</strong></span>
      <span><small>Held-out RMSE</small><strong>${metricText(model.test.rmse)}</strong></span>
      <span><small>Held-out R2</small><strong>${metricText(model.test.r2)}</strong></span>
      <span><small>Mean baseline MAE</small><strong>${metricText(comparator.test.mae)}</strong></span>
    </div>`;
}

function modelUncertaintyMarkup(run) {
  const entries = Object.entries(run.uncertainty?.metrics || {});
  return entries.length ? `
    <div class="baseline-uncertainty">
      <strong>95% deterministic bootstrap intervals</strong>
      <div>${entries.map(([name, interval]) => `
        <span>${escapeHtml(name.toUpperCase())}: ${metricText(interval.lower)} to ${metricText(interval.upper)}</span>`).join("")}</div>
    </div>` : "";
}

function topCoefficientMarkup(run) {
  const coefficientGroups = run.target === "outcome"
    ? (run.artifact?.coefficients || []).map((group) => ({
        label: group.classLabel,
        values: group.values || []
      }))
    : [{ label: "Yield", values: run.artifact?.coefficients || [] }];
  return coefficientGroups.map((group) => {
    const top = [...group.values]
      .filter((entry) => Number.isFinite(Number(entry.value)))
      .sort((left, right) => Math.abs(right.value) - Math.abs(left.value))
      .slice(0, 8);
    return `
      <div class="baseline-coefficient-group">
        <strong>${escapeHtml(group.label)}</strong>
        ${top.map((entry) => `<span><code>${escapeHtml(entry.feature)}</code><b>${metricText(entry.value, 4)}</b></span>`).join("")}
      </div>`;
  }).join("");
}

function heldOutPredictionMarkup(run) {
  const predictions = (run.predictions || []).filter((prediction) => prediction.partition === "test");
  return predictions.length ? `
    <div class="baseline-prediction-table" role="table" aria-label="Held-out predictions">
      <div class="baseline-prediction-row is-heading" role="row">
        <span>Reaction</span><span>Observed</span><span>Predicted</span>
      </div>
      ${predictions.map((prediction) => `
        <div class="baseline-prediction-row" role="row">
          <span><strong>${escapeHtml(prediction.reactionTitle || prediction.sourceReactionId)}</strong><small>Revision ${escapeHtml(prediction.reactionRevisionNumber)}</small></span>
          <span>${escapeHtml(prediction.observed)}</span>
          <span>${escapeHtml(prediction.predicted)}</span>
        </div>`).join("")}
    </div>` : "";
}

function baselineRunDetailMarkup(run) {
  const diagnostic = run.diagnostics?.comparatorImprovement;
  return `
    <div class="baseline-run-detail-header">
      <div><strong>${escapeHtml(run.name)}</strong><span>${escapeHtml(run.snapshotName)} | ${escapeHtml(baselineAlgorithmLabel(run.algorithm))}</span></div>
      <span class="baseline-completed-badge">Completed</span>
    </div>
    ${modelMetricGrid(run)}
    <div class="baseline-diagnostic ${Number(diagnostic?.value) > 0 ? "is-positive" : "is-neutral"}">
      <strong>Comparator check</strong>
      <span>${escapeHtml(diagnostic?.interpretation || "Comparator analysis unavailable.")}</span>
    </div>
    ${modelUncertaintyMarkup(run)}
    ${heldOutPredictionMarkup(run)}
    <details class="baseline-artifact-details">
      <summary>Model provenance and strongest standardized coefficients</summary>
      <div class="baseline-provenance-grid">
        <span><small>Algorithm version</small><strong>${escapeHtml(run.algorithmVersion)}</strong></span>
        <span><small>Feature profile</small><strong>${escapeHtml(run.featureProfile)}</strong></span>
        <span><small>Evaluation protocol</small><strong>${escapeHtml(run.evaluationProtocol)}</strong></span>
        <span><small>Random seed</small><strong>${escapeHtml(run.randomSeed)}</strong></span>
      </div>
      <div class="baseline-coefficient-list">${topCoefficientMarkup(run)}</div>
    </details>`;
}

function renderBaselineModelRuns() {
  const snapshot = baselineSnapshotOptions();
  const editable = state.project.mode !== "public-sandbox" && state.project.status === "active";
  const selectedRun = selectedBaselineModelRun;
  $("#baselineModelRunTotal").textContent = baselineModelRuns.length;
  $("#baselineModelTarget").textContent = snapshot ? modelingTargetLabel(snapshot.target) : "--";
  $("#baselineReadinessStatus").textContent = baselineModelReadiness
    ? (baselineModelReadiness.ready ? "Ready" : `${baselineModelReadiness.blockers.length} blockers`)
    : "Not checked";
  $("#baselinePrimaryMetric").textContent = selectedRun ? baselinePrimaryMetric(selectedRun) : "--";
  $("#baselineReviewRecordId").textContent = selectedRun
    ? selectedRun.id
    : baselineModelReadiness?.snapshotId || "NO RUN";
  $("#baselineModelSnapshot").disabled = !modelingDatasetSnapshots.length;
  $("#checkBaselineReadinessButton").disabled = !snapshot;
  $("#trainBaselineModelButton").disabled = !editable || !baselineModelReadiness?.ready;

  $("#baselineModelReview").innerHTML = selectedRun
    ? baselineRunDetailMarkup(selectedRun)
    : baselineModelReadiness
      ? baselineReadinessMarkup(baselineModelReadiness)
      : `
        <div class="modeling-empty">
          <strong>No readiness review yet</strong>
          <span>Select one frozen dataset snapshot. The evaluation gate checks split size, target coverage, and deterministic features before training is allowed.</span>
        </div>`;

  $("#baselineModelRunList").innerHTML = baselineModelRuns.length
    ? baselineModelRuns.map((run) => `
      <article class="baseline-run-record ${selectedRun?.id === run.id ? "is-selected" : ""}">
        <div class="baseline-run-record-top">
          <span class="modeling-row-status">Completed</span>
          <small>${escapeHtml(formatTime(run.createdAt))}</small>
        </div>
        <h4>${escapeHtml(run.name)}</h4>
        <p>${escapeHtml(run.snapshotName)} | ${escapeHtml(baselineAlgorithmLabel(run.algorithm))}</p>
        <div class="modeling-snapshot-meta">
          <span>${escapeHtml(modelingTargetLabel(run.target))}</span>
          <span>${escapeHtml(baselinePrimaryMetric(run))}</span>
          <span>Seed ${escapeHtml(run.randomSeed)}</span>
        </div>
        <button type="button" data-baseline-action="inspect" data-run-id="${escapeHtml(run.id)}">Inspect Run</button>
      </article>`).join("")
    : `
      <div class="modeling-empty">
        <strong>No baseline model runs</strong>
        <span>A run can be created only after one frozen snapshot passes every evaluation gate.</span>
      </div>`;
}

function candidateStatus(item) {
  return {
    approved: "Approved",
    rejected: "Rejected",
    deferred: "Deferred This Cycle",
    completed: "Feedback Recorded"
  }[item.status] || "";
}

function renderCandidates() {
  const candidates = [...state.candidates].sort((a, b) => {
    if (a.cycle !== b.cycle) return b.cycle - a.cycle;
    return (b.score ?? -1) - (a.score ?? -1);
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
        <div class="candidate-score"><span><strong>${item.score ?? 'Not scored'}</strong><small>Overall Score</small></span></div>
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
    const receipt = item.receipt;
    const hypothesisOutcome = item.result?.hypothesisOutcome || item.result?.outcome;
    const reactionOutcome = item.result?.reactionOutcome;
    const right = item.status === "awaiting-result"
      ? `<button class="result-button" data-experiment-id="${escapeHtml(item.id)}" type="button">Record Result</button>`
      : `<div class="result-summary">
          <strong>${escapeHtml({ supported: "Supports Hypothesis", contradicted: "Contradicts Hypothesis", inconclusive: "Hypothesis Inconclusive" }[hypothesisOutcome] || "Completed")}</strong>
          <span>${escapeHtml(reactionOutcomes[reactionOutcome] || receipt?.reactionOutcome || "Recorded")}</span>
        </div>`;
    const resultLine = receipt
      ? `<small class="experiment-result-links">Evidence ${escapeHtml(receipt.evidenceId.slice(-8))} | Reaction ${escapeHtml(receipt.reactionId.slice(-8))} | Available ${escapeHtml(formatTime(receipt.availableToSystemAt))}</small>`
      : "";
    return `
      <article class="experiment-row ${item.status === "completed" ? "is-completed" : ""}">
        <span class="experiment-id">${escapeHtml(item.id)}</span>
        <div class="experiment-copy">
          <strong>${escapeHtml(candidate?.name || "Unknown Candidate")}</strong>
          <small>${escapeHtml(item.protocol?.note || "Researcher-approved experimental comparison")}</small>
          ${resultLine}
        </div>
        ${right}
      </article>
    `;
  }).join("");

  $$('[data-experiment-id]').forEach((button) => button.addEventListener("click", openResultDialog));
}

function renderTimeline() {
  const selected = $("#cycleFilter").value || "all";
  const projectEvents = selected === "all"
    ? state.events
    : state.events.filter((item) => item.cycle <= Number(selected));
  const events = [
    ...projectEvents,
    ...(selected === "all" ? (state.programEvents || []) : [])
  ].sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
  $("#timelineList").innerHTML = [...events].reverse().map((item) => {
    const changes = Object.values(item.payload?.changes || {});
    const changesMarkup = changes.length ? `
      <div class="timeline-change-list">
        ${changes.map((change) => `
          <span><strong>${escapeHtml(change.label)}</strong>: ${escapeHtml(compactText(change.before, 72))} -> ${escapeHtml(compactText(change.after, 72))}</span>
        `).join("")}
      </div>` : "";
    return `
    <article class="timeline-item">
      <span class="timeline-cycle">${item.scope === "program" ? "PROGRAM" : `CYCLE ${String(item.cycle).padStart(2, "0")}`}</span>
      <div class="timeline-copy">
        <strong>${escapeHtml(item.title)}</strong>
        <p>${escapeHtml(item.detail)}</p>
        ${changesMarkup}
      </div>
      <span class="timeline-time">${escapeHtml(formatTime(item.timestamp))}</span>
    </article>
  `;}).join("");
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
  renderPrograms();
  renderProjects();
  renderConnections();
  renderLandscape();
  renderOverview();
  renderSystemStatus();
  renderEvidence();
  renderLiterature();
  renderHypotheses();
  renderReactions();
  renderModelingDatasets();
  renderBaselineModelRuns();
  renderCandidates();
  renderExperiments();
  renderCycleOptions();
  renderTimeline();
  renderContextHeader();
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
  const hypothesisId = experiment.hypothesisId || candidate.hypothesisId;
  const hypothesis = state.hypotheses.find((item) => item.id === hypothesisId);
  $("#resultExperimentId").value = experimentId;
  $("#resultSubmissionKey").value = newSubmissionKey();
  $("#resultExperimentName").textContent = candidate.name;
  $("#resultProvenanceSummary").innerHTML = `
    <span>Target hypothesis <strong>${escapeHtml(hypothesis?.title || hypothesisId)}</strong></span>
    <span>Cycle <strong>${escapeHtml(experiment.cycle)}</strong></span>
    <span>Information cutoff <strong>${escapeHtml(formatTime(experiment.informationCutoff || candidate.informationCutoff || candidate.createdAt))}</strong></span>
    <span>Source <strong>${experiment.modelRunId ? "Baseline model run" : "Deterministic candidate engine"}</strong></span>
  `;
  $("#resultReactionTitle").value = `${candidate.name} result`;
  $("#resultReactionOutcome").value = "success";
  $("#resultEvidenceConfidence").value = "85";
  $("#resultEvidenceConfidenceValue").textContent = "85%";
  $("#resultTemperature").value = "";
  $("#resultDuration").value = "";
  $("#resultYield").value = "";
  $("#resultSelectivity").value = "";
  const now = localDateTimeValue();
  $("#resultObservedAt").value = now;
  $("#resultAvailableAt").value = now;
  $("#resultSummary").value = "";
  $("#resultResearcherConfirmed").checked = false;
  $("#resultComponentRows").replaceChildren();
  appendReactionComponent("reactant", "#resultComponentRows");
  appendReactionComponent("product", "#resultComponentRows");
  $('#resultForm input[name="outcome"][value="supported"]').checked = true;
  $("#resultDialog").showModal();
  $("#resultReactionTitle").focus();
}

async function submitResult(event) {
  event.preventDefault();
  const submitButton = event.submitter;
  setBusy(submitButton, true, "Recording feedback...");
  const experimentId = $("#resultExperimentId").value;
  const hypothesisOutcome = $('#resultForm input[name="outcome"]:checked').value;
  try {
    state = await api(projectApi(`/api/experiments/${encodeURIComponent(experimentId)}/result`), {
      method: "POST",
      body: JSON.stringify({
        submissionKey: $("#resultSubmissionKey").value,
        hypothesisOutcome,
        summary: $("#resultSummary").value,
        evidenceConfidence: Number($("#resultEvidenceConfidence").value) / 100,
        researcherConfirmed: $("#resultResearcherConfirmed").checked,
        reaction: {
          title: $("#resultReactionTitle").value,
          outcome: $("#resultReactionOutcome").value,
          temperatureC: optionalNumericInput("#resultTemperature"),
          durationHours: optionalNumericInput("#resultDuration"),
          yieldPercent: optionalNumericInput("#resultYield"),
          selectivityPercent: optionalNumericInput("#resultSelectivity"),
          observedAt: new Date($("#resultObservedAt").value).toISOString(),
          availableToSystemAt: new Date($("#resultAvailableAt").value).toISOString(),
          components: collectReactionComponents("#resultComponentRows")
        }
      })
    });
    modelingDatasetPreview = null;
    await refreshProjects();
    await refreshConnections();
    $("#resultDialog").close();
    renderAll();
    showToast("The confirmed result created one Evidence record and one structured Reaction.");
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

async function refreshPrograms() {
  const payload = await api("/api/programs");
  programs = payload.programs;
  renderPrograms();
  renderProjects();
}

async function refreshLandscape() {
  if (!activeProgramId) {
    programLandscape = {
      claims: [],
      opportunities: [],
      availableEvidence: [],
      metrics: { claimCount: 0, gapCount: 0, opportunityCount: 0, prioritizedCount: 0 }
    };
    renderLandscape();
    return;
  }
  programLandscape = await api(
    `/api/programs/${encodeURIComponent(activeProgramId)}/landscape`
  );
  renderLandscape();
}

async function refreshConnections() {
  if (!activeProjectId) {
    projectConnections = {
      editable: false,
      relations: [],
      inheritedRecords: [],
      availableProjects: [],
      availableRecords: [],
      availableResults: [],
      knowledgeReturns: [],
      landscapeTargets: [],
      opportunityTargets: [],
      metrics: { activeRelations: 0, inheritedRecords: 0, knowledgeReturns: 0 }
    };
    return;
  }
  projectConnections = await api(
    `/api/projects/${encodeURIComponent(activeProjectId)}/connections`
  );
  renderConnections();
}

async function refreshLiterature() {
  if (!activeProjectId) {
    literatureDocuments = [];
    selectedLiteratureId = null;
    literatureSearchResults = [];
    return;
  }
  const payload = await api(`/api/projects/${encodeURIComponent(activeProjectId)}/literature`);
  literatureDocuments = payload.documents;
  if (!literatureDocuments.some((document) => document.id === selectedLiteratureId)) {
    selectedLiteratureId = literatureDocuments[0]?.id || null;
    literatureSearchResults = [];
  }
}

async function loadProject(projectId) {
  activeProjectId = projectId;
  resetModelingDatasetState();
  literatureLifecycleFilter = "active";
  selectedLiteratureId = null;
  literatureSearchResults = [];
  $("#projectSelector").disabled = true;
  try {
    state = await api(projectApi("/api/state"));
    activeProgramId = state.project.programId;
    resetModelingDatasetState({ resetForm: true });
    persistWorkspaceContext();
    renderPrograms();
    await Promise.all([
      refreshLandscape(),
      refreshLiterature(),
      refreshConnections(),
      refreshModelingDatasets()
    ]);
    evidenceFilter = "all";
    $$(".filter").forEach((button) => button.classList.toggle("active", button.dataset.filter === "all"));
    renderProjectSelector();
    renderAll();
  } finally {
    $("#projectSelector").disabled = false;
  }
}

async function switchProgramContext(programId, { notify = true } = {}) {
  const program = programs.find((item) => item.id === programId && item.status === "active");
  if (!program) throw new Error("Only an active research program can become the current context");
  activeProgramId = program.id;
  await refreshLandscape();
  const currentProject = projects.find(
    (project) => project.id === activeProjectId
      && project.programId === program.id
      && project.status === "active"
  );
  const nextProject = currentProject || projects.find(
    (project) => project.programId === program.id && project.status === "active"
  );
  if (nextProject) {
    await loadProject(nextProject.id);
  } else {
    activeProjectId = null;
    resetModelingDatasetState();
    literatureDocuments = [];
    selectedLiteratureId = null;
    literatureSearchResults = [];
    await refreshConnections();
    persistWorkspaceContext();
    renderPrograms();
    renderProjects();
    if (!["#programs", "#projects", "#landscape"].includes(location.hash)) location.hash = "#projects";
  }
  if (notify) {
    showToast(nextProject
      ? `Opened ${program.name} and ${nextProject.name}.`
      : `${program.name} has no active projects. Create one to begin research work.`);
  }
}

async function switchProgram(event) {
  try {
    await switchProgramContext(event.currentTarget.value);
  } catch (error) {
    showToast(error.message);
    renderPrograms();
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
  renderPrograms();
  $("#projectDialog").showModal();
  $("#newProjectName").focus();
}

function openProgramDialog() {
  $("#programForm").reset();
  $("#programDialog").showModal();
  $("#newProgramName").focus();
}

async function submitProgram(event) {
  event.preventDefault();
  const submitButton = event.submitter;
  setBusy(submitButton, true, "Creating program...");
  try {
    const payload = await api("/api/programs", {
      method: "POST",
      body: JSON.stringify({
        name: $("#newProgramName").value,
        description: $("#newProgramDescription").value
      })
    });
    activeProgramId = payload.program.id;
    activeProjectId = null;
    await refreshPrograms();
    $("#programDialog").close();
    if (!["#programs", "#projects"].includes(location.hash)) location.hash = "#projects";
    showToast("Chemistry research program created. It is now the active Program and has no Project yet.");
  } catch (error) {
    showToast(error.message);
  } finally {
    setBusy(submitButton, false);
  }
}

async function handleProgramAction(event) {
  const button = event.target.closest("[data-program-action]");
  if (!button || button.disabled) return;
  const program = programs.find((item) => item.id === button.dataset.programId);
  if (!program) return;
  const action = button.dataset.programAction;
  if (action === "delete") {
    openDeleteProgramDialog(program);
    return;
  }
  if (action === "archive" && !window.confirm(
    `Archive ${program.name}? Existing projects and research records will not be changed.`
  )) return;

  setBusy(button, true, action === "open" ? "Opening..." : "Working...");
  try {
    if (action === "open") {
      await switchProgramContext(program.id, { notify: false });
      location.hash = "#projects";
      showToast(`${program.name} is now the active Program.`);
      return;
    }
    if (action === "archive") {
      await api(`/api/programs/${encodeURIComponent(program.id)}/archive`, { method: "POST" });
      await refreshPrograms();
      if (activeProgramId !== program.id) {
        await switchProgramContext(activeProgramId, { notify: false });
      }
      showToast(`${program.name} was archived. Its projects and research records were not changed.`);
      return;
    }
    if (action === "restore") {
      await api(`/api/programs/${encodeURIComponent(program.id)}/restore`, { method: "POST" });
      await refreshPrograms();
      showToast(`${program.name} was restored and can receive projects again.`);
    }
  } catch (error) {
    showToast(error.message);
  } finally {
    setBusy(button, false);
  }
}

function openDeleteProgramDialog(program) {
  $("#deleteProgramId").value = program.id;
  $("#deleteProgramName").textContent = program.name;
  $("#deleteProgramConfirmation").value = "";
  $("#confirmDeleteProgramButton").disabled = true;
  $("#deleteProgramDialog").showModal();
  $("#deleteProgramConfirmation").focus();
}

function updateDeleteProgramConfirmation() {
  $("#confirmDeleteProgramButton").disabled = $("#deleteProgramConfirmation").value !== $("#deleteProgramName").textContent;
}

async function submitProgramDeletion(event) {
  event.preventDefault();
  const submitButton = event.submitter;
  const programId = $("#deleteProgramId").value;
  const program = programs.find((item) => item.id === programId);
  if (!program) return;
  setBusy(submitButton, true, "Deleting Program...");
  try {
    await api(`/api/programs/${encodeURIComponent(programId)}`, {
      method: "DELETE",
      body: JSON.stringify({ confirmationName: $("#deleteProgramConfirmation").value })
    });
    $("#deleteProgramDialog").close();
    await refreshPrograms();
    showToast(`${program.name} was permanently deleted.`);
  } catch (error) {
    showToast(error.message);
  } finally {
    setBusy(submitButton, false);
  }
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
      await Promise.all([refreshProjects(), refreshPrograms()]);
      if (activeProjectId === project.id) {
        const fallback = projects.find(
          (item) => item.programId === activeProgramId && item.status === "active"
        );
        if (fallback) await loadProject(fallback.id);
        else {
          activeProjectId = null;
          renderPrograms();
          renderProjects();
          location.hash = "#projects";
        }
      }
      showToast(`${project.name} was archived and is now read-only.`);
      return;
    }

    if (action === "restore") {
      await api(`/api/projects/${encodeURIComponent(project.id)}/restore`, { method: "POST" });
      await Promise.all([refreshProjects(), refreshPrograms()]);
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
  $("#deleteLiteratureCount").textContent = project.literatureCount;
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
    await Promise.all([refreshProjects(), refreshPrograms()]);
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
        programId: $("#newProjectProgram").value,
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
    activeProgramId = state.project.programId;
    await Promise.all([refreshProjects(), refreshPrograms(), refreshLiterature(), refreshConnections()]);
    $("#projectDialog").close();
    renderAll();
    showToast("Private research project created in PostgreSQL.");
  } catch (error) {
    showToast(error.message);
  } finally {
    setBusy(submitButton, false);
  }
}

function renderInheritanceRecordChoices() {
  const sourceProjectId = $("#relatedProjectId").value;
  const records = projectConnections.availableRecords.filter(
    (record) => record.sourceProjectId === sourceProjectId
  );
  if (!records.length) {
    $("#inheritanceRecordList").innerHTML = `
      <div class="inheritance-empty">No Evidence, Hypothesis, or Reaction Dataset records are available from this Project.</div>`;
    return;
  }
  $("#inheritanceRecordList").innerHTML = records.map((record) => `
    <label class="inheritance-option">
      <input type="checkbox" data-record-type="${escapeHtml(record.recordType)}" data-record-id="${escapeHtml(record.recordId)}" data-source-version="${record.sourceVersion || ""}" />
      <span class="inheritance-option-type">${escapeHtml(inheritedRecordLabels[record.recordType] || record.recordType)}</span>
      <span class="inheritance-option-copy">
        <strong>${escapeHtml(record.title)}</strong>
        <small>${record.sourceVersion ? `Version ${record.sourceVersion} | ` : ""}${escapeHtml(record.status || "recorded")}</small>
      </span>
    </label>`).join("");
}

function updateInheritanceRationaleRequirement() {
  const selectedCount = $$('#inheritanceRecordList input[type="checkbox"]:checked').length;
  $("#inheritanceRationale").required = selectedCount > 0;
}

function openProjectRelationDialog() {
  const candidates = projectConnections.availableProjects.filter((project) => !project.alreadyConnected);
  if (!projectConnections.editable) {
    showToast("Restore this private Project and its Program before creating relationships.");
    return;
  }
  if (!candidates.length) {
    showToast("No unconnected active Project is available in this Program.");
    return;
  }
  $("#projectRelationForm").reset();
  $("#relatedProjectId").innerHTML = candidates.map((project) => `
    <option value="${escapeHtml(project.id)}">${escapeHtml(project.name)} | ${project.evidenceCount} Evidence | ${project.hypothesisCount} Hypotheses | ${project.reactionCount} Reactions</option>
  `).join("");
  $("#projectRelationshipType").value = "follow-up";
  $("#inheritanceRationale").required = false;
  renderInheritanceRecordChoices();
  $("#projectRelationDialog").showModal();
  $("#relatedProjectId").focus();
}

async function submitProjectRelation(event) {
  event.preventDefault();
  const submitButton = event.submitter;
  const inheritedRecords = $$('#inheritanceRecordList input[type="checkbox"]:checked').map((input) => ({
    recordType: input.dataset.recordType,
    recordId: input.dataset.recordId,
    sourceVersion: input.dataset.sourceVersion ? Number(input.dataset.sourceVersion) : null
  }));
  setBusy(submitButton, true, "Connecting...");
  try {
    projectConnections = await api(
      `/api/projects/${encodeURIComponent(activeProjectId)}/connections`,
      {
        method: "POST",
        body: JSON.stringify({
          relatedProjectId: $("#relatedProjectId").value,
          relationshipType: $("#projectRelationshipType").value,
          inheritedRecords,
          inheritanceRationale: $("#inheritanceRationale").value
        })
      }
    );
    $("#projectRelationDialog").close();
    await Promise.all([refreshProjects(), refreshConnections()]);
    renderConnections();
    showToast(`Project relationship recorded with ${inheritedRecords.length} selected inherited ${inheritedRecords.length === 1 ? "record" : "records"}.`);
  } catch (error) {
    showToast(error.message);
  } finally {
    setBusy(submitButton, false);
  }
}

function handleConnectionAction(event) {
  const button = event.target.closest("[data-connection-action]");
  if (!button) return;
  const relation = projectConnections.relations.find(
    (item) => item.id === button.dataset.relationId
  );
  if (!relation) return;
  $("#endProjectRelationForm").reset();
  $("#endProjectRelationId").value = relation.id;
  $("#endProjectRelationName").textContent = `${projectRelationLabel(relation)}: ${relation.relatedProjectName}`;
  $("#endProjectRelationDialog").showModal();
  $("#endProjectRelationReason").focus();
}

async function submitEndProjectRelation(event) {
  event.preventDefault();
  const submitButton = event.submitter;
  const relationId = $("#endProjectRelationId").value;
  setBusy(submitButton, true, "Ending...");
  try {
    projectConnections = await api(
      `/api/projects/${encodeURIComponent(activeProjectId)}/connections/${encodeURIComponent(relationId)}/end`,
      {
        method: "POST",
        body: JSON.stringify({ reason: $("#endProjectRelationReason").value })
      }
    );
    $("#endProjectRelationDialog").close();
    await Promise.all([refreshProjects(), refreshConnections()]);
    renderConnections();
    showToast("The active relationship ended; inherited provenance remains available.");
  } catch (error) {
    showToast(error.message);
  } finally {
    setBusy(submitButton, false);
  }
}

function updateKnowledgeReturnEvidence() {
  const evidence = projectConnections.availableResults.find(
    (item) => item.id === $("#knowledgeReturnEvidence").value
  );
  if (!evidence) return;
  $("#knowledgeReturnTitleInput").value = evidence.title;
  $("#knowledgeReturnSummary").value = evidence.summary;
}

function updateKnowledgeReturnTarget() {
  const targetType = $("#knowledgeReturnTargetType").value;
  const targetField = $("#knowledgeReturnTargetField");
  const targetSelect = $("#knowledgeReturnTarget");
  const actionSelect = $("#knowledgeReturnAction");
  if (targetType === "program") {
    targetField.hidden = true;
    targetSelect.required = false;
    targetSelect.innerHTML = "";
    actionSelect.innerHTML = '<option value="none">Record without status change</option>';
    return;
  }
  const targets = targetType === "landscape-claim"
    ? projectConnections.landscapeTargets
    : projectConnections.opportunityTargets;
  targetField.hidden = false;
  targetSelect.required = true;
  targetSelect.innerHTML = targets.length
    ? targets.map((target) => `<option value="${escapeHtml(target.id)}">${escapeHtml(target.title)}</option>`).join("")
    : '<option value="">No eligible targets</option>';
  actionSelect.innerHTML = targetType === "landscape-claim"
    ? '<option value="none">Record without status change</option><option value="retire-claim">Retire resolved Landscape claim</option>'
    : '<option value="none">Record without status change</option><option value="close-opportunity">Close resolved Opportunity</option>';
}

function openKnowledgeReturnDialog() {
  if (!projectConnections.editable) {
    showToast("Restore this private Project and its Program before returning knowledge.");
    return;
  }
  if (!projectConnections.availableResults.length) {
    showToast("No unreturned observed result Evidence is available in this Project.");
    return;
  }
  $("#knowledgeReturnForm").reset();
  $("#knowledgeReturnEvidence").innerHTML = projectConnections.availableResults.map((evidence) => `
    <option value="${escapeHtml(evidence.id)}">${escapeHtml(evidence.title)} | ${escapeHtml(evidence.type)}</option>
  `).join("");
  $("#knowledgeReturnTargetType").value = "program";
  updateKnowledgeReturnEvidence();
  updateKnowledgeReturnTarget();
  $("#knowledgeReturnDialog").showModal();
  $("#knowledgeReturnEvidence").focus();
}

async function submitKnowledgeReturn(event) {
  event.preventDefault();
  const submitButton = event.submitter;
  const targetType = $("#knowledgeReturnTargetType").value;
  setBusy(submitButton, true, "Returning result...");
  try {
    projectConnections = await api(
      `/api/projects/${encodeURIComponent(activeProjectId)}/knowledge-returns`,
      {
        method: "POST",
        body: JSON.stringify({
          evidenceId: $("#knowledgeReturnEvidence").value,
          title: $("#knowledgeReturnTitleInput").value,
          summary: $("#knowledgeReturnSummary").value,
          targetType,
          targetId: targetType === "program" ? null : $("#knowledgeReturnTarget").value,
          action: $("#knowledgeReturnAction").value,
          researcherConfirmed: $("#knowledgeReturnConfirmed").checked
        })
      }
    );
    $("#knowledgeReturnDialog").close();
    await Promise.all([refreshProjects(), refreshPrograms(), refreshLandscape()]);
    renderConnections();
    showToast("The approved result returned to the Program with its source Evidence unchanged.");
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
  $("#evidenceConfidence").type = 'number';
  $("#evidenceConfidence").placeholder = 'Not assessed';
  $("#evidenceConfidence").value = '';
  $("#evidenceConfidenceValue").textContent = 'Not assessed';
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
        confidence: $("#evidenceConfidence").value.trim() === '' ? null : Number($("#evidenceConfidence").value) / 100,
        observedAt: new Date($("#evidenceObservedAt").value).toISOString(),
        availableToSystemAt: new Date($("#evidenceAvailableAt").value).toISOString()
      })
    });
    await Promise.all([refreshProjects(), refreshConnections(), refreshLandscape()]);
    $("#evidenceDialog").close();
    renderAll();
    showToast("Evidence and its audit event were appended to PostgreSQL.");
  } catch (error) {
    showToast(error.message);
  } finally {
    setBusy(submitButton, false);
  }
}

function openDeleteEvidenceDialog(evidence) {
  if (Number(evidence.referenceUsage?.total || 0) > 0) {
    showToast("This Evidence is protected because a research record already depends on it.");
    return;
  }
  $("#deleteEvidenceId").value = evidence.id;
  $("#deleteEvidenceTitle").textContent = evidence.title;
  $("#deleteEvidenceSource").textContent = `Source: ${evidence.sourceTitle || evidence.source}`;
  $("#deleteEvidenceSourceEffect").textContent = evidence.sourceType === "literature"
    ? "Its selected PDF passage will be removed with this Evidence. The original PDF and extracted pages remain in the Program library."
    : "Only this unused Evidence record will be removed; the researcher confirmation will remain in the Audit Log.";
  $("#deleteEvidenceDialog").showModal();
  $("#confirmDeleteEvidenceButton").focus();
}

function handleEvidenceAction(event) {
  const button = event.target.closest("[data-evidence-action]");
  if (!button) return;
  const evidence = state.evidence.find((item) => item.id === button.dataset.evidenceId);
  if (!evidence) return;
  if (button.dataset.evidenceAction === "delete") openDeleteEvidenceDialog(evidence);
}

async function submitEvidenceDeletion(event) {
  event.preventDefault();
  const submitButton = event.submitter;
  const evidenceId = $("#deleteEvidenceId").value;
  setBusy(submitButton, true, "Deleting...");
  try {
    state = await api(
      `/api/projects/${encodeURIComponent(activeProjectId)}/evidence/${encodeURIComponent(evidenceId)}`,
      {
        method: "DELETE",
        body: JSON.stringify({ confirmed: true })
      }
    );
    $("#deleteEvidenceDialog").close();
    await Promise.all([
      refreshProjects(),
      refreshPrograms(),
      refreshLandscape(),
      refreshLiterature(),
      refreshConnections()
    ]);
    renderAll();
    showToast("The unused Evidence was deleted. The confirmation remains in the Audit Log.");
  } catch (error) {
    showToast(error.message);
  } finally {
    setBusy(submitButton, false);
  }
}

function openLiteratureUploadDialog() {
  $("#literatureUploadForm").reset();
  $("#literatureUploadDialog").showModal();
  $("#literatureFile").focus();
}

function deriveLiteratureTitle(filename) {
  return String(filename || "")
    .replace(/\.pdf$/i, "")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

async function submitLiteratureUpload(event) {
  event.preventDefault();
  const submitButton = event.submitter;
  const file = $("#literatureFile").files[0];
  if (!file) return;
  if (file.size > 25 * 1024 * 1024) {
    showToast("PDF uploads must be 25 MB or smaller.");
    return;
  }
  const query = new URLSearchParams({
    title: $("#literatureTitle").value,
    doi: $("#literatureDoi").value,
    filename: file.name
  });
  setBusy(submitButton, true, "Parsing PDF...");
  try {
    const document = await api(
      `/api/projects/${encodeURIComponent(activeProjectId)}/literature?${query}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/pdf" },
        body: file
      }
    );
    literatureLifecycleFilter = "active";
    selectedLiteratureId = document.id;
    literatureSearchResults = [];
    await Promise.all([refreshProjects(), refreshLiterature()]);
    $("#literatureUploadDialog").close();
    renderAll();
    showToast(document.reusedFromProgram
      ? document.newlyLinkedToProject
        ? "The PDF already existed in this Program and was linked to the current Project without copying the file."
        : "The PDF already existed in this Program and remains linked to the current Project."
      : document.status === "ready"
      ? "The PDF was stored once in the Program and is searchable by page and keyword."
      : document.status === "ocr-required"
        ? "The PDF was preserved but requires OCR before it can be searched."
        : "The PDF was preserved, but page extraction failed.");
  } catch (error) {
    showToast(error.message);
  } finally {
    setBusy(submitButton, false);
  }
}

function normalizePdfSearch(value) {
  return String(value || "")
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

function matchingPdfTextItems(items, search) {
  const query = normalizePdfSearch(search);
  if (!query) return new Set();
  const segments = [];
  let combined = "";
  items.forEach((item, index) => {
    const text = normalizePdfSearch(item.str);
    if (!text) return;
    if (combined) combined += " ";
    const start = combined.length;
    combined += text;
    segments.push({ index, start, end: combined.length, text });
  });

  const ranges = [];
  let matchIndex = combined.indexOf(query);
  while (matchIndex >= 0) {
    ranges.push({ start: matchIndex, end: matchIndex + query.length });
    matchIndex = combined.indexOf(query, matchIndex + Math.max(1, query.length));
  }
  if (ranges.length) {
    return new Set(segments
      .filter((segment) => ranges.some((range) => segment.start < range.end && segment.end > range.start))
      .map((segment) => segment.index));
  }

  const tokens = [...new Set(query.split(" ").filter((token) => token.length >= 2))];
  return new Set(segments
    .filter((segment) => tokens.some((token) => segment.text.includes(token)))
    .map((segment) => segment.index));
}

function drawLiteraturePdfHighlights(items, viewport) {
  const layer = $("#literaturePdfHighlights");
  layer.replaceChildren();
  const matchedIndexes = matchingPdfTextItems(items, literaturePdfHighlight);
  const fragment = document.createDocumentFragment();
  matchedIndexes.forEach((index) => {
    const item = items[index];
    if (!item?.transform || !item.width) return;
    const transformed = Util.transform(viewport.transform, item.transform);
    const height = Math.max(5, Math.hypot(transformed[2], transformed[3]));
    const width = Math.max(5, item.width * viewport.scale);
    const highlight = document.createElement("span");
    highlight.className = "literature-pdf-text-highlight";
    highlight.style.left = `${transformed[4]}px`;
    highlight.style.top = `${transformed[5] - height}px`;
    highlight.style.width = `${width}px`;
    highlight.style.height = `${height * 1.08}px`;
    fragment.append(highlight);
  });
  layer.append(fragment);
  layer.dataset.matchCount = String(matchedIndexes.size);
}

function updateLiteraturePdfControls() {
  const pageCount = literaturePdfDocument?.numPages || 0;
  $("#literaturePdfPageStatus").textContent = `${literaturePdfPageNumber} / ${pageCount || "--"}`;
  $("#literaturePdfDialogPage").textContent = `PDF page ${literaturePdfPageNumber}`;
  $("#literaturePdfPreviousButton").disabled = literaturePdfPageNumber <= 1;
  $("#literaturePdfNextButton").disabled = !pageCount || literaturePdfPageNumber >= pageCount;
  $("#literaturePdfZoomStatus").textContent = literaturePdfFitWidth
    ? "Fit width"
    : `${Math.round(literaturePdfScale * 100)}%`;
  $("#literaturePdfHighlightStatus").hidden = !literaturePdfHighlight;
  $("#literaturePdfHighlightQuery").textContent = literaturePdfHighlight;
}

async function renderLiteraturePdfPage() {
  if (!literaturePdfDocument) return;
  const renderVersion = ++literaturePdfRenderVersion;
  if (literaturePdfRenderTask) {
    literaturePdfRenderTask.cancel();
    literaturePdfRenderTask = null;
  }
  const loading = $("#literaturePdfLoading");
  const canvasWrap = $("#literaturePdfCanvasWrap");
  loading.hidden = false;
  loading.textContent = `Rendering PDF page ${literaturePdfPageNumber}...`;
  canvasWrap.hidden = true;
  updateLiteraturePdfControls();

  try {
    const page = await literaturePdfDocument.getPage(literaturePdfPageNumber);
    const baseViewport = page.getViewport({ scale: 1 });
    if (literaturePdfFitWidth) {
      const availableWidth = Math.max(280, $("#literaturePdfViewport").clientWidth - 32);
      literaturePdfScale = Math.min(2.5, Math.max(0.5, availableWidth / baseViewport.width));
    }
    const viewport = page.getViewport({ scale: literaturePdfScale });
    const outputScale = Math.min(window.devicePixelRatio || 1, 2);
    const canvas = $("#literaturePdfCanvas");
    const context = canvas.getContext("2d", { alpha: false });
    canvas.width = Math.floor(viewport.width * outputScale);
    canvas.height = Math.floor(viewport.height * outputScale);
    canvas.style.width = `${viewport.width}px`;
    canvas.style.height = `${viewport.height}px`;
    canvasWrap.style.width = `${viewport.width}px`;
    canvasWrap.style.height = `${viewport.height}px`;
    $("#literaturePdfHighlights").style.width = `${viewport.width}px`;
    $("#literaturePdfHighlights").style.height = `${viewport.height}px`;

    const renderTask = page.render({
      canvasContext: context,
      viewport,
      transform: outputScale === 1 ? null : [outputScale, 0, 0, outputScale, 0, 0]
    });
    literaturePdfRenderTask = renderTask;
    await renderTask.promise;
    if (literaturePdfRenderTask === renderTask) literaturePdfRenderTask = null;
    const textContent = await page.getTextContent();
    if (renderVersion !== literaturePdfRenderVersion) {
      page.cleanup();
      return;
    }
    drawLiteraturePdfHighlights(textContent.items, viewport);
    page.cleanup();
    loading.hidden = true;
    canvasWrap.hidden = false;
    updateLiteraturePdfControls();
  } catch (error) {
    if (renderVersion !== literaturePdfRenderVersion || error?.name === "RenderingCancelledException") return;
    loading.hidden = false;
    loading.textContent = `Unable to render this PDF page: ${error.message}`;
    throw error;
  }
}

async function openLiteraturePdf(pageNumber = 1, highlight = "") {
  const document = selectedLiterature();
  if (!document) return;
  if (document.fileAvailable === false) {
    showToast(document.fileAvailabilityMessage || "The original PDF file is missing. Restore it or re-upload it before opening this page.");
    return;
  }
  const requestedPage = Math.max(1, Number(pageNumber) || 1);
  const sourceUrl = `/api/projects/${encodeURIComponent(activeProjectId)}/literature/${encodeURIComponent(document.id)}/file`;
  const dialog = $("#literaturePdfDialog");
  $("#literaturePdfDialogTitle").textContent = document.title;
  $("#openLiteraturePdfExternal").href = `${sourceUrl}#page=${requestedPage}`;
  literaturePdfHighlight = String(highlight || "").trim();
  literaturePdfFitWidth = true;
  if (!dialog.open) dialog.showModal();
  $("#literaturePdfLoading").hidden = false;
  $("#literaturePdfLoading").textContent = "Loading PDF page...";
  $("#literaturePdfCanvasWrap").hidden = true;

  try {
    if (!literaturePdfDocument || literaturePdfDocumentId !== document.id) {
      const previousTask = literaturePdfLoadTask;
      literaturePdfLoadTask = null;
      literaturePdfDocument = null;
      literaturePdfDocumentId = null;
      if (previousTask) await previousTask.destroy().catch(() => {});
      literaturePdfLoadTask = getDocument({ url: sourceUrl });
      literaturePdfDocument = await literaturePdfLoadTask.promise;
      literaturePdfDocumentId = document.id;
    }
    literaturePdfPageNumber = Math.min(requestedPage, literaturePdfDocument.numPages);
    await renderLiteraturePdfPage();
  } catch (error) {
    $("#literaturePdfLoading").hidden = false;
    $("#literaturePdfLoading").textContent = `Unable to open this PDF: ${error.message}`;
    showToast(`Unable to open the PDF: ${error.message}`);
  }
}

function resetLiteraturePdfViewer() {
  literaturePdfRenderVersion += 1;
  if (literaturePdfRenderTask) {
    literaturePdfRenderTask.cancel();
    literaturePdfRenderTask = null;
  }
  const task = literaturePdfLoadTask;
  literaturePdfLoadTask = null;
  literaturePdfDocument = null;
  literaturePdfDocumentId = null;
  literaturePdfHighlight = "";
  if (task) task.destroy().catch(() => {});
  $("#literaturePdfCanvasWrap").hidden = true;
  $("#literaturePdfHighlights").replaceChildren();
  $("#openLiteraturePdfExternal").removeAttribute("href");
}

function closeLiteraturePdf() {
  const dialog = $("#literaturePdfDialog");
  if (dialog.open) dialog.close();
  resetLiteraturePdfViewer();
}

async function changeLiteraturePdfPage(offset) {
  if (!literaturePdfDocument) return;
  const nextPage = Math.min(
    literaturePdfDocument.numPages,
    Math.max(1, literaturePdfPageNumber + offset)
  );
  if (nextPage === literaturePdfPageNumber) return;
  literaturePdfPageNumber = nextPage;
  await renderLiteraturePdfPage();
}

async function changeLiteraturePdfZoom(multiplier) {
  if (!literaturePdfDocument) return;
  literaturePdfFitWidth = false;
  literaturePdfScale = Math.min(3, Math.max(0.5, literaturePdfScale * multiplier));
  await renderLiteraturePdfPage();
}

async function fitLiteraturePdfWidth() {
  if (!literaturePdfDocument) return;
  literaturePdfFitWidth = true;
  await renderLiteraturePdfPage();
}

async function submitLiteratureSearch(event) {
  event.preventDefault();
  const document = selectedLiterature();
  if (!document) return;
  const submitButton = event.submitter;
  setBusy(submitButton, true, "Searching...");
  try {
    const payload = await api(
      `/api/projects/${encodeURIComponent(activeProjectId)}/literature/${encodeURIComponent(document.id)}/search?q=${encodeURIComponent($("#literatureSearchInput").value)}`
    );
    literatureSearchResults = payload.results;
    renderLiterature();
    if (!payload.results.length) showToast("No matching words were found in the extracted PDF text.");
  } catch (error) {
    showToast(error.message);
  } finally {
    setBusy(submitButton, false);
  }
}

function openLiteratureEvidenceDialog(result) {
  const document = selectedLiterature();
  if (!document) return;
  if (!document.linkedToProject) {
    showToast(`Add this Program PDF to ${state.project.name} before creating Evidence.`);
    return;
  }
  if (document.fileAvailable === false) {
    showToast(document.fileAvailabilityMessage || "Restore the original PDF before creating Evidence from this source.");
    return;
  }
  $("#literatureEvidenceForm").reset();
  $("#literatureEvidenceDocumentId").value = document.id;
  $("#literatureEvidencePage").value = result.pageNumber;
  $("#literatureEvidenceSource").textContent = `${document.title} | PDF page ${result.pageNumber}`;
  $("#literatureEvidenceQuote").value = result.quote;
  const searchFocus = compactText($("#literatureSearchInput").value, 48);
  const passageFocus = compactText(result.quote || result.context, 96);
  $("#literatureEvidenceTitle").value = compactText(
    `${document.title} | p.${result.pageNumber}${searchFocus ? ` | ${searchFocus}` : ""}${passageFocus ? ` | ${passageFocus}` : ""}`,
    240
  );
  $("#literatureEvidenceSummary").value = "";
  $("#literatureEvidenceBasis").value = "reported";
  $("#literatureEvidenceLocator").value = `${document.doi ? `DOI ${document.doi} | ` : ""}PDF p.${result.pageNumber}`;
  const now = localDateTimeValue();
  $("#literatureEvidenceObservedAt").value = now;
  $("#literatureEvidenceAvailableAt").value = now;
  $("#literatureEvidenceConfidence").value = "80";
  $("#literatureEvidenceConfidenceValue").textContent = "80%";
  $("#literatureEvidenceDialog").showModal();
  $("#literatureEvidenceTitle").focus();
}

async function submitLiteratureEvidence(event) {
  event.preventDefault();
  const submitButton = event.submitter;
  const documentId = $("#literatureEvidenceDocumentId").value;
  setBusy(submitButton, true, "Appending evidence...");
  try {
    state = await api(
      `/api/projects/${encodeURIComponent(activeProjectId)}/literature/${encodeURIComponent(documentId)}/evidence`,
      {
        method: "POST",
        body: JSON.stringify({
          pageNumber: Number($("#literatureEvidencePage").value),
          quote: $("#literatureEvidenceQuote").value,
          contextText: $("#literatureEvidenceQuote").value,
          locatorLabel: $("#literatureEvidenceLocator").value,
          title: $("#literatureEvidenceTitle").value,
          summary: $("#literatureEvidenceSummary").value,
          evidenceBasis: $("#literatureEvidenceBasis").value,
          confidence: Number($("#literatureEvidenceConfidence").value) / 100,
          observedAt: new Date($("#literatureEvidenceObservedAt").value).toISOString(),
          availableToSystemAt: new Date($("#literatureEvidenceAvailableAt").value).toISOString()
        })
      }
    );
    await Promise.all([refreshProjects(), refreshLandscape()]);
    $("#literatureEvidenceDialog").close();
    renderAll();
    showToast("The confirmed PDF passage was appended to the Evidence Ledger.");
  } catch (error) {
    showToast(error.message);
  } finally {
    setBusy(submitButton, false);
  }
}

async function changeLiteratureProjectLink(linked, button) {
  const document = selectedLiterature();
  if (!document) return;
  if (!linked && !window.confirm(
    `Remove ${document.title} from ${state.project.name}? The PDF will remain in the ${state.project.programName} Program library.`
  )) return;
  setBusy(button, true, linked ? "Adding..." : "Removing...");
  try {
    await api(
      `/api/projects/${encodeURIComponent(activeProjectId)}/literature/${encodeURIComponent(document.id)}/link`,
      { method: linked ? "POST" : "DELETE" }
    );
    await Promise.all([refreshProjects(), refreshPrograms(), refreshLiterature()]);
    renderAll();
    showToast(linked
      ? `${document.title} can now create Evidence in ${state.project.name}.`
      : `${document.title} was removed from ${state.project.name} but remains in the Program library.`);
  } catch (error) {
    showToast(error.message);
  } finally {
    setBusy(button, false);
  }
}

function openArchiveLiteratureDialog() {
  const document = selectedLiterature();
  if (!document || document.lifecycleStatus !== "active") return;
  $("#archiveLiteratureId").value = document.id;
  $("#archiveLiteratureTitle").textContent = document.title;
  $("#archiveLiteratureReferences").textContent = `${document.linkedProjectCount} Project link${document.linkedProjectCount === 1 ? "" : "s"} and ${document.evidenceReferenceCount} Evidence record${document.evidenceReferenceCount === 1 ? "" : "s"} will keep their source provenance.`;
  $("#archiveLiteratureDialog").showModal();
  $("#confirmArchiveLiteratureButton").focus();
}

async function submitLiteratureArchive(event) {
  event.preventDefault();
  await archiveLiteratureDocument(
    $("#archiveLiteratureId").value,
    event.submitter,
    "archiveLiteratureDialog",
    false
  );
}

async function archiveLiteratureDocument(documentId, submitButton, sourceDialogId, protectedDeletion) {
  const document = literatureDocuments.find((item) => item.id === documentId);
  if (!document) return;
  setBusy(submitButton, true, "Archiving...");
  try {
    await api(
      `/api/projects/${encodeURIComponent(activeProjectId)}/literature/${encodeURIComponent(documentId)}/archive`,
      { method: "POST" }
    );
    literatureLifecycleFilter = "archived";
    await Promise.all([refreshProjects(), refreshLiterature()]);
    $(`#${sourceDialogId}`).close();
    renderAll();
    showToast(protectedDeletion
      ? `${document.title} was not deleted. It was archived and is available under Literature > Archived.`
      : `${document.title} was archived without breaking its Evidence links. View it under Literature > Archived.`);
  } catch (error) {
    showToast(error.message);
  } finally {
    setBusy(submitButton, false);
  }
}

async function restoreSelectedLiterature(event) {
  const button = event.currentTarget;
  const document = selectedLiterature();
  if (!document || document.lifecycleStatus !== "archived") return;
  setBusy(button, true, "Restoring...");
  try {
    await api(
      `/api/projects/${encodeURIComponent(activeProjectId)}/literature/${encodeURIComponent(document.id)}/restore`,
      { method: "POST" }
    );
    literatureLifecycleFilter = "active";
    await Promise.all([refreshProjects(), refreshLiterature()]);
    renderAll();
    showToast(`${document.title} returned to the active library.`);
  } catch (error) {
    showToast(error.message);
  } finally {
    setBusy(button, false);
  }
}

async function reprocessSelectedLiterature(event) {
  const button = event.currentTarget;
  const document = selectedLiterature();
  if (!document) return;
  setBusy(button, true, "Retrying parsing...");
  try {
    const result = await api(
      `/api/projects/${encodeURIComponent(activeProjectId)}/literature/${encodeURIComponent(document.id)}/reprocess`,
      { method: "POST" }
    );
    literatureSearchResults = [];
    await refreshLiterature();
    renderAll();
    showToast(result.status === "ready"
      ? `${document.title} is searchable by page and keyword now.`
      : result.status === "ocr-required"
        ? `${document.title} was reprocessed but requires OCR before search.`
        : `${document.title} could not be parsed. See the document error for details.`);
  } catch (error) {
    showToast(error.message);
  } finally {
    setBusy(button, false);
  }
}

function openDeleteLiteratureDialog() {
  const document = selectedLiterature();
  if (!document) return;
  if (document.evidenceReferenceCount > 0 || document.linkedProjectCount > 0) {
    const evidenceLabel = `${document.evidenceReferenceCount} Evidence record${document.evidenceReferenceCount === 1 ? "" : "s"}`;
    const projectLabel = `${document.linkedProjectCount} Project link${document.linkedProjectCount === 1 ? "" : "s"}`;
    const archived = document.lifecycleStatus === "archived";
    $("#protectedLiteratureId").value = document.id;
    $("#protectedLiteratureTitle").textContent = document.title;
    $("#protectedLiteratureReason").textContent = `This paper was not deleted because ${projectLabel} and ${evidenceLabel} still depend on the shared Program source.`;
    $("#protectedLiteratureGuidance").textContent = document.evidenceReferenceCount > 0
      ? "Evidence references are immutable provenance. Keep the PDF available or archive it for the Program."
      : document.linkedToProject
        ? `Remove it from ${state.project.name}, then remove any other Project links before permanent deletion.`
        : "Remove the remaining Project links before permanent deletion. The PDF stays searchable while it remains in the Program library.";
    $("#keepProtectedLiteratureButton").textContent = archived ? "Keep Archived" : "Keep Active";
    $("#archiveProtectedLiteratureButton").hidden = archived;
    $("#protectedLiteratureDialog").showModal();
    (archived ? $("#keepProtectedLiteratureButton") : $("#archiveProtectedLiteratureButton")).focus();
    return;
  }
  $("#deleteLiteratureId").value = document.id;
  $("#deleteLiteratureTitle").textContent = document.title;
  $("#deleteLiteratureFilename").textContent = `${document.originalFilename} | ${document.pageCount || 0} ${document.pageCount === 1 ? "page" : "pages"}`;
  $("#deleteLiteratureConfirmation").value = "";
  $("#confirmDeleteLiteratureButton").disabled = true;
  $("#deleteLiteratureDialog").showModal();
  $("#deleteLiteratureConfirmation").focus();
}

async function submitProtectedLiteratureArchive(event) {
  event.preventDefault();
  await archiveLiteratureDocument(
    $("#protectedLiteratureId").value,
    event.submitter,
    "protectedLiteratureDialog",
    true
  );
}

function updateLiteratureDeleteConfirmation() {
  $("#confirmDeleteLiteratureButton").disabled = $("#deleteLiteratureConfirmation").value
    !== $("#deleteLiteratureTitle").textContent;
}

async function submitLiteratureDeletion(event) {
  event.preventDefault();
  const submitButton = event.submitter;
  const documentId = $("#deleteLiteratureId").value;
  const document = literatureDocuments.find((item) => item.id === documentId);
  if (!document) return;
  setBusy(submitButton, true, "Deleting PDF...");
  try {
    await api(
      `/api/projects/${encodeURIComponent(activeProjectId)}/literature/${encodeURIComponent(documentId)}`,
      {
        method: "DELETE",
        body: JSON.stringify({ confirmationTitle: $("#deleteLiteratureConfirmation").value })
      }
    );
    selectedLiteratureId = null;
    literatureSearchResults = [];
    await Promise.all([refreshProjects(), refreshLiterature()]);
    $("#deleteLiteratureDialog").close();
    renderAll();
    showToast(`${document.title} and its local PDF were permanently deleted.`);
  } catch (error) {
    showToast(error.message);
  } finally {
    setBusy(submitButton, false);
  }
}

function handleLiteratureLifecycleFilter(event) {
  const button = event.target.closest("[data-literature-filter]");
  if (!button) return;
  literatureLifecycleFilter = button.dataset.literatureFilter;
  literatureSearchResults = [];
  closeLiteraturePdf();
  renderLiterature();
}

function handleLiteratureDocumentClick(event) {
  const button = event.target.closest("[data-literature-id]");
  if (!button) return;
  selectedLiteratureId = button.dataset.literatureId;
  literatureSearchResults = [];
  $("#literatureSearchInput").value = "";
  closeLiteraturePdf();
  renderLiterature();
}

function handleLiteratureResultClick(event) {
  const button = event.target.closest("[data-literature-result-action]");
  if (!button) return;
  const result = literatureSearchResults[Number(button.dataset.resultIndex)];
  if (!result) return;
  if (button.dataset.literatureResultAction === "page") {
    openLiteraturePdf(result.pageNumber, $("#literatureSearchInput").value);
  }
  if (button.dataset.literatureResultAction === "evidence") openLiteratureEvidenceDialog(result);
}

function reactionComponentRow(component = "reagent") {
  const values = typeof component === "string" ? { role: component } : component;
  const role = values.role || "reagent";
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
  row.querySelector(".component-name").value = values.name || "";
  row.querySelector(".component-smiles").value = values.smiles || "";
  row.querySelector(".component-amount").value = values.amountValue ?? "";
  row.querySelector(".component-unit").value = values.amountUnit || "";
  row.querySelector(".component-equivalents").value = values.equivalents ?? "";
  updateComponentRequirements(row);
  return row;
}

function updateComponentRequirements(row) {
  const structural = ["reactant", "product"].includes(row.querySelector(".component-role").value);
  const smiles = row.querySelector(".component-smiles");
  smiles.required = structural;
  smiles.placeholder = structural ? "Required SMILES" : "Optional SMILES";
}

function appendReactionComponent(component, containerSelector = "#reactionComponentRows") {
  $(containerSelector).append(reactionComponentRow(component));
}

function collectReactionComponents(containerSelector) {
  return $$(`${containerSelector} .reaction-component-row`).map((row) => ({
    role: row.querySelector(".component-role").value,
    name: row.querySelector(".component-name").value,
    smiles: row.querySelector(".component-smiles").value,
    amountValue: row.querySelector(".component-amount").value,
    amountUnit: row.querySelector(".component-unit").value,
    equivalents: row.querySelector(".component-equivalents").value
  }));
}

function openReactionDialog(reaction = null) {
  if (!state.evidence.length) {
    showToast("Add source evidence before recording a reaction.");
    location.hash = "#evidence";
    return;
  }
  $("#reactionForm").reset();
  $("#reactionId").value = reaction?.id || "";
  $("#reactionSourceEvidence").innerHTML = [...state.evidence].reverse().map((evidence) => `
    <option value="${escapeHtml(evidence.id)}">${escapeHtml(evidenceChoiceLabel(evidence))}</option>
  `).join("");
  $("#reactionDialogEyebrow").textContent = reaction
    ? "Traceable correction"
    : "Traceable structured record";
  $("#reactionDialogTitle").textContent = reaction ? "Edit Reaction" : "Record Reaction";
  $("#reactionDialogDescription").textContent = reaction
    ? "Save the corrected record. The change will be documented in Research Replay."
    : "RDKit validates structures and derives canonical encodings for later modeling.";
  $("#saveReactionButton").textContent = reaction ? "Save Changes" : "Record Reaction";
  $("#reactionTitle").value = reaction?.title || "";
  $("#reactionSourceEvidence").value = reaction?.sourceEvidenceId || $("#reactionSourceEvidence").value;
  $("#reactionOutcome").value = reaction?.outcome || "unknown";
  $("#reactionTemperature").value = reaction?.temperatureC ?? "";
  $("#reactionDuration").value = reaction?.durationHours ?? "";
  $("#reactionYield").value = reaction?.yieldPercent ?? "";
  $("#reactionSelectivity").value = reaction?.selectivityPercent ?? "";
  $("#reactionObservedAt").value = localDateTimeValue(
    reaction ? new Date(reaction.observedAt) : new Date()
  );
  $("#reactionAvailableAt").value = localDateTimeValue(
    reaction ? new Date(reaction.availableToSystemAt) : new Date()
  );
  $("#reactionNotes").value = reaction?.notes || "";
  $("#reactionComponentRows").replaceChildren();
  if (reaction) {
    reaction.components.forEach((component) => appendReactionComponent(component));
  } else {
    appendReactionComponent("reactant");
    appendReactionComponent("product");
  }
  $("#reactionDialog").showModal();
  $("#reactionTitle").focus();
}

function handleReactionListAction(event) {
  const button = event.target.closest("[data-edit-reaction-id]");
  if (!button) return;
  const reaction = state.reactions.find((item) => item.id === button.dataset.editReactionId);
  if (reaction) openReactionDialog(reaction);
}

function optionalNumericInput(selector) {
  const value = $(selector).value;
  return value === "" ? null : Number(value);
}

async function submitReaction(event) {
  event.preventDefault();
  const submitButton = event.submitter;
  const reactionId = $("#reactionId").value;
  const editing = Boolean(reactionId);
  const existingReactionIds = new Set(state.reactions.map((reaction) => reaction.id));
  const components = collectReactionComponents("#reactionComponentRows");
  const payload = {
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
  };
  setBusy(submitButton, true, editing ? "Saving changes..." : "Recording reaction...");
  try {
    const endpoint = editing
      ? `/api/projects/${encodeURIComponent(activeProjectId)}/reactions/${encodeURIComponent(reactionId)}`
      : `/api/projects/${encodeURIComponent(activeProjectId)}/reactions`;
    state = await api(endpoint, {
      method: editing ? "PATCH" : "POST",
      body: JSON.stringify(payload)
    });
    modelingDatasetPreview = null;
    await refreshProjects();
    $("#reactionDialog").close();
    renderAll();
    const savedReaction = editing
      ? state.reactions.find((reaction) => reaction.supersedesReactionId === reactionId)
      : state.reactions.find((reaction) => !existingReactionIds.has(reaction.id));
    if (editing) {
      showToast(savedReaction?.encodingStatus === "validated"
        ? "Reaction updated. The changes were added to Research Replay."
        : "Reaction updated with an encoding issue. The changes were added to Research Replay.");
    } else {
      showToast(savedReaction?.encodingStatus === "validated"
        ? "The reaction was recorded and its structures were validated with RDKit."
        : "The reaction was recorded with an encoding issue. Use Edit to correct it.");
    }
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

async function encodeExistingReactions(event) {
  const button = event.currentTarget;
  setBusy(button, true, "Encoding...");
  try {
    state = await api(`/api/projects/${encodeURIComponent(activeProjectId)}/reactions/encode`, {
      method: "POST"
    });
    modelingDatasetPreview = null;
    renderAll();
    const issueCount = state.reactions.filter((reaction) => reaction.encodingStatus === "invalid").length;
    showToast(issueCount
      ? `Encoding completed. ${issueCount} reaction record${issueCount === 1 ? " has" : "s have"} an issue; use Edit to correct the input.`
      : "Existing reaction structures were encoded with RDKit.");
  } catch (error) {
    showToast(error.message);
  } finally {
    setBusy(button, false);
    renderReactions();
  }
}

async function refreshModelingDatasets() {
  if (!activeProjectId) {
    resetModelingDatasetState();
    return;
  }
  const [payload, runPayload] = await Promise.all([
    api(`/api/projects/${encodeURIComponent(activeProjectId)}/modeling-datasets`),
    api(`/api/projects/${encodeURIComponent(activeProjectId)}/baseline-model-runs`)
  ]);
  modelingDatasetSnapshots = payload.snapshots || [];
  baselineModelRuns = runPayload.runs || [];
  if (selectedModelingDatasetSnapshot
    && !modelingDatasetSnapshots.some((snapshot) => snapshot.id === selectedModelingDatasetSnapshot.id)) {
    selectedModelingDatasetSnapshot = null;
  }
  if (selectedBaselineModelRun
    && !baselineModelRuns.some((run) => run.id === selectedBaselineModelRun.id)) {
    selectedBaselineModelRun = null;
  }
}

function invalidateModelingDatasetPreview() {
  if (!modelingDatasetPreview) return;
  modelingDatasetPreview = null;
  renderModelingDatasets();
}

async function submitModelingDatasetPreview(event) {
  event.preventDefault();
  const button = event.submitter || $("#previewModelingDatasetButton");
  setBusy(button, true, "Reviewing rows...");
  try {
    modelingDatasetPreview = await api(
      `/api/projects/${encodeURIComponent(activeProjectId)}/modeling-datasets/preview`,
      {
        method: "POST",
        body: JSON.stringify(modelingDatasetConfiguration())
      }
    );
    selectedModelingDatasetSnapshot = null;
    renderModelingDatasets();
    showToast(modelingDatasetPreview.metrics.includedCount
      ? `${modelingDatasetPreview.metrics.includedCount} eligible row${modelingDatasetPreview.metrics.includedCount === 1 ? "" : "s"} ready for researcher review.`
      : "No rows are eligible. Review the exclusion reasons in the preview.");
  } catch (error) {
    showToast(error.message);
  } finally {
    setBusy(button, false);
  }
}

async function freezeModelingDataset(event) {
  if (!$("#modelingDatasetForm").reportValidity() || !modelingDatasetPreview) return;
  const confirmed = window.confirm(
    `Freeze ${modelingDatasetPreview.metrics.includedCount} eligible row${modelingDatasetPreview.metrics.includedCount === 1 ? "" : "s"} as an immutable modeling snapshot?`
  );
  if (!confirmed) return;
  const button = event.currentTarget;
  setBusy(button, true, "Freezing snapshot...");
  try {
    const payload = await api(
      `/api/projects/${encodeURIComponent(activeProjectId)}/modeling-datasets`,
      {
        method: "POST",
        body: JSON.stringify({
          name: $("#modelingDatasetName").value,
          ...modelingDatasetConfiguration(),
          previewHash: modelingDatasetPreview.previewHash,
          confirmed: true
        })
      }
    );
    selectedModelingDatasetSnapshot = payload.snapshot;
    modelingDatasetPreview = null;
    await refreshModelingDatasets();
    state = await api(projectApi("/api/state"));
    renderAll();
    showToast("The immutable modeling dataset snapshot was recorded in PostgreSQL and Research Replay.");
  } catch (error) {
    showToast(error.message);
  } finally {
    setBusy(button, false);
  }
}

async function handleModelingDatasetAction(event) {
  const button = event.target.closest("[data-modeling-action]");
  if (!button) return;
  const snapshotId = button.dataset.snapshotId;
  if (button.dataset.modelingAction === "export") {
    const link = document.createElement("a");
    link.href = `/api/projects/${encodeURIComponent(activeProjectId)}/modeling-datasets/${encodeURIComponent(snapshotId)}/export.csv`;
    link.download = "";
    document.body.append(link);
    link.click();
    link.remove();
    return;
  }
  const revealPreview = () => {
    requestAnimationFrame(() => {
      $("#modelingDatasetPreviewPanel").scrollIntoView({ behavior: "smooth", block: "start" });
    });
  };
  if (selectedModelingDatasetSnapshot?.id === snapshotId) {
    revealPreview();
    showToast("This frozen snapshot is already displayed in Current Preview.");
    return;
  }
  setBusy(button, true, "Loading...");
  try {
    const payload = await api(
      `/api/projects/${encodeURIComponent(activeProjectId)}/modeling-datasets/${encodeURIComponent(snapshotId)}`
    );
    selectedModelingDatasetSnapshot = payload.snapshot;
    modelingDatasetPreview = null;
    renderModelingDatasets();
    revealPreview();
    showToast("Frozen snapshot loaded in Current Preview.");
  } catch (error) {
    showToast(error.message);
  } finally {
    if (button.isConnected) setBusy(button, false);
  }
}

async function submitBaselineModelReadiness(event) {
  event.preventDefault();
  const snapshotId = $("#baselineModelSnapshot").value;
  if (!snapshotId) return;
  const button = event.submitter || $("#checkBaselineReadinessButton");
  setBusy(button, true, "Checking...");
  try {
    const payload = await api(
      `/api/projects/${encodeURIComponent(activeProjectId)}/modeling-datasets/${encodeURIComponent(snapshotId)}/baseline-readiness`
    );
    baselineModelReadiness = payload.readiness;
    selectedBaselineModelRun = null;
    renderBaselineModelRuns();
    showToast(baselineModelReadiness.ready
      ? "This immutable snapshot is ready for Baseline ML V1."
      : `Training is blocked by ${baselineModelReadiness.blockers.length} readiness check${baselineModelReadiness.blockers.length === 1 ? "" : "s"}.`);
  } catch (error) {
    showToast(error.message);
  } finally {
    setBusy(button, false);
  }
}

async function trainBaselineModelRun(event) {
  if (!$("#baselineModelRunForm").reportValidity() || !baselineModelReadiness?.ready) return;
  const snapshot = modelingDatasetSnapshots.find(
    (item) => item.id === $("#baselineModelSnapshot").value
  );
  const confirmed = window.confirm(
    `Train ${baselineAlgorithmLabel(baselineModelReadiness.algorithm)} only on immutable snapshot "${snapshot?.name || baselineModelReadiness.snapshotName}" and preserve the complete evaluation as an immutable Model Run?`
  );
  if (!confirmed) return;
  const button = event.currentTarget;
  setBusy(button, true, "Training baseline...");
  try {
    const payload = await api(
      `/api/projects/${encodeURIComponent(activeProjectId)}/baseline-model-runs`,
      {
        method: "POST",
        body: JSON.stringify({
          name: $("#baselineModelRunName").value,
          snapshotId: $("#baselineModelSnapshot").value,
          algorithm: baselineModelReadiness.algorithm,
          regularization: Number($("#baselineModelRegularization").value),
          randomSeed: Number($("#baselineModelSeed").value),
          confirmed: true
        })
      }
    );
    selectedBaselineModelRun = payload.run;
    await refreshModelingDatasets();
    state = await api(projectApi("/api/state"));
    renderAll();
    showToast("The baseline model run, held-out evaluation, artifact, and predictions were recorded in PostgreSQL and Research Replay.");
  } catch (error) {
    if (error.details?.checks) baselineModelReadiness = error.details;
    renderBaselineModelRuns();
    showToast(error.message);
  } finally {
    setBusy(button, false);
  }
}

function handleBaselineSnapshotChange() {
  baselineModelReadiness = null;
  selectedBaselineModelRun = null;
  const snapshot = modelingDatasetSnapshots.find(
    (item) => item.id === $("#baselineModelSnapshot").value
  );
  const date = new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(new Date());
  if (snapshot) {
    $("#baselineModelRunName").value = `${state.project.name} ${snapshot.target === "outcome" ? "outcome" : "yield"} baseline ${date}`;
  }
  renderBaselineModelRuns();
}

async function handleBaselineModelRunAction(event) {
  const button = event.target.closest("[data-baseline-action]");
  if (!button) return;
  setBusy(button, true, "Loading run...");
  try {
    const payload = await api(
      `/api/projects/${encodeURIComponent(activeProjectId)}/baseline-model-runs/${encodeURIComponent(button.dataset.runId)}`
    );
    selectedBaselineModelRun = payload.run;
    baselineModelReadiness = payload.run.readiness;
    $("#baselineModelSnapshot").value = payload.run.snapshotId;
    renderBaselineModelRuns();
  } catch (error) {
    showToast(error.message);
  } finally {
    setBusy(button, false);
  }
}

function openHypothesisDialog(hypothesis = null) {
  $("#hypothesisForm").reset();
  $("#hypothesisId").value = hypothesis?.id || "";
  $("#hypothesisTitle").value = hypothesis?.title || "";
  $("#hypothesisStatement").value = hypothesis?.statement || "";
  $("#hypothesisStatus").value = hypothesis?.status || "active";
  const confidence = hypothesis?.confidence == null ? null : Math.round(hypothesis.confidence * 100);
  $("#hypothesisConfidence").type = 'number';
  $("#hypothesisConfidence").placeholder = 'Not assessed';
  $("#hypothesisConfidence").value = confidence == null ? '' : String(confidence);
  $("#hypothesisConfidenceValue").textContent = confidence == null ? 'Not assessed' : `${confidence}% (uncalibrated)`;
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
        confidence: $("#hypothesisConfidence").value.trim() === '' ? null : Number($("#hypothesisConfidence").value) / 100,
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
  if (!state.evidence.length) {
    showToast("Add evidence to the project before linking it to a hypothesis.");
    return;
  }
  const linkedRelationships = new Map([
    ...(hypothesis.supportingEvidence || []).map((evidenceId) => [evidenceId, "Supporting"]),
    ...(hypothesis.opposingEvidence || []).map((evidenceId) => [evidenceId, "Opposing"])
  ]);
  const availableEvidence = state.evidence.filter((item) => !linkedRelationships.has(item.id));
  const linkedEvidence = state.evidence.filter((item) => linkedRelationships.has(item.id));
  $("#hypothesisEvidenceForm").reset();
  $("#hypothesisEvidenceHypothesisId").value = hypothesis.id;
  $("#hypothesisEvidenceName").textContent = hypothesis.title;
  $("#hypothesisEvidenceId").innerHTML = [
    availableEvidence.length ? `
      <optgroup label="Available Evidence">
        ${availableEvidence.map((item) => `
          <option value="${escapeHtml(item.id)}">${escapeHtml(evidenceChoiceLabel(item))}</option>
        `).join("")}
      </optgroup>` : "",
    linkedEvidence.length ? `
      <optgroup label="Already linked to this Hypothesis">
        ${linkedEvidence.map((item) => `
          <option value="${escapeHtml(item.id)}" disabled>${escapeHtml(evidenceChoiceLabel(item))} | Linked: ${escapeHtml(linkedRelationships.get(item.id))}</option>
        `).join("")}
      </optgroup>` : ""
  ].join("");
  const allLinked = availableEvidence.length === 0;
  $("#hypothesisEvidenceId").disabled = allLinked;
  $("#hypothesisEvidenceRelationship").disabled = allLinked;
  $("#hypothesisEvidenceRationale").disabled = allLinked;
  $("#appendHypothesisEvidenceButton").disabled = allLinked;
  $("#hypothesisEvidenceStatus").textContent = allLinked
    ? "Every Evidence record is already linked. Existing relationships are shown below as read-only options."
    : `${availableEvidence.length} available | ${linkedEvidence.length} already linked`;
  $("#hypothesisEvidenceDialog").showModal();
  (allLinked ? $("#hypothesisEvidenceStatus") : $("#hypothesisEvidenceId")).focus();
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
        <span>${version.confidence == null ? 'Not assessed' : `${Math.round(version.confidence * 100)}% (uncalibrated)`}</span>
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

function openLandscapeClaimDialog(claim = null) {
  if (!claim && !programLandscape.availableEvidence.length) {
    showToast("Record private Project Evidence in this Program before adding a Landscape claim.");
    return;
  }
  $("#landscapeClaimForm").reset();
  $("#landscapeClaimId").value = claim?.id || "";
  $("#landscapeClaimType").value = claim?.claimType || "theme";
  $("#landscapeClaimType").disabled = Boolean(claim?.opportunityCount);
  $("#landscapeClaimTitle").value = claim?.title || "";
  $("#landscapeClaimStatement").value = claim?.statement || "";
  $("#landscapeClaimDialogTitle").textContent = claim ? "Edit Landscape Claim" : "Add Landscape Claim";
  $("#landscapeClaimDialogDescription").textContent = claim
    ? `Saving creates version ${claim.currentVersion + 1}. Evidence relationships remain unchanged and the edit will appear in Research Replay.`
    : "Every claim must identify supporting or opposing Evidence already recorded in this Program.";
  $("#saveLandscapeClaimButton").textContent = claim ? "Save Claim Changes" : "Append Claim";
  const evidenceFields = [
    $("#landscapeEvidenceRelationshipField"),
    $("#landscapeEvidenceField"),
    $("#landscapeEvidenceRationaleField")
  ];
  evidenceFields.forEach((field) => { field.hidden = Boolean(claim); });
  $("#landscapeEvidenceRelationship").disabled = Boolean(claim);
  $("#landscapeEvidenceId").disabled = Boolean(claim);
  $("#landscapeEvidenceRationale").disabled = Boolean(claim);
  $("#landscapeEvidenceRationale").required = !claim;
  $("#landscapeClaimChangeReasonField").hidden = !claim;
  $("#landscapeClaimChangeReason").required = Boolean(claim);
  $("#landscapeEvidenceId").innerHTML = claim ? "" : programLandscape.availableEvidence.map((evidence) => `
    <option value="${escapeHtml(evidence.id)}">${escapeHtml(evidenceChoiceLabel(evidence))} | Project ${escapeHtml(evidence.projectName)}</option>
  `).join("");
  $("#landscapeClaimDialog").showModal();
  (claim ? $("#landscapeClaimTitle") : $("#landscapeClaimType")).focus();
}

async function submitLandscapeClaim(event) {
  event.preventDefault();
  const submitButton = event.submitter;
  const claimId = $("#landscapeClaimId").value;
  setBusy(submitButton, true, claimId ? "Saving changes..." : "Appending claim...");
  try {
    const payload = claimId ? {
      claimType: $("#landscapeClaimType").value,
      title: $("#landscapeClaimTitle").value,
      statement: $("#landscapeClaimStatement").value,
      changeReason: $("#landscapeClaimChangeReason").value
    } : {
      claimType: $("#landscapeClaimType").value,
      title: $("#landscapeClaimTitle").value,
      statement: $("#landscapeClaimStatement").value,
      evidenceLinks: [{
        evidenceId: $("#landscapeEvidenceId").value,
        relationship: $("#landscapeEvidenceRelationship").value,
        rationale: $("#landscapeEvidenceRationale").value
      }]
    };
    programLandscape = await api(
      `/api/programs/${encodeURIComponent(activeProgramId)}/landscape/claims${claimId ? `/${encodeURIComponent(claimId)}` : ""}`,
      {
        method: claimId ? "PATCH" : "POST",
        body: JSON.stringify(payload)
      }
    );
    $("#landscapeClaimDialog").close();
    await refreshPrograms();
    if (activeProjectId) state = await api(projectApi("/api/state"));
    renderLandscape();
    if (state) {
      renderCycleOptions();
      renderTimeline();
    }
    showToast(claimId
      ? "The Claim was updated and the change was added to Research Replay."
      : "The Evidence-grounded claim was added to the Program Landscape.");
  } catch (error) {
    showToast(error.message);
  } finally {
    setBusy(submitButton, false);
  }
}

function openOpportunityDialog(claim, opportunity = null) {
  $("#opportunityForm").reset();
  $("#opportunityId").value = opportunity?.id || "";
  $("#opportunitySourceClaimId").value = claim.id;
  $("#opportunitySourceClaim").textContent = `Source gap at creation: ${opportunity?.sourceClaimTitle || claim.title}`;
  $("#opportunityTitle").value = opportunity?.title || "";
  $("#opportunityResearchQuestion").value = opportunity?.researchQuestion || "";
  $("#opportunityRationale").value = opportunity?.rationale || "";
  $("#opportunityDialogTitle").textContent = opportunity ? "Edit Opportunity" : "Create Opportunity";
  $("#opportunityChangeReasonField").hidden = !opportunity;
  $("#opportunityChangeReason").required = Boolean(opportunity);
  $("#saveOpportunityButton").textContent = opportunity ? "Save Opportunity Changes" : "Add Draft Opportunity";
  if (opportunity?.status === "under-review") {
    $("#opportunitySourceClaim").textContent += " | Saving changes returns this Opportunity to Draft.";
  }
  $("#opportunityDialog").showModal();
  $("#opportunityTitle").focus();
}

async function submitOpportunity(event) {
  event.preventDefault();
  const submitButton = event.submitter;
  const opportunityId = $("#opportunityId").value;
  setBusy(submitButton, true, opportunityId ? "Saving changes..." : "Adding draft...");
  try {
    programLandscape = await api(
      `/api/programs/${encodeURIComponent(activeProgramId)}/opportunities${opportunityId ? `/${encodeURIComponent(opportunityId)}` : ""}`,
      {
        method: opportunityId ? "PATCH" : "POST",
        body: JSON.stringify({
          sourceClaimId: $("#opportunitySourceClaimId").value,
          title: $("#opportunityTitle").value,
          researchQuestion: $("#opportunityResearchQuestion").value,
          rationale: $("#opportunityRationale").value,
          changeReason: $("#opportunityChangeReason").value
        })
      }
    );
    $("#opportunityDialog").close();
    await refreshPrograms();
    if (activeProjectId) state = await api(projectApi("/api/state"));
    renderLandscape();
    if (state) {
      renderCycleOptions();
      renderTimeline();
    }
    showToast(opportunityId
      ? "The Opportunity was updated and the change was added to Research Replay."
      : "A draft Opportunity was added for researcher review.");
  } catch (error) {
    showToast(error.message);
  } finally {
    setBusy(submitButton, false);
  }
}

function openOpportunityPromotionDialog(opportunity) {
  $("#opportunityPromotionForm").reset();
  $("#promotionOpportunityId").value = opportunity.id;
  $("#promotionOpportunityTitle").textContent = opportunity.title;
  $("#promotionProjectName").value = opportunity.title;
  $("#promotionProjectObjective").value = opportunity.researchQuestion;
  $("#opportunityPromotionDialog").showModal();
  $("#promotionProjectName").focus();
}

async function submitOpportunityPromotion(event) {
  event.preventDefault();
  const submitButton = event.submitter;
  const opportunityId = $("#promotionOpportunityId").value;
  setBusy(submitButton, true, "Creating project...");
  try {
    const payload = await api(
      `/api/programs/${encodeURIComponent(activeProgramId)}/opportunities/${encodeURIComponent(opportunityId)}/promote`,
      {
        method: "POST",
        body: JSON.stringify({
          confirmationTitle: $("#promotionConfirmationTitle").value,
          name: $("#promotionProjectName").value,
          objective: $("#promotionProjectObjective").value,
          constraints: lines($("#promotionProjectConstraints").value),
          successCriteria: lines($("#promotionProjectSuccess").value),
          budgetNotes: $("#promotionProjectBudget").value,
          safetyConstraints: lines($("#promotionProjectSafety").value),
          stopConditions: lines($("#promotionProjectStop").value)
        })
      }
    );
    programLandscape = payload.landscape;
    $("#opportunityPromotionDialog").close();
    await refreshProjects();
    await refreshPrograms();
    await loadProject(payload.project.id);
    location.hash = "#overview";
    showToast("The prioritized Opportunity created a Project with an immutable origin snapshot.");
  } catch (error) {
    showToast(error.message);
  } finally {
    setBusy(submitButton, false);
  }
}

async function refreshProgramMutationViews() {
  await refreshPrograms();
  if (activeProjectId) state = await api(projectApi("/api/state"));
  renderLandscape();
  if (state) {
    renderCycleOptions();
    renderTimeline();
  }
}

async function handleLandscapeAction(event) {
  const button = event.target.closest("[data-landscape-action]");
  if (!button) return;
  const claim = programLandscape.claims.find((item) => item.id === button.dataset.claimId);
  if (!claim) return;
  const action = button.dataset.landscapeAction;
  if (action === "opportunity") {
    openOpportunityDialog(claim);
    return;
  }
  if (action === "edit") {
    openLandscapeClaimDialog(claim);
    return;
  }
  if (action === "delete" && !window.confirm(`Delete "${claim.title}"? This is permanent and is only allowed because no downstream research record depends on it.`)) {
    return;
  }
  if (action === "retire" && !window.confirm(`Retire "${claim.title}"? Its Evidence and downstream references will remain available.`)) {
    return;
  }
  if (!["delete", "retire"].includes(action)) return;
  setBusy(button, true, action === "delete" ? "Deleting..." : "Retiring...");
  try {
    const suffix = action === "retire" ? "/retire" : "";
    programLandscape = await api(
      `/api/programs/${encodeURIComponent(activeProgramId)}/landscape/claims/${encodeURIComponent(claim.id)}${suffix}`,
      { method: action === "delete" ? "DELETE" : "POST" }
    );
    await refreshProgramMutationViews();
    showToast(action === "delete"
      ? "The unused Claim was deleted. The deletion remains in Research Replay."
      : "The Claim was retired and its research references were preserved.");
  } catch (error) {
    showToast(error.message);
    setBusy(button, false);
  }
}

async function handleOpportunityAction(event) {
  const button = event.target.closest("[data-opportunity-action]");
  if (!button) return;
  const opportunity = programLandscape.opportunities.find(
    (item) => item.id === button.dataset.opportunityId
  );
  if (!opportunity) return;
  const action = button.dataset.opportunityAction;
  if (action === "edit") {
    const sourceClaim = programLandscape.claims.find((claim) => claim.id === opportunity.sourceClaimId) || {
      id: opportunity.sourceClaimId,
      title: opportunity.sourceClaimTitle
    };
    openOpportunityDialog(sourceClaim, opportunity);
    return;
  }
  if (action === "delete") {
    if (!window.confirm(`Delete Draft Opportunity "${opportunity.title}"? This is permanent.`)) return;
    setBusy(button, true, "Deleting...");
    try {
      programLandscape = await api(
        `/api/programs/${encodeURIComponent(activeProgramId)}/opportunities/${encodeURIComponent(opportunity.id)}`,
        { method: "DELETE" }
      );
      await refreshProgramMutationViews();
      showToast("The Draft Opportunity was deleted. The deletion remains in Research Replay.");
    } catch (error) {
      showToast(error.message);
      setBusy(button, false);
    }
    return;
  }
  if (action === "promote") {
    openOpportunityPromotionDialog(opportunity);
    return;
  }
  if (action === "open-project") {
    try {
      const promotedProject = projects.find((project) => project.id === opportunity.promotedProjectId);
      if (promotedProject?.status === "archived") {
        location.hash = "#projects";
        showToast(`${promotedProject.name} is archived. Restore it from Projects before reopening it.`);
      } else {
        await loadProject(opportunity.promotedProjectId);
        location.hash = "#overview";
      }
    } catch (error) {
      showToast(error.message);
    }
    return;
  }
  const nextStatus = action === "review"
    ? "under-review"
    : action === "prioritize"
      ? "prioritized"
      : action === "close"
        ? "closed"
        : null;
  if (!nextStatus) return;
  if (nextStatus === "closed" && !window.confirm(`Close ${opportunity.title}? This status is final in V1.`)) {
    return;
  }
  setBusy(button, true, nextStatus === "closed" ? "Closing..." : "Updating...");
  try {
    programLandscape = await api(
      `/api/programs/${encodeURIComponent(activeProgramId)}/opportunities/${encodeURIComponent(opportunity.id)}/status`,
      {
        method: "POST",
        body: JSON.stringify({
          status: nextStatus,
          note: nextStatus === "under-review"
            ? "Researcher submitted the Opportunity for review."
            : nextStatus === "prioritized"
              ? "Researcher confirmed this Opportunity as a priority."
              : "Researcher closed the Opportunity."
        })
      }
    );
    await refreshProgramMutationViews();
    showToast(`${opportunity.title} is now ${opportunityStatuses[nextStatus]}.`);
  } catch (error) {
    showToast(error.message);
    setBusy(button, false);
  }
}

function setupNavigation() {
  const sections = $$(".workspace-view[id]");
  const links = $$(".nav-link");
  const activateView = () => {
    const requestedId = (location.hash || "#overview").slice(1);
    const requestedTarget = sections.find((section) => section.id === requestedId) || $("#overview");
    const requiresProject = !["programs", "projects", "landscape"].includes(requestedTarget.id);
    const target = requiresProject && workspaceContextReady && !activeProjectId
      ? $("#projects")
      : requestedTarget;
    const targetHash = `#${target.id}`;
    if (target !== requestedTarget) history.replaceState(null, "", targetHash);
    sections.forEach((section) => section.classList.toggle("active-view", section === target));
    links.forEach((link) => link.classList.toggle("active", link.getAttribute("href") === targetHash));
    const activeLink = links.find((link) => link.getAttribute("href") === targetHash);
    const label = activeLink?.dataset.viewLabel
      || activeLink?.textContent.replace(/^\d+\s*/, "").trim()
      || "Command Center";
    $("#activeModuleLabel").textContent = label.toUpperCase();
    renderContextHeader();
    target.scrollTop = 0;
    persistWorkspaceContext(target.id);
    if (workspaceContextReady && target.id === "landscape") {
      refreshLandscape().catch((error) => showToast(error.message));
    }
  };

  links.forEach((link) => link.addEventListener("click", (event) => {
    if (link.dataset.requiresProject === "true" && !activeProjectId) {
      event.preventDefault();
      location.hash = "#projects";
      showToast("Select or create an active Project in this Program first.");
    }
  }));
  window.addEventListener("hashchange", activateView);
  activateView();
  return activateView;
}

async function init() {
  const savedWorkspaceContext = readWorkspaceContext();
  if (!location.hash && savedWorkspaceContext.viewId && document.getElementById(savedWorkspaceContext.viewId)) {
    history.replaceState(null, "", `#${savedWorkspaceContext.viewId}`);
  }
  resetModelingDatasetState({ resetForm: true });
  $("#generateButton").addEventListener("click", generateCandidates);
  $("#generateButtonSecondary").addEventListener("click", generateCandidates);
  $("#resetButton").addEventListener("click", resetSandbox);
  $("#settingsButton").addEventListener("click", openSettingsDialog);
  $("#textSizeControl").addEventListener("click", handleTextSizeChange);
  $("#checkLiteratureStorageButton").addEventListener("click", checkLiteratureStorage);
  $("#copyLiteraturePathButton").addEventListener("click", copyLiteraturePath);
  $("#openLiteratureFolderButton").addEventListener("click", openLiteratureFolder);
  $("#cycleFilter").addEventListener("change", renderTimeline);
  $("#resultForm").addEventListener("submit", submitResult);
  $("#projectForm").addEventListener("submit", submitProject);
  $("#programForm").addEventListener("submit", submitProgram);
  $("#landscapeClaimForm").addEventListener("submit", submitLandscapeClaim);
  $("#opportunityForm").addEventListener("submit", submitOpportunity);
  $("#opportunityPromotionForm").addEventListener("submit", submitOpportunityPromotion);
  $("#deleteProgramForm").addEventListener("submit", submitProgramDeletion);
  $("#evidenceForm").addEventListener("submit", submitEvidence);
  $("#deleteEvidenceForm").addEventListener("submit", submitEvidenceDeletion);
  $("#hypothesisForm").addEventListener("submit", submitHypothesis);
  $("#hypothesisEvidenceForm").addEventListener("submit", submitHypothesisEvidence);
  $("#reactionForm").addEventListener("submit", submitReaction);
  $("#modelingDatasetForm").addEventListener("submit", submitModelingDatasetPreview);
  $("#baselineModelRunForm").addEventListener("submit", submitBaselineModelReadiness);
  $("#trainBaselineModelButton").addEventListener("click", trainBaselineModelRun);
  $("#baselineModelSnapshot").addEventListener("change", handleBaselineSnapshotChange);
  $("#literatureUploadForm").addEventListener("submit", submitLiteratureUpload);
  $("#literatureSearchForm").addEventListener("submit", submitLiteratureSearch);
  $("#literatureEvidenceForm").addEventListener("submit", submitLiteratureEvidence);
  $("#archiveLiteratureForm").addEventListener("submit", submitLiteratureArchive);
  $("#deleteLiteratureForm").addEventListener("submit", submitLiteratureDeletion);
  $("#protectedLiteratureForm").addEventListener("submit", submitProtectedLiteratureArchive);
  $("#deleteProjectForm").addEventListener("submit", submitProjectDeletion);
  $("#projectRelationForm").addEventListener("submit", submitProjectRelation);
  $("#endProjectRelationForm").addEventListener("submit", submitEndProjectRelation);
  $("#knowledgeReturnForm").addEventListener("submit", submitKnowledgeReturn);
  $("#projectSelector").addEventListener("change", switchProject);
  $("#globalProgramSelector").addEventListener("change", switchProgram);
  $("#programSelector").addEventListener("change", switchProgram);
  $("#newProjectButton").addEventListener("click", openProjectDialog);
  $("#newProjectManagerButton").addEventListener("click", openProjectDialog);
  $("#newProgramButton").addEventListener("click", openProgramDialog);
  $("#newProgramManagerButton").addEventListener("click", openProgramDialog);
  $("#connectProjectButton").addEventListener("click", openProjectRelationDialog);
  $("#returnKnowledgeButton").addEventListener("click", openKnowledgeReturnDialog);
  $("#addLandscapeClaimButton").addEventListener("click", () => openLandscapeClaimDialog());
  $("#addEvidenceButton").addEventListener("click", openEvidenceDialog);
  $("#addHypothesisButton").addEventListener("click", () => openHypothesisDialog());
  $("#addReactionButton").addEventListener("click", () => openReactionDialog());
  $("#reactionList").addEventListener("click", handleReactionListAction);
  $("#uploadLiteratureButton").addEventListener("click", openLiteratureUploadDialog);
  $("#openLiteraturePdfButton").addEventListener("click", () => openLiteraturePdf(1));
  $("#reprocessLiteratureButton").addEventListener("click", reprocessSelectedLiterature);
  $("#literaturePdfPreviousButton").addEventListener("click", () => {
    changeLiteraturePdfPage(-1).catch((error) => showToast(error.message));
  });
  $("#literaturePdfNextButton").addEventListener("click", () => {
    changeLiteraturePdfPage(1).catch((error) => showToast(error.message));
  });
  $("#literaturePdfZoomOutButton").addEventListener("click", () => {
    changeLiteraturePdfZoom(0.85).catch((error) => showToast(error.message));
  });
  $("#literaturePdfZoomInButton").addEventListener("click", () => {
    changeLiteraturePdfZoom(1.15).catch((error) => showToast(error.message));
  });
  $("#literaturePdfFitButton").addEventListener("click", () => {
    fitLiteraturePdfWidth().catch((error) => showToast(error.message));
  });
  $("#linkLiteratureButton").addEventListener("click", (event) => {
    changeLiteratureProjectLink(true, event.currentTarget);
  });
  $("#unlinkLiteratureButton").addEventListener("click", (event) => {
    changeLiteratureProjectLink(false, event.currentTarget);
  });
  $("#archiveLiteratureButton").addEventListener("click", openArchiveLiteratureDialog);
  $("#restoreLiteratureButton").addEventListener("click", restoreSelectedLiterature);
  $("#deleteLiteratureButton").addEventListener("click", openDeleteLiteratureDialog);
  $("#literatureLifecycleFilters").addEventListener("click", handleLiteratureLifecycleFilter);
  $("#literatureDocumentList").addEventListener("click", handleLiteratureDocumentClick);
  $("#literatureSearchResults").addEventListener("click", handleLiteratureResultClick);
  $("#exportReactionsButton").addEventListener("click", exportReactions);
  $("#encodeReactionsButton").addEventListener("click", encodeExistingReactions);
  $("#freezeModelingDatasetButton").addEventListener("click", freezeModelingDataset);
  $("#modelingDatasetSnapshotList").addEventListener("click", handleModelingDatasetAction);
  $("#baselineModelRunList").addEventListener("click", handleBaselineModelRunAction);
  ["#modelingDatasetTarget", "#modelingDatasetCutoff", "#modelingDatasetTestFraction"].forEach((selector) => {
    $(selector).addEventListener("change", invalidateModelingDatasetPreview);
  });
  $("#addReactionComponentButton").addEventListener("click", () => appendReactionComponent("reagent"));
  $("#reactionComponentRows").addEventListener("click", handleReactionComponentAction);
  $("#reactionComponentRows").addEventListener("change", handleReactionComponentAction);
  $("#addResultComponentButton").addEventListener("click", () => appendReactionComponent("reagent", "#resultComponentRows"));
  $("#resultComponentRows").addEventListener("click", handleReactionComponentAction);
  $("#resultComponentRows").addEventListener("change", handleReactionComponentAction);
  $("#resultEvidenceConfidence").addEventListener("input", (event) => {
    $("#resultEvidenceConfidenceValue").textContent = `${event.currentTarget.value}%`;
  });
  $("#evidenceList").addEventListener("click", handleEvidenceAction);
  $("#hypothesisGrid").addEventListener("click", handleHypothesisAction);
  $("#projectTableBody").addEventListener("click", handleProjectAction);
  $("#programTableBody").addEventListener("click", handleProgramAction);
  $("#landscapeClaimList").addEventListener("click", handleLandscapeAction);
  $("#opportunityList").addEventListener("click", handleOpportunityAction);
  $("#projectRelationList").addEventListener("click", handleConnectionAction);
  $("#relatedProjectId").addEventListener("change", () => {
    renderInheritanceRecordChoices();
    updateInheritanceRationaleRequirement();
  });
  $("#inheritanceRecordList").addEventListener("change", updateInheritanceRationaleRequirement);
  $("#knowledgeReturnEvidence").addEventListener("change", updateKnowledgeReturnEvidence);
  $("#knowledgeReturnTargetType").addEventListener("change", updateKnowledgeReturnTarget);
  $("#deleteProjectConfirmation").addEventListener("input", updateDeleteConfirmation);
  $("#deleteProgramConfirmation").addEventListener("input", updateDeleteProgramConfirmation);
  $("#deleteLiteratureConfirmation").addEventListener("input", updateLiteratureDeleteConfirmation);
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
  $("#programFilters").addEventListener("click", (event) => {
    const button = event.target.closest("[data-program-filter]");
    if (!button) return;
    programFilter = button.dataset.programFilter;
    $$('[data-program-filter]').forEach((item) => item.classList.toggle("active", item === button));
    renderProgramTable();
  });
  $("#evidenceConfidence").addEventListener("input", (event) => {
    $("#evidenceConfidenceValue").textContent = event.currentTarget.value.trim() === '' ? 'Not assessed' : `${event.currentTarget.value}% (uncalibrated)`;
  });
  $("#hypothesisConfidence").addEventListener("input", (event) => {
    $("#hypothesisConfidenceValue").textContent = event.currentTarget.value.trim() === '' ? 'Not assessed' : `${event.currentTarget.value}% (uncalibrated)`;
  });
  $("#literatureFile").addEventListener("change", (event) => {
    const file = event.currentTarget.files[0];
    if (file && !$("#literatureTitle").value) {
      $("#literatureTitle").value = deriveLiteratureTitle(file.name);
    }
  });
  $("#literatureEvidenceConfidence").addEventListener("input", (event) => {
    $("#literatureEvidenceConfidenceValue").textContent = `${event.currentTarget.value}%`;
  });
  $("#literaturePdfDialog").addEventListener("close", () => {
    resetLiteraturePdfViewer();
  });
  window.addEventListener("resize", () => {
    if (!$("#literaturePdfDialog").open || !literaturePdfDocument || !literaturePdfFitWidth) return;
    clearTimeout(literaturePdfResizeTimer);
    literaturePdfResizeTimer = setTimeout(() => {
      renderLiteraturePdfPage().catch((error) => showToast(error.message));
    }, 120);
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
  const activateWorkspaceView = setupNavigation();

  try {
    await refreshProjects();
    await refreshPrograms();
    const initialContext = resolveInitialWorkspaceContext(savedWorkspaceContext);
    activeProgramId = initialContext.programId;
    activeProjectId = initialContext.projectId;
    renderPrograms();
    if (activeProjectId) {
      state = await api(projectApi("/api/state"));
      activeProgramId = state.project.programId;
      resetModelingDatasetState({ resetForm: true });
      await Promise.all([
        refreshLandscape(),
        refreshLiterature(),
        refreshConnections(),
        refreshModelingDatasets()
      ]);
    } else {
      state = null;
      resetModelingDatasetState();
      literatureDocuments = [];
      selectedLiteratureId = null;
      literatureSearchResults = [];
      await Promise.all([refreshLandscape(), refreshConnections()]);
    }
    try {
      systemStatus = await api("/api/system/status");
    } catch {
      systemStatus = {
        api: { status: "offline", label: "Unavailable" },
        engine: { label: "Unknown" },
        storage: { label: "Unknown" },
        chemistry: { label: "Unknown" },
        agent: { status: "not-configured", label: "Not configured" }
      };
    }
    workspaceContextReady = true;
    persistWorkspaceContext();
    if (state) {
      renderProjectSelector();
      renderAll();
    } else {
      renderPrograms();
      renderProjects();
      renderLandscape();
      renderSystemStatus();
      renderContextHeader();
    }
    activateWorkspaceView();
  } catch (error) {
    workspaceContextReady = true;
    activateWorkspaceView();
    showToast(`Unable to load the research state: ${error.message}`);
  }
}

init();
