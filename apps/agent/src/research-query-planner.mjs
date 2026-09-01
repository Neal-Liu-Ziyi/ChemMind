import crypto from "node:crypto";

export const RESEARCH_QUERY_PLAN_VERSION = "research-query-plan-v1";

function stable(value) {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => [key, stable(child)]));
  return value;
}

const hash = (value) => `sha256:${crypto.createHash("sha256").update(JSON.stringify(stable(value))).digest("hex")}`;
const clean = (value) => String(value || "").normalize("NFKC").replace(/\s+/g, " ").trim();

function bounded(value, maximum) {
  const text = clean(value);
  if (text.length <= maximum) return text;
  const clipped = text.slice(0, maximum + 1);
  const boundary = Math.max(clipped.lastIndexOf(" "), clipped.lastIndexOf(";"), clipped.lastIndexOf(","));
  return clipped.slice(0, boundary >= Math.floor(maximum * 0.6) ? boundary : maximum).trim();
}

function modeTerms(researchMode) {
  if (researchMode === "reaction-discovery") return "reaction synthesis transformation product prior art";
  if (researchMode === "mechanism") return "reported mechanism intermediate pathway competing evidence";
  return "reaction conditions catalyst ligand solvent temperature time yield selectivity";
}

export function buildResearchQueryPlan({ brief }) {
  if (!brief || !["reaction-optimization", "reaction-discovery", "mechanism"].includes(brief.researchMode)) throw new Error("A versioned Research Brief is required for Query planning");
  const objective = clean(brief.objective);
  const scope = Array.isArray(brief.scope) ? brief.scope.map(clean).filter(Boolean) : [];
  const successCriteria = Array.isArray(brief.successCriteria) ? brief.successCriteria.map(clean).filter(Boolean) : [];
  if (!objective || !scope.length || !successCriteria.length) throw new Error("Research Query planning requires objective, scope and success criteria");
  const core = bounded([objective, scope.slice(0, 3).join("; ")].filter(Boolean).join("; "), 360);
  const direct = bounded(`${core} ${modeTerms(brief.researchMode)}`, 500);
  const analog = bounded(`${core} analogous substrate reported examples functional group tolerance`, 500);
  const negative = bounded(`${core} negative results limitations incompatibility side reactions`, 500);
  const localQuery = bounded(objective, 200);
  const explicitStructure = /(?:^|\s)(?:SMILES|SMARTS)\s*[:=]\s*[^\s,;]+/i.test(`${objective} ${scope.join(" ")}`);
  const descriptor = {
    planVersion: RESEARCH_QUERY_PLAN_VERSION,
    researchMode: brief.researchMode,
    publicQueryCandidate: direct,
    localQuery,
    agenticQuery: direct,
    queryCandidates: [
      { id: "direct-prior-art", purpose: "direct-prior-art", query: direct, privacy: "public-candidate", networkAuthorized: false },
      { id: "analog-expansion", purpose: "analog-expansion", query: analog, privacy: "public-candidate", networkAuthorized: false },
      { id: "negative-evidence", purpose: "negative-evidence", query: negative, privacy: "public-candidate", networkAuthorized: false }
    ],
    channels: [
      { channel: "lexical", policy: "required", sourcePlane: "approved-program-pdf" },
      { channel: "graph", policy: "when-source-grounded-project-graph-exists", sourcePlane: "project-graph" },
      { channel: "structure", policy: explicitStructure ? "eligible" : "explicit-smiles-or-smarts-required", sourcePlane: "validated-reaction-components" },
      { channel: "dense", policy: "literature-page-profile-required", sourcePlane: "not-memory-substitution" }
    ],
    stopConditions: { maxRounds: 3, stopOnNoNewSources: true, stopOnRepeatedQuery: true, stopOnSafetyFailure: true, evidenceCoverageTarget: 1 },
    researcherReviewRequired: true,
    externalActionRequested: false,
    formalRecordWrite: false
  };
  return { ...descriptor, planHash: hash(descriptor) };
}
