import crypto from "node:crypto";
import { scanForSensitiveData } from "./tool-proxy.mjs";
import { compactPublicSearchQuery } from "./research-query-planner.mjs";

export const QUERY_PLANNER_MODEL_VERSION = "query-planner-model-v1";
export const QUERY_PLANNER_VERIFIER_VERSION = "query-planner-verifier-v1";

function stable(value) {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, child]) => [key, stable(child)]));
  return value;
}
const hash = (value) => `sha256:${crypto.createHash("sha256").update(JSON.stringify(stable(value))).digest("hex")}`;
const text = (value, max = 320) => String(value || "").normalize("NFKC").replace(/\s+/g, " ").trim().slice(0, max);
const queryFields = ["directQuery", "analogQuery", "negativeQuery"];

export function queryPlannerOutputSchema() {
  return {
    name: "research_query_planner_v1",
    schema: {
      type: "object",
      additionalProperties: false,
      required: ["directQuery", "analogQuery", "negativeQuery", "preservedTerms", "noNewStructures", "publicOnly"],
      properties: {
        directQuery: { type: "string", minLength: 2, maxLength: 320 },
        analogQuery: { type: "string", minLength: 2, maxLength: 320 },
        negativeQuery: { type: "string", minLength: 2, maxLength: 320 },
        preservedTerms: { type: "array", maxItems: 24, items: { type: "string", minLength: 2, maxLength: 100 } },
        noNewStructures: { type: "boolean", enum: [true] },
        publicOnly: { type: "boolean", enum: [true] }
      }
    }
  };
}

export function buildQueryPlannerContext({ brief }) {
  if (!brief || typeof brief !== "object") throw new Error("A structured Brief is required for Query Planner context");
  return {
    task: "Generate three concise public scholarly search queries from the approved chemistry Brief. Preserve explicit chemical names and formulae. Omit SMILES and SMARTS from external scholarly queries; those encodings are reserved for governed local structure retrieval. Do not invent molecules, yields, conditions, mechanisms, citations, URLs or private identifiers. Queries are candidates only; do not search or request an external action.",
    brief: {
      researchMode: brief.researchMode,
      objective: text(brief.objective, 2000),
      scope: (brief.scope || []).map((item) => text(item, 600)).slice(0, 12),
      exclusions: (brief.exclusions || []).map((item) => text(item, 600)).slice(0, 12),
      informationCutoff: brief.informationCutoff || null
    },
    outputRules: {
      queryPurposes: ["direct prior art", "analog expansion", "negative or limitation evidence"],
      maximumCharactersPerQuery: 320,
      publicOnly: true,
      noNewStructures: true,
      noNetworkAccess: true,
      noFormalRecordWrite: true
    }
  };
}

function requiredTerms(brief) {
  return compactPublicSearchQuery([brief.objective, ...(brief.scope || [])].join("; "), 260)
    .split(" ")
    .filter((term) => term.length > 2 || /\d|[-]/.test(term));
}

export function verifyQueryPlannerOutput(output, { brief } = {}) {
  const findings = [];
  const rawQueries = queryFields.map((field) => text(output?.[field]));
  const normalized = {
    directQuery: compactPublicSearchQuery(output?.directQuery, 320),
    analogQuery: compactPublicSearchQuery(output?.analogQuery, 320),
    negativeQuery: compactPublicSearchQuery(output?.negativeQuery, 320),
    preservedTerms: [...new Set((output?.preservedTerms || []).map((item) => text(item, 100)).filter(Boolean))].slice(0, 24),
    noNewStructures: output?.noNewStructures === true,
    publicOnly: output?.publicOnly === true
  };
  const queries = queryFields.map((field) => normalized[field]);
  if (queries.some((query) => query.length < 2 || query.length > 320)) findings.push("QUERY_LENGTH_INVALID");
  if (new Set(queries.map((query) => query.toLowerCase())).size !== queries.length) findings.push("QUERY_STRATEGIES_NOT_DISTINCT");
  if (queries.some((query) => /https?:\/\/|www\.|(?:api[_-]?key|password|secret|token|credential)\s*[:=]/i.test(query))) findings.push("QUERY_CONTAINS_URL_OR_SECRET");
  if (!normalized.noNewStructures || !normalized.publicOnly) findings.push("QUERY_BOUNDARY_FLAGS_INVALID");
  if (!scanForSensitiveData(normalized).safe) findings.push("QUERY_OUTPUT_DLP_FAILED");
  const sourceTerms = requiredTerms(brief || {});
  const allQueryText = queries.join(" ").toLowerCase();
  const missingTerms = sourceTerms.filter((term) => !allQueryText.includes(term.toLowerCase()));
  if (missingTerms.length) findings.push("EXPLICIT_TERM_LOSS");
  if (rawQueries.some((query) => /(?:SMILES|SMARTS)\s*[:=]?/i.test(query))) findings.push("UNAUTHORIZED_STRUCTURE_TERM");
  return {
    verifierVersion: QUERY_PLANNER_VERIFIER_VERSION,
    status: findings.length ? "failed" : "passed",
    findings,
    missingTerms,
    requiredTerms: sourceTerms,
    output: normalized,
    verificationHash: hash({ verifierVersion: QUERY_PLANNER_VERIFIER_VERSION, findings, missingTerms, output: normalized })
  };
}

export function applyVerifiedQueryPlannerOutput({ deterministicPlan, output, verification, modelRequestHash = null, modelResponseHash = null }) {
  if (!deterministicPlan || verification?.status !== "passed") throw new Error("A passing Query Planner Verifier result is required");
  const purposes = ["direct-prior-art", "analog-expansion", "negative-evidence"];
  const queries = queryFields.map((field, index) => ({ id: purposes[index], purpose: purposes[index], query: output[field], privacy: "public-candidate", networkAuthorized: false }));
  const descriptor = {
    ...deterministicPlan,
    publicQueryCandidate: queries[0].query,
    agenticQuery: queries[0].query,
    queryCandidates: queries,
    queryPlanner: {
      status: "passed",
      plannerVersion: QUERY_PLANNER_MODEL_VERSION,
      verifierVersion: verification.verifierVersion,
      modelRequestHash,
      modelResponseHash,
      verificationHash: verification.verificationHash,
      preservedTerms: verification.requiredTerms
    }
  };
  return { ...descriptor, planHash: hash(descriptor) };
}
