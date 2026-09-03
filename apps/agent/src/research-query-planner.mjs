import crypto from "node:crypto";

export const RESEARCH_QUERY_PLAN_VERSION = "research-query-plan-v2";

const SEARCH_STOPWORDS = new Set([
  "a", "accessible", "acquisition", "an", "and", "are", "art", "as", "at", "be", "by", "can", "changing", "chemical", "chemrxiv", "comparison", "conditions", "could", "crossref", "determine", "discovery", "english", "evaluate", "exact", "experiment", "extract", "for", "form", "from", "get", "give", "global", "google", "how", "identities", "identify", "in", "into", "is", "it", "language", "lawful", "legally", "ligand-only", "literature", "of", "on", "one", "only", "open", "open-pdf", "openalex", "or", "papers", "pdf", "prior", "prioritizing", "produce", "propose", "public", "publicly", "reaction", "reported", "researcher-confirmed", "run", "scholar", "scholarly", "scholarly-source", "search", "smarts", "smiles", "source", "source-grounded", "sources", "spans", "the", "this", "to", "toward", "transformation", "under", "use", "what", "whether", "with", "yields", "能否", "是否", "得到", "基于", "公开", "文献", "寻找", "支持", "反驳", "证据", "抽取", "最后", "提出", "一个", "条件", "下"
]);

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

function searchTokens(value) {
  return String(value || "")
    .normalize("NFKC")
    .match(/[A-Za-z0-9][A-Za-z0-9+.#()\-_/]*/g) || [];
}

function looksLikeStructureEncoding(token) {
  return /[()\[\]=#@\\/]/.test(token) && /[cnopsb]{3}|[cnopsb][1-9]/.test(token);
}

/** Keep public discovery queries short and chemically specific across mixed-language briefs. */
export function compactPublicSearchQuery(value, maximum = 220) {
  const publicText = String(value || "").replace(/\b(?:SMILES|SMARTS)\s*[:=]?\s*[^\s,;，；]+/gi, " ");
  const tokens = searchTokens(publicText)
    .map((token) => token.replace(/^[+.#()\-_/]+|[+.#()\-_/]+$/g, ""))
    .filter((token) => token.length > 1 && !SEARCH_STOPWORDS.has(token.toLowerCase()))
    .filter((token) => !/^\d+(?:[.]\d+)?$/.test(token))
    .filter((token) => !looksLikeStructureEncoding(token))
    .filter((token, index, all) => all.findIndex((candidate) => candidate.toLowerCase() === token.toLowerCase()) === index);
  return bounded(tokens.join(" "), maximum);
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
  const core = compactPublicSearchQuery([objective, scope.slice(0, 2).join("; ")].filter(Boolean).join("; "), 260)
    || bounded([objective, scope.slice(0, 2).join("; ")].filter(Boolean).join("; "), 120);
  const coreTokens = core.split(/\s+/).filter(Boolean);
  const identityCore = coreTokens.slice(0, 5).join(" ");
  const direct = compactPublicSearchQuery(`${identityCore} direct precedent isolated yield`, 220);
  const analog = compactPublicSearchQuery(`${identityCore} aryl bromide boronic acid palladium ligand analogous substrate`, 220);
  const negative = compactPublicSearchQuery(`${identityCore} limitations incompatibility side reactions failed conversion`, 220);
  const exactFixtureId = `${objective} ${scope.join(" ")}`.match(/\bSYN-[A-Z0-9-]{4,}\b/i)?.[0] || null;
  const localQuery = exactFixtureId || bounded(core.split(/\s+/).slice(0, 8).join(" OR "), 200);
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
