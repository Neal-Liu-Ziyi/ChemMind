import crypto from "node:crypto";
import { resolveAndAuthorizeNetworkEgress } from "./resource-security.mjs";
import { scanForSensitiveData } from "./tool-proxy.mjs";

const MAX_RESPONSE_BYTES = 2_000_000;
const DEFAULT_TIMEOUT_MS = 15_000;
const DOI_PATTERN = /^10[.][0-9]{4,9}\/[-._;()/:a-z0-9]+$/i;

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => [key, stableValue(child)]));
  }
  return value;
}

function hash(value) {
  return `sha256:${crypto.createHash("sha256").update(typeof value === "string" ? value : JSON.stringify(stableValue(value))).digest("hex")}`;
}

function boundedText(value, max = 4000) {
  return String(value || "").normalize("NFC").replace(/\s+/g, " ").trim().slice(0, max);
}

function normalizeDoi(value) {
  const normalized = String(value || "").trim().toLowerCase().replace(/^https?:\/\/(?:dx[.])?doi[.]org\//i, "");
  return DOI_PATTERN.test(normalized) ? normalized : null;
}

function safeHttpsUrl(value) {
  try {
    const parsed = new URL(String(value || ""));
    return parsed.protocol === "https:" && !parsed.username && !parsed.password ? parsed.toString() : null;
  } catch {
    return null;
  }
}

function dateParts(value) {
  const parts = value?.["date-parts"]?.[0];
  if (!Array.isArray(parts) || !parts.length) return null;
  const [year, month = 1, day = 1] = parts.map(Number);
  if (!Number.isInteger(year) || year < 1000 || year > 9999) return null;
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function normalizeAuthors(values) {
  return [...new Set((values || []).map((value) => boundedText(value, 300)).filter(Boolean))].slice(0, 100);
}

function crossrefCandidate(item, rank) {
  const doi = normalizeDoi(item.DOI);
  const title = boundedText(item.title?.[0], 2000);
  if (!title) return null;
  const authors = normalizeAuthors((item.author || []).map((author) => [author.given, author.family].filter(Boolean).join(" ")));
  const publicationDate = dateParts(item.published) || dateParts(item.issued) || dateParts(item["published-online"]) || dateParts(item["published-print"]);
  return {
    key: doi ? `doi:${doi}` : `title:${hash(`${title}|${publicationDate || "unknown"}`)}`,
    doi,
    title,
    authors,
    publicationDate,
    venue: boundedText(item["container-title"]?.[0], 1000) || null,
    workType: boundedText(item.type, 120) || null,
    landingUrl: safeHttpsUrl(item.URL) || (doi ? `https://doi.org/${doi}` : null),
    citedByCount: Number.isFinite(Number(item["is-referenced-by-count"])) ? Number(item["is-referenced-by-count"]) : null,
    abstractAvailable: Boolean(item.abstract),
    providers: [{ provider: "crossref", rank, score: Number.isFinite(Number(item.score)) ? Number(item.score) : null }],
    access: { status: "unknown", oaStatus: null, bestUrl: null, pdfUrl: null, license: null, version: null, source: null }
  };
}

function openAlexCandidate(item, rank) {
  const doi = normalizeDoi(item.doi);
  const title = boundedText(item.title || item.display_name, 2000);
  if (!title) return null;
  const authors = normalizeAuthors((item.authorships || []).map((authorship) => authorship.author?.display_name));
  const openAccess = item.open_access || {};
  const bestLocation = item.best_oa_location || null;
  const isOpen = openAccess.is_oa === true;
  return {
    key: doi ? `doi:${doi}` : `title:${hash(`${title}|${item.publication_date || "unknown"}`)}`,
    doi,
    title,
    authors,
    publicationDate: /^\d{4}-\d{2}-\d{2}$/.test(String(item.publication_date || "")) ? item.publication_date : null,
    venue: boundedText(item.primary_location?.source?.display_name, 1000) || null,
    workType: boundedText(item.type, 120) || null,
    landingUrl: safeHttpsUrl(item.primary_location?.landing_page_url) || (doi ? `https://doi.org/${doi}` : safeHttpsUrl(item.id)),
    citedByCount: Number.isFinite(Number(item.cited_by_count)) ? Number(item.cited_by_count) : null,
    abstractAvailable: Boolean(item.abstract_inverted_index),
    providers: [{ provider: "openalex", rank, score: Number.isFinite(Number(item.relevance_score)) ? Number(item.relevance_score) : null }],
    access: {
      status: isOpen ? "open" : openAccess.is_oa === false ? "closed" : "unknown",
      oaStatus: boundedText(openAccess.oa_status, 80) || null,
      bestUrl: safeHttpsUrl(bestLocation?.landing_page_url || bestLocation?.url),
      pdfUrl: safeHttpsUrl(bestLocation?.pdf_url),
      license: boundedText(bestLocation?.license, 160) || null,
      version: boundedText(bestLocation?.version, 80) || null,
      source: isOpen ? "openalex" : null
    }
  };
}

function unpaywallAccess(record) {
  const location = record?.best_oa_location;
  if (!record || record.is_oa !== true || !location) {
    return {
      status: record?.is_oa === false ? "closed" : "unknown",
      oaStatus: boundedText(record?.oa_status, 80) || null,
      bestUrl: null,
      pdfUrl: null,
      license: null,
      version: null,
      source: record ? "unpaywall" : null
    };
  }
  return {
    status: "open",
    oaStatus: boundedText(record.oa_status, 80) || null,
    bestUrl: safeHttpsUrl(location.url_for_landing_page || location.url),
    pdfUrl: safeHttpsUrl(location.url_for_pdf),
    license: boundedText(location.license, 160) || null,
    version: boundedText(location.version, 80) || null,
    source: "unpaywall"
  };
}

function mergeCandidate(target, incoming) {
  if (!target) return incoming;
  const access = incoming.access.source === "unpaywall"
    || (incoming.access.status === "open" && target.access.status !== "open")
    ? incoming.access
    : target.access;
  return {
    ...target,
    doi: target.doi || incoming.doi,
    title: target.title || incoming.title,
    authors: target.authors.length ? target.authors : incoming.authors,
    publicationDate: target.publicationDate || incoming.publicationDate,
    venue: target.venue || incoming.venue,
    workType: target.workType || incoming.workType,
    landingUrl: target.landingUrl || incoming.landingUrl,
    citedByCount: Math.max(target.citedByCount ?? -1, incoming.citedByCount ?? -1) < 0
      ? null
      : Math.max(target.citedByCount ?? -1, incoming.citedByCount ?? -1),
    abstractAvailable: target.abstractAvailable || incoming.abstractAvailable,
    providers: [...target.providers, ...incoming.providers],
    access
  };
}

export class ScholarlyDiscoveryError extends Error {
  constructor(message, code, details = {}) {
    super(message);
    this.name = "ScholarlyDiscoveryError";
    this.code = code;
    this.details = details;
  }
}

export function validateScholarlyDiscoveryRequest(input = {}) {
  const query = boundedText(input.query, 500);
  const maxResults = Number(input.maxResults ?? 10);
  const providers = [...new Set(input.providers || ["crossref", "openalex"])].sort();
  if (query.length < 2) throw new ScholarlyDiscoveryError("Online literature query is too short", "SCHOLARLY_QUERY_INVALID");
  if (!Number.isInteger(maxResults) || maxResults < 1 || maxResults > 20) throw new ScholarlyDiscoveryError("Online literature result budget is invalid", "SCHOLARLY_RESULT_BUDGET_INVALID");
  if (input.queryPrivacy !== "public" || input.researcherConfirmed !== true) {
    throw new ScholarlyDiscoveryError("Online literature search requires a researcher-confirmed public query", "SCHOLARLY_QUERY_APPROVAL_REQUIRED");
  }
  if (!providers.length || providers.some((provider) => !["crossref", "openalex"].includes(provider))) {
    throw new ScholarlyDiscoveryError("Online literature provider selection is invalid", "SCHOLARLY_PROVIDER_INVALID");
  }
  const informationCutoff = input.informationCutoff == null ? null : new Date(input.informationCutoff);
  if (informationCutoff && Number.isNaN(informationCutoff.getTime())) throw new ScholarlyDiscoveryError("Online literature cutoff is invalid", "SCHOLARLY_CUTOFF_INVALID");
  const dlp = scanForSensitiveData({ query });
  if (!dlp.safe) throw new ScholarlyDiscoveryError("Online literature query contains secret-like data", "SCHOLARLY_QUERY_DLP_BLOCKED", { findings: dlp.findings });
  return {
    query,
    queryHash: hash(query),
    queryPrivacy: "public",
    maxResults,
    providers,
    resolveOpenAccess: input.resolveOpenAccess !== false,
    informationCutoff: informationCutoff?.toISOString() || null,
    researcherConfirmed: true
  };
}

export class ScholarlyDiscoveryAdapter {
  constructor({
    fetchImplementation = globalThis.fetch,
    egressAuthorizer = resolveAndAuthorizeNetworkEgress,
    resolver,
    openAlexCredentialLoader = null,
    unpaywallEmailLoader = null,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    maxResponseBytes = MAX_RESPONSE_BYTES,
    enabled = false,
    clock = () => Date.now()
  } = {}) {
    this.fetchImplementation = fetchImplementation;
    this.egressAuthorizer = egressAuthorizer;
    this.resolver = resolver;
    this.openAlexCredentialLoader = openAlexCredentialLoader;
    this.unpaywallEmailLoader = unpaywallEmailLoader;
    this.timeoutMs = timeoutMs;
    this.maxResponseBytes = maxResponseBytes;
    this.enabled = enabled;
    this.clock = clock;
  }

  async fetchJson(provider, url, { headers = {}, signal = null } = {}) {
    const allowlist = {
      crossref: [{ policyId: "crossref-works-v1", baseUrl: "https://api.crossref.org", pathPrefix: "/v1/works", methods: ["GET"], dataClasses: ["public-query"] }],
      openalex: [{ policyId: "openalex-works-v1", baseUrl: "https://api.openalex.org", pathPrefix: "/works", methods: ["GET"], dataClasses: ["public-query"] }],
      unpaywall: [{ policyId: "unpaywall-doi-v2", baseUrl: "https://api.unpaywall.org", pathPrefix: "/v2/", methods: ["GET"], dataClasses: ["public-doi"] }]
    }[provider];
    await this.egressAuthorizer({ url: url.toString(), method: "GET", dataClass: provider === "unpaywall" ? "public-doi" : "public-query" }, allowlist, this.resolver);
    const controller = new AbortController();
    const abort = () => controller.abort(signal?.reason);
    if (signal?.aborted) abort();
    else signal?.addEventListener("abort", abort, { once: true });
    const timer = setTimeout(() => controller.abort(new Error("timeout")), this.timeoutMs);
    const startedAt = this.clock();
    try {
      const response = await this.fetchImplementation(url, {
        method: "GET",
        headers: { accept: "application/json", "user-agent": "AutoResearch-Chemistry/2 scholarly-discovery-v1", ...headers },
        signal: controller.signal
      });
      if (!response.ok) throw new ScholarlyDiscoveryError("Scholarly provider rejected the request", "SCHOLARLY_PROVIDER_REJECTED", { provider, status: response.status });
      const text = await response.text();
      if (Buffer.byteLength(text) > this.maxResponseBytes) throw new ScholarlyDiscoveryError("Scholarly provider response exceeded the byte budget", "SCHOLARLY_RESPONSE_TOO_LARGE", { provider });
      let data;
      try { data = JSON.parse(text); } catch { throw new ScholarlyDiscoveryError("Scholarly provider returned invalid JSON", "SCHOLARLY_RESPONSE_INVALID", { provider }); }
      return { data, audit: { provider, urlHash: hash(url.toString()), status: "completed", bytes: Buffer.byteLength(text), durationMs: this.clock() - startedAt } };
    } catch (error) {
      if (error instanceof ScholarlyDiscoveryError) throw error;
      throw new ScholarlyDiscoveryError("Scholarly provider request failed", signal?.aborted ? "SCHOLARLY_REQUEST_CANCELLED" : "SCHOLARLY_PROVIDER_FAILED", { provider });
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
    }
  }

  async search(input, { signal = null } = {}) {
    if (!this.enabled) throw new ScholarlyDiscoveryError("Online literature discovery is disabled", "SCHOLARLY_DISCOVERY_DISABLED");
    const request = validateScholarlyDiscoveryRequest(input);
    const map = new Map();
    const calls = [];
    for (const provider of request.providers) {
      if (provider === "crossref") {
        const url = new URL("https://api.crossref.org/v1/works");
        url.searchParams.set("query.bibliographic", request.query);
        url.searchParams.set("rows", String(request.maxResults));
        url.searchParams.set("select", "DOI,title,author,container-title,published,issued,published-online,published-print,URL,type,is-referenced-by-count,score,abstract");
        if (request.informationCutoff) url.searchParams.set("filter", `until-pub-date:${request.informationCutoff.slice(0, 10)}`);
        const response = await this.fetchJson("crossref", url, { signal });
        const items = response.data?.message?.items;
        if (!Array.isArray(items)) throw new ScholarlyDiscoveryError("Crossref result envelope is invalid", "SCHOLARLY_RESPONSE_INVALID", { provider });
        items.slice(0, request.maxResults).forEach((item, index) => {
          const candidate = crossrefCandidate(item, index + 1);
          if (candidate) map.set(candidate.key, mergeCandidate(map.get(candidate.key), candidate));
        });
        calls.push({ ...response.audit, resultCount: items.length });
      } else {
        const url = new URL("https://api.openalex.org/works");
        url.searchParams.set("search", request.query);
        url.searchParams.set("per_page", String(request.maxResults));
        url.searchParams.set("select", "id,doi,title,display_name,publication_date,type,authorships,primary_location,open_access,best_oa_location,cited_by_count,relevance_score,abstract_inverted_index");
        if (request.informationCutoff) url.searchParams.set("filter", `from_publication_date:1000-01-01,to_publication_date:${request.informationCutoff.slice(0, 10)}`);
        const apiKey = this.openAlexCredentialLoader ? await this.openAlexCredentialLoader() : null;
        const response = await this.fetchJson("openalex", url, { headers: apiKey ? { authorization: `Bearer ${apiKey}` } : {}, signal });
        const items = response.data?.results;
        if (!Array.isArray(items)) throw new ScholarlyDiscoveryError("OpenAlex result envelope is invalid", "SCHOLARLY_RESPONSE_INVALID", { provider });
        items.slice(0, request.maxResults).forEach((item, index) => {
          const candidate = openAlexCandidate(item, index + 1);
          if (candidate) map.set(candidate.key, mergeCandidate(map.get(candidate.key), candidate));
        });
        calls.push({ ...response.audit, resultCount: items.length });
      }
    }
    if (request.resolveOpenAccess && this.unpaywallEmailLoader) {
      const email = boundedText(await this.unpaywallEmailLoader(), 320);
      if (!email || !email.includes("@")) throw new ScholarlyDiscoveryError("Unpaywall contact reference is unavailable", "SCHOLARLY_OA_CREDENTIAL_UNAVAILABLE");
      const doiCandidates = [...map.values()].filter((candidate) => candidate.doi).slice(0, request.maxResults);
      for (const candidate of doiCandidates) {
        const url = new URL(`https://api.unpaywall.org/v2/${encodeURIComponent(candidate.doi)}`);
        url.searchParams.set("email", email);
        try {
          const response = await this.fetchJson("unpaywall", url, { signal });
          map.set(candidate.key, mergeCandidate(candidate, { ...candidate, providers: [], access: unpaywallAccess(response.data) }));
          calls.push({ ...response.audit, resultCount: 1 });
        } catch (error) {
          if (error.code !== "SCHOLARLY_PROVIDER_REJECTED" || error.details?.status !== 404) throw error;
          calls.push({ provider: "unpaywall", urlHash: hash(url.toString()), status: "not-found", bytes: 0, durationMs: 0, resultCount: 0 });
        }
      }
    }
    const candidates = [...map.values()]
      .sort((left, right) => {
        const leftRank = Math.min(...left.providers.map((item) => item.rank));
        const rightRank = Math.min(...right.providers.map((item) => item.rank));
        return leftRank - rightRank || (right.citedByCount || 0) - (left.citedByCount || 0) || left.title.localeCompare(right.title);
      })
      .slice(0, request.maxResults)
      .map((candidate, index) => ({
        candidateId: `OLC-${hash({ key: candidate.key, queryHash: request.queryHash }).slice("sha256:".length, "sha256:".length + 24)}`,
        rank: index + 1,
        doi: candidate.doi,
        title: candidate.title,
        authors: candidate.authors,
        publicationDate: candidate.publicationDate,
        venue: candidate.venue,
        workType: candidate.workType,
        landingUrl: candidate.landingUrl,
        citedByCount: candidate.citedByCount,
        abstractAvailable: candidate.abstractAvailable,
        providers: candidate.providers,
        access: candidate.access,
        metadataOnly: true,
        fullTextRetrieved: false,
        evidenceEligible: false,
        candidateHash: hash({ ...candidate, rank: index + 1 })
      }));
    const result = {
      adapterVersion: "scholarly-discovery-adapter-v1",
      queryHash: request.queryHash,
      queryPrivacy: request.queryPrivacy,
      informationCutoff: request.informationCutoff,
      candidates,
      providerCalls: calls,
      metadataOnly: true,
      fullTextRetrieved: false,
      evidenceEligible: false,
      formalRecordWrite: false
    };
    const dlp = scanForSensitiveData(result);
    if (!dlp.safe) throw new ScholarlyDiscoveryError("Scholarly discovery output failed DLP", "SCHOLARLY_OUTPUT_DLP_BLOCKED", { findings: dlp.findings });
    return { ...result, resultHash: hash(result) };
  }
}
