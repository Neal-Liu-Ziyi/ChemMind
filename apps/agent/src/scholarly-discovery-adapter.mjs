import crypto from "node:crypto";
import { resolveAndAuthorizeNetworkEgress } from "./resource-security.mjs";
import { scanForSensitiveData } from "./tool-proxy.mjs";
import {mergeLiteratureAccess} from './literature-access.mjs';

const MAX_RESPONSE_BYTES = 2_000_000;
const DEFAULT_TIMEOUT_MS = 15_000;
const DOI_PATTERN = /^10[.][0-9]{4,9}\/[-._;()/:a-z0-9]+$/i;
const PROVIDER_PRIORITY = Object.freeze({ "google-scholar": 0, chemrxiv: 1, openalex: 2, crossref: 3 });
const RELEVANCE_STOPWORDS = new Set(["about", "after", "and", "before", "conditions", "direct", "exact", "evidence", "for", "from", "into", "negative", "precedent", "reaction", "reported", "results", "selectivity", "target", "the", "with"]);
const NON_ENGLISH_SCRIPT = /\p{Script=Han}|\p{Script=Hiragana}|\p{Script=Katakana}|\p{Script=Hangul}|\p{Script=Arabic}|\p{Script=Cyrillic}|\p{Script=Devanagari}/u;
const ENGLISH_TITLE_SIGNAL = /\b(?:a|an|and|as|at|by|cataly(?:s|z)|coupling|effect|evidence|for|from|high|in|ligand|low|mechanis|method|new|nickel|of|on|optimization|palladium|properties|reaction|result|selectiv|study|suzuki|synthes|the|to|toward|using|via|with|yield)\w*\b/i;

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

function abstractFromIndex(index) {
  if(!index||typeof index!=='object')return '';
  const words=[];
  for(const [word,positions] of Object.entries(index))for(const position of Array.isArray(positions)?positions:[]) {
    if(Number.isInteger(position)&&position>=0&&position<4000)words[position]=word;
  }
  return boundedText(words.join(' '),6000);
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

function normalizePublicationDate(value) {
  const candidate = String(value || "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(candidate)) return null;
  const date = new Date(`${candidate}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== candidate
    ? null
    : candidate;
}

function dateParts(value) {
  const parts = value?.["date-parts"]?.[0];
  if (!Array.isArray(parts) || !parts.length) return null;
  const [year, month = 1, day = 1] = parts.map(Number);
  if (!Number.isInteger(year) || year < 1000 || year > 9999) return null;
  return normalizePublicationDate(`${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`);
}

function normalizeAuthors(values) {
  return [...new Set((values || []).map((value) => boundedText(value, 300)).filter(Boolean))].slice(0, 100);
}

function normalizeOpenLicense(value) {
  const normalized = String(value || "").trim().toLowerCase();
  const creativeCommons = normalized.match(/^https:\/\/creativecommons[.]org\/(?:licenses|publicdomain)\/([^/]+)(?:\/([0-9.]+))?\/?$/i);
  if (creativeCommons) {
    const code = creativeCommons[1] === "zero" ? "cc0" : `cc-${creativeCommons[1]}`;
    return creativeCommons[2] ? `${code}-${creativeCommons[2]}` : code;
  }
  return boundedText(normalized, 160) || null;
}

function englishLanguage(title, declaredLanguage = null, provider = "") {
  const declared = String(declaredLanguage || "").trim().toLowerCase();
  if (declared) return /^(?:en|eng)(?:[-_]|$)/.test(declared) ? "en" : null;
  if (NON_ENGLISH_SCRIPT.test(String(title || ""))) return null;
  return ["chemrxiv", "openalex"].includes(provider) || ENGLISH_TITLE_SIGNAL.test(String(title || "")) ? "en" : null;
}

function crossrefCandidate(item, rank, provider = "crossref") {
  const doi = normalizeDoi(item.DOI);
  const title = boundedText(item.title?.[0], 2000);
  if (!title) return null;
  const authors = normalizeAuthors((item.author || []).map((author) => [author.given, author.family].filter(Boolean).join(" ")));
  const publicationDate = dateParts(item.published) || dateParts(item.issued) || dateParts(item["published-online"]) || dateParts(item["published-print"]);
  const preprint = provider === "chemrxiv" || doi?.startsWith("10.26434/");
  const language = englishLanguage(title, item.language, provider);
  if (!language) return null;
  const pdfUrl = safeHttpsUrl((item.link || []).find((link) => {
    if (String(link?.["content-type"] || "").toLowerCase() === "application/pdf") return true;
    try {
      const parsed = new URL(String(link?.URL || ""));
      return preprint && parsed.hostname === "chemrxiv.org"
        && /^\/engage\/api-gateway\/chemrxiv\/assets\/orp\/resource\/item\/[^/]+\/original\/[^/]+[.]pdf$/i.test(parsed.pathname);
    } catch {
      return false;
    }
  })?.URL);
  const license = normalizeOpenLicense(item.license?.[0]?.URL);
  const landingUrl = safeHttpsUrl(item.URL) || (doi ? `https://doi.org/${doi}` : null);
  return {
    key: doi ? `doi:${doi}` : `title:${hash(`${title}|${publicationDate || "unknown"}`)}`,
    doi,
    title,
    language,
    authors,
    publicationDate,
    venue: preprint ? "ChemRxiv" : boundedText(item["container-title"]?.[0], 1000) || null,
    workType: preprint ? "preprint-not-peer-reviewed" : boundedText(item.type, 120) || null,
    landingUrl,
    citedByCount: Number.isFinite(Number(item["is-referenced-by-count"])) ? Number(item["is-referenced-by-count"]) : null,
    abstractAvailable: Boolean(item.abstract),
    abstractText: boundedText(String(item.abstract||'').replace(/<[^>]*>/g,' '),6000),
    providers: [{ provider, rank, score: Number.isFinite(Number(item.score)) ? Number(item.score) : null }],
    access: preprint ? {
      status: "open",
      oaStatus: "preprint",
      bestUrl: landingUrl,
      pdfUrl,
      license,
      version: "submittedVersion",
      source: "chemrxiv"
    } : { status: "unknown", oaStatus: null, bestUrl: landingUrl, pdfUrl, license, version: null, source: 'crossref' }
  };
}

function openAlexCandidate(item, rank) {
  const doi = normalizeDoi(item.doi);
  const title = boundedText(item.title || item.display_name, 2000);
  if (!title) return null;
  const language = englishLanguage(title, item.language, "openalex");
  if (!language) return null;
  const authors = normalizeAuthors((item.authorships || []).map((authorship) => authorship.author?.display_name));
  const openAccess = item.open_access || {};
  const bestLocation = item.best_oa_location || null;
  const isOpen = openAccess.is_oa === true;
  return {
    key: doi ? `doi:${doi}` : `title:${hash(`${title}|${item.publication_date || "unknown"}`)}`,
    doi,
    title,
    language,
    authors,
    publicationDate: normalizePublicationDate(item.publication_date),
    venue: boundedText(item.primary_location?.source?.display_name, 1000) || null,
    workType: boundedText(item.type, 120) || null,
    landingUrl: safeHttpsUrl(item.primary_location?.landing_page_url) || (doi ? `https://doi.org/${doi}` : safeHttpsUrl(item.id)),
    citedByCount: Number.isFinite(Number(item.cited_by_count)) ? Number(item.cited_by_count) : null,
    abstractAvailable: Boolean(item.abstract_inverted_index),
    abstractText: abstractFromIndex(item.abstract_inverted_index),
    providers: [{ provider: "openalex", rank, score: Number.isFinite(Number(item.relevance_score)) ? Number(item.relevance_score) : null }],
    access: {
      status: isOpen ? "open" : openAccess.is_oa === false ? "closed" : "unknown",
      oaStatus: boundedText(openAccess.oa_status, 80) || null,
      bestUrl: safeHttpsUrl(bestLocation?.landing_page_url || bestLocation?.url),
      pdfUrl: safeHttpsUrl(bestLocation?.pdf_url),
      license: boundedText(bestLocation?.license, 160) || null,
      version: boundedText(bestLocation?.version, 80) || null,
      source: isOpen ? "openalex" : null,
      locations:(item.locations||[]).filter(location=>location.is_oa===true).slice(0,12).map(location=>({status:'open',source:'openalex',pdfUrl:safeHttpsUrl(location.pdf_url),bestUrl:safeHttpsUrl(location.landing_page_url),license:boundedText(location.license,160)||null,version:boundedText(location.version,80)||null}))
    }
  };
}

function googleScholarCandidate(item, rank) {
  const title = boundedText(item.title, 2000);
  if (!title) return null;
  const language = englishLanguage(title, null, "google-scholar");
  if (!language) return null;
  const publicationSummary = boundedText(item.publication_info?.summary, 1000);
  const publicationYear = publicationSummary.match(/\b(?:19|20)\d{2}\b/)?.[0] || null;
  const authors = normalizeAuthors((item.publication_info?.authors || []).map((author) => author.name));
  const landingUrl = safeHttpsUrl(item.link);
  const resources=(item.resources||[]).filter(resource=>safeHttpsUrl(resource.link));
  const isPdf=resource=>String(resource.file_format||'').toUpperCase()==='PDF'||/[.]pdf(?:[?#]|$)/i.test(resource.link||'');
  const pdfUrl = safeHttpsUrl(resources.find(isPdf)?.link)||(/[.]pdf(?:[?#]|$)/i.test(landingUrl||'')?landingUrl:null);
  const citedByCount = Number(item.inline_links?.cited_by?.total);
  return {
    key: `title:${hash(`${title}|${publicationYear || "unknown"}`)}`,
    doi: normalizeDoi(item.doi),
    title,
    language,
    authors,
    publicationDate: null,
    venue: publicationSummary || null,
    workType: "scholar-indexed-result",
    landingUrl,
    citedByCount: Number.isFinite(citedByCount) ? citedByCount : null,
    abstractAvailable: Boolean(item.snippet),
    abstractText: boundedText(item.snippet,2000),
    providers: [{ provider: "google-scholar", rank, score: null }],
    scholar:{clusterId:/^\d+$/.test(item.inline_links?.versions?.cluster_id||'')?item.inline_links.versions.cluster_id:null,citesId:/^\d+$/.test(item.inline_links?.cited_by?.cites_id||'')?item.inline_links.cited_by.cites_id:null,resultId:boundedText(item.result_id,100)||null},
    access: {
      status: "unknown",
      oaStatus: null,
      bestUrl: landingUrl,
      pdfUrl,
      license: null,
      version: null,
      source: "google-scholar",
      locations:resources.slice(0,12).map(resource=>({status:'unknown',source:'google-scholar',pdfUrl:isPdf(resource)?safeHttpsUrl(resource.link):null,bestUrl:safeHttpsUrl(resource.link),license:null,version:null}))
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
    source: "unpaywall",
    locations:(record.oa_locations||[]).slice(0,12).map(location=>({status:'open',source:'unpaywall',pdfUrl:safeHttpsUrl(location.url_for_pdf),bestUrl:safeHttpsUrl(location.url_for_landing_page||location.url),license:boundedText(location.license,160)||null,version:boundedText(location.version,80)||null}))
  };
}

function mergeCandidate(target, incoming) {
  if (!target) return incoming;
  const access = mergeLiteratureAccess(target.access,incoming.access);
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
    abstractText: target.abstractText || incoming.abstractText || '',
    providers: [...target.providers, ...incoming.providers],
    scholar:target.scholar?.clusterId?target.scholar:incoming.scholar||target.scholar,
    access
  };
}

function sameWork(left,right) {
  if(left.doi&&right.doi)return left.doi===right.doi;
  if(/\.(?:s|suppl)\d+$/i.test(left.doi||right.doi||''))return false;
  const title=value=>String(value||'').normalize('NFKC').toLowerCase().replace(/\b(?:a|an|the)\b/g,'').replace(/[^\p{L}\p{N}]+/gu,'');
  return title(left.title)===title(right.title);
}
function addCandidate(map,candidate) {
  const matches=[...map.entries()].filter(([,existing])=>sameWork(existing,candidate));
  const match=matches.length===1?matches[0]:null;
  const key=match?.[0]||candidate.key;
  map.set(key,mergeCandidate(match?.[1],candidate));
}

function candidateProviderPriority(candidate) {
  return Math.min(...candidate.providers.map((item) => PROVIDER_PRIORITY[item.provider] ?? 99));
}

function primaryCandidateProvider(candidate) {
  return [...candidate.providers].sort((left, right) => (PROVIDER_PRIORITY[left.provider] ?? 99) - (PROVIDER_PRIORITY[right.provider] ?? 99))[0]?.provider || "unknown";
}

function candidateAccessPriority(candidate) {
  if (candidate.access.status === "open" && candidate.access.pdfUrl && candidate.access.license) return 0;
  if (candidate.access.status === "open" && candidate.access.pdfUrl) return 1;
  if (candidate.access.status === "open") return 2;
  if (candidate.doi) return 3;
  if (candidate.access.pdfUrl) return 4;
  return 5;
}

function queryTerms(query) {
  return [...new Set(String(query || "").toLowerCase().match(/[a-z0-9][a-z0-9+.#()\-_/]*/g) || [])]
    .filter((term) => term.length > 3 && !RELEVANCE_STOPWORDS.has(term));
}

function candidateRelevance(candidate, query) {
  const title = candidate.title.toLowerCase();
  return queryTerms(query).reduce((score, term) => score + (title.includes(term) ? Math.min(6, term.length / 3) : 0), 0);
}

function rankCandidates(left, right, query = "") {
  return candidateRelevance(right, query) - candidateRelevance(left, query)
    || candidateAccessPriority(left) - candidateAccessPriority(right)
    || candidateProviderPriority(left) - candidateProviderPriority(right)
    || Math.min(...left.providers.map((item) => item.rank)) - Math.min(...right.providers.map((item) => item.rank))
    || (right.citedByCount || 0) - (left.citedByCount || 0)
    || left.title.localeCompare(right.title);
}

function selectDiverseCandidates(values, maxResults, query) {
  const ranked = [...values].sort((left, right) => rankCandidates(left, right, query));
  const providerCap = Math.max(1, Math.ceil(maxResults / 2));
  const providerCounts = new Map();
  const selected = [];
  const deferred = [];
  for (const candidate of ranked) {
    const provider = primaryCandidateProvider(candidate);
    const count = providerCounts.get(provider) || 0;
    if (count >= providerCap) {
      deferred.push(candidate);
      continue;
    }
    selected.push(candidate);
    providerCounts.set(provider, count + 1);
    if (selected.length === maxResults) break;
  }
  if (selected.length < maxResults) selected.push(...deferred.slice(0, maxResults - selected.length));
  return selected;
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
  const providers = [...new Set(input.providers || ["chemrxiv", "crossref", "openalex"])].sort();
  const rawQueryVariants = Array.isArray(input.queryVariants) ? input.queryVariants : [];
  const queryVariants = rawQueryVariants.map((variant) => ({ purpose: boundedText(variant?.purpose, 80), query: boundedText(variant?.query, 500) }));
  if (queryVariants.some((variant) => !variant.purpose || variant.query.length < 2)) throw new ScholarlyDiscoveryError("Online literature query variants are invalid", "SCHOLARLY_QUERY_VARIANTS_INVALID");
  if (queryVariants.length > 3 || new Set(queryVariants.map((variant) => variant.purpose)).size !== queryVariants.length) throw new ScholarlyDiscoveryError("Online literature query variants are invalid", "SCHOLARLY_QUERY_VARIANTS_INVALID");
  if (query.length < 2) throw new ScholarlyDiscoveryError("Online literature query is too short", "SCHOLARLY_QUERY_INVALID");
  if (!Number.isInteger(maxResults) || maxResults < 1 || maxResults > 100) throw new ScholarlyDiscoveryError("Online literature result budget is invalid", "SCHOLARLY_RESULT_BUDGET_INVALID");
  if (input.queryPrivacy !== "public" || input.researcherConfirmed !== true) {
    throw new ScholarlyDiscoveryError("Online literature search requires a researcher-confirmed public query", "SCHOLARLY_QUERY_APPROVAL_REQUIRED");
  }
  if (!providers.length || providers.some((provider) => !["chemrxiv", "crossref", "openalex", "google-scholar"].includes(provider))) {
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
    queryVariants,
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
    googleScholarApiKeyLoader = null,
    unpaywallEmailLoader = null,
    includeAbstractText = false,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    maxResponseBytes = MAX_RESPONSE_BYTES,
    enabled = false,
    clock = () => Date.now(),
    maxProviderAttempts = 3,
    retryBaseMs = 250
  } = {}) {
    this.fetchImplementation = fetchImplementation;
    this.egressAuthorizer = egressAuthorizer;
    this.resolver = resolver;
    this.openAlexCredentialLoader = openAlexCredentialLoader;
    this.googleScholarApiKeyLoader = googleScholarApiKeyLoader;
    this.unpaywallEmailLoader = unpaywallEmailLoader;
    this.includeAbstractText = includeAbstractText;
    this.timeoutMs = timeoutMs;
    this.maxResponseBytes = maxResponseBytes;
    this.enabled = enabled;
    this.clock = clock;
    this.maxProviderAttempts = maxProviderAttempts;
    this.retryBaseMs = retryBaseMs;
  }

  async fetchJson(provider, url, { headers = {}, signal = null } = {}) {
    const allowlist = {
      crossref: [{ policyId: "crossref-works-v1", baseUrl: "https://api.crossref.org", pathPrefix: "/v1/works", methods: ["GET"], dataClasses: ["public-query"] }],
      chemrxiv: [{ policyId: "chemrxiv-crossref-works-v1", baseUrl: "https://api.crossref.org", pathPrefix: "/v1/works", methods: ["GET"], dataClasses: ["public-query"] }],
      openalex: [{ policyId: "openalex-works-v1", baseUrl: "https://api.openalex.org", pathPrefix: "/works", methods: ["GET"], dataClasses: ["public-query"] }],
      "google-scholar": [{ policyId: "google-scholar-serpapi-v1", baseUrl: "https://serpapi.com", pathPrefix: "/search", methods: ["GET"], dataClasses: ["public-query"] }],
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
      for (let attempt = 1; attempt <= this.maxProviderAttempts; attempt += 1) {
        const response = await this.fetchImplementation(url, {
          method: "GET",
          headers: { accept: "application/json", "user-agent": "AutoResearch-Chemistry/2 scholarly-discovery-v2", ...headers },
          signal: controller.signal
        });
        if (response.ok) {
          const text = await response.text();
          if (Buffer.byteLength(text) > this.maxResponseBytes) throw new ScholarlyDiscoveryError("Scholarly provider response exceeded the byte budget", "SCHOLARLY_RESPONSE_TOO_LARGE", { provider });
          let data;
          try { data = JSON.parse(text); } catch { throw new ScholarlyDiscoveryError("Scholarly provider returned invalid JSON", "SCHOLARLY_RESPONSE_INVALID", { provider }); }
          return { data, audit: { provider, urlHash: hash(url.toString()), status: "completed", attempts: attempt, bytes: Buffer.byteLength(text), durationMs: this.clock() - startedAt } };
        }
        const retryable = response.status === 429 || response.status >= 500;
        if (!retryable || attempt === this.maxProviderAttempts) throw new ScholarlyDiscoveryError("Scholarly provider rejected the request", "SCHOLARLY_PROVIDER_REJECTED", { provider, status: response.status, attempts: attempt });
        const retryAfterSeconds = Number(response.headers.get("retry-after") || 0);
        const delay = Math.min(2000, retryAfterSeconds > 0 ? retryAfterSeconds * 1000 : this.retryBaseMs * (2 ** (attempt - 1)));
        if (delay > 0) await new Promise((resolve) => setTimeout(resolve, delay));
      }
      throw new ScholarlyDiscoveryError("Scholarly provider exhausted its retry budget", "SCHOLARLY_PROVIDER_REJECTED", { provider });
    } catch (error) {
      if (error instanceof ScholarlyDiscoveryError) throw error;
      throw new ScholarlyDiscoveryError("Scholarly provider request failed", signal?.aborted ? "SCHOLARLY_REQUEST_CANCELLED" : "SCHOLARLY_PROVIDER_FAILED", { provider });
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
    }
  }

  async resolveFullText(candidate,{signal=null,refreshLinks=false}={}) {
    if(!this.enabled)throw new ScholarlyDiscoveryError('Online discovery is disabled','SCHOLARLY_DISCOVERY_DISABLED');
    const doi=normalizeDoi(candidate.doi);
    let resolved=candidate;
    const resolutionCalls=[];
    if(doi&&!refreshLinks){
      try {
        const url=new URL(`https://api.openalex.org/works/https://doi.org/${doi}`);
        const key=this.openAlexCredentialLoader?await this.openAlexCredentialLoader():null;
        const response=await this.fetchJson('openalex',url,{headers:key?{authorization:`Bearer ${key}`}:{},signal});
        if(normalizeDoi(response.data?.doi)!==doi)throw new ScholarlyDiscoveryError('DOI lookup returned another paper','SCHOLARLY_SOURCE_MISMATCH');
        const record=openAlexCandidate(response.data,1);
        if(record)resolved=mergeCandidate(resolved,record);
        resolutionCalls.push({...response.audit,resultCount:record?1:0});
      }catch(error){
        if(signal?.aborted)throw error;
        resolutionCalls.push({provider:'openalex',status:'failed',code:error.code||'SCHOLARLY_PROVIDER_FAILED'});
      }
    }
    // A title lookup is useful when broad search found only a publisher abstract,
    // or when a record has no DOI. Preserve matching Scholar repository links.
    if((refreshLinks||!resolved.access?.pdfUrl&&!(resolved.access?.locations||[]).some(l=>l.pdfUrl))&&this.googleScholarApiKeyLoader){
      try {
        const found=await this.search({query:candidate.title.slice(0,350),providers:['google-scholar'],maxResults:5,queryPrivacy:'public',researcherConfirmed:true,resolveOpenAccess:false},{signal});
        for(const match of found.candidates)if(sameWork(candidate,match))resolved=mergeCandidate(resolved,match);
        resolutionCalls.push(...found.providerCalls);
      }catch(error){if(signal?.aborted)throw error;resolutionCalls.push({provider:'google-scholar',status:'failed',code:error.code||'SCHOLARLY_PROVIDER_FAILED'});}
    }
    if(resolved.scholar?.clusterId&&this.googleScholarApiKeyLoader){
      try {
        const url=new URL('https://serpapi.com/search');url.searchParams.set('engine','google_scholar');url.searchParams.set('cluster',resolved.scholar.clusterId);url.searchParams.set('num','10');url.searchParams.set('hl','en');url.searchParams.set('api_key',String(await this.googleScholarApiKeyLoader()));
        const found=await this.fetchJson('google-scholar',url,{signal});
        for(const [index,item] of (found.data.organic_results||[]).entries()){const version=googleScholarCandidate(item,index+1);if(version&&sameWork(resolved,version))resolved=mergeCandidate(resolved,version);}
        resolutionCalls.push({...found.audit,resultCount:found.data.organic_results?.length||0});
      }catch(error){if(signal?.aborted)throw error;resolutionCalls.push({provider:'google-scholar',kind:'versions',status:'failed',code:error.code||'SCHOLARLY_PROVIDER_FAILED'});}
    }
    return {...resolved,candidateHash:candidate.candidateHash,accessResolutionCalls:resolutionCalls};
  }

  async citationTrail(candidate,{signal=null}={}) {
    if(!this.enabled)throw new ScholarlyDiscoveryError('Online discovery is disabled','SCHOLARLY_DISCOVERY_DISABLED');
    const doi=normalizeDoi(candidate.doi);
    if(!doi)return {candidates:[],providerCalls:[]};
    const key=this.openAlexCredentialLoader?await this.openAlexCredentialLoader():null;
    const headers=key?{authorization:`Bearer ${key}`}:{},calls=[],candidates=[];
    const work=await this.fetchJson('openalex',new URL(`https://api.openalex.org/works/https://doi.org/${doi}`),{headers,signal});calls.push(work.audit);
    if(normalizeDoi(work.data.doi)!==doi)throw new ScholarlyDiscoveryError('Citation seed does not match DOI','SCHOLARLY_SOURCE_MISMATCH');
    const id=String(work.data.id||'').match(/\/W\d+$/)?.[0]?.slice(1);
    for(const reference of (work.data.referenced_works||[]).slice(0,6)){
      const ref=String(reference).match(/\/W\d+$/)?.[0]?.slice(1);if(!ref)continue;
      try {const found=await this.fetchJson('openalex',new URL(`https://api.openalex.org/works/${ref}`),{headers,signal});calls.push(found.audit);const entry=openAlexCandidate(found.data,candidates.length+1);if(entry)candidates.push(entry);}catch(error){if(signal?.aborted)throw error;calls.push({provider:'openalex',status:'failed',code:error.code});}
    }
    if(id){
      try {const url=new URL('https://api.openalex.org/works');url.searchParams.set('filter',`cites:${id},language:en`);url.searchParams.set('per_page','8');const found=await this.fetchJson('openalex',url,{headers,signal});calls.push(found.audit);for(const item of found.data.results||[]){const entry=openAlexCandidate(item,candidates.length+1);if(entry)candidates.push(entry);}}catch(error){if(signal?.aborted)throw error;calls.push({provider:'openalex',status:'failed',code:error.code});}
    }
    return {candidates:candidates.map(c=>({...c,candidateHash:hash(c)})),providerCalls:calls};
  }

  async search(input, { signal = null } = {}) {
    if (!this.enabled) throw new ScholarlyDiscoveryError("Online literature discovery is disabled", "SCHOLARLY_DISCOVERY_DISABLED");
    const request = validateScholarlyDiscoveryRequest(input);
    if (request.queryVariants.length) {
      const variantResults = await Promise.all(request.queryVariants.map((variant) => this.search({ ...input, query: variant.query, queryVariants: [], resolveOpenAccess: request.resolveOpenAccess }, { signal })));
      const merged = new Map();
      for (let index = 0; index < variantResults.length; index += 1) {
        const variant = request.queryVariants[index];
        for (const candidate of variantResults[index].candidates) {
          const providers = candidate.providers.map((item) => ({ ...item, queryPurpose: variant.purpose }));
          addCandidate(merged,{...candidate,key:candidate.doi?`doi:${candidate.doi}`:`title:${hash(candidate.title.toLowerCase())}`,providers,candidateHash:null});
        }
      }
      const candidates = selectDiverseCandidates(merged.values(), request.maxResults, request.queryVariants.map((variant) => variant.query).join(" ")).map((candidate, index) => ({ ...candidate, rank: index + 1, candidateHash: hash({ ...candidate, rank: index + 1, candidateHash: undefined }) }));
      const providerCalls = variantResults.flatMap((result, index) => result.providerCalls.map((call) => ({ ...call, queryPurpose: request.queryVariants[index].purpose })));
      const result = { adapterVersion: "scholarly-discovery-adapter-v2", queryHash: hash(request.queryVariants.map((variant) => ({ purpose: variant.purpose, queryHash: hash(variant.query) }))), queryPrivacy: "public", informationCutoff: request.informationCutoff, candidates, providerCalls, metadataOnly: true, fullTextRetrieved: false, evidenceEligible: false, formalRecordWrite: false, queryVariants: request.queryVariants };
      if (!scanForSensitiveData(result).safe) throw new ScholarlyDiscoveryError("Scholarly discovery output failed DLP", "SCHOLARLY_OUTPUT_DLP_BLOCKED");
      return { ...result, resultHash: hash(result) };
    }
    const map = new Map();
    const calls = [];
    for (const provider of request.providers) {
      const providerStartedAt = this.clock();
      try {
        if (provider === "crossref" || provider === "chemrxiv") {
          const url = new URL("https://api.crossref.org/v1/works");
          url.searchParams.set("query.bibliographic", request.query);
          url.searchParams.set("rows", String(request.maxResults));
          url.searchParams.set("select", "DOI,title,author,container-title,published,issued,published-online,published-print,URL,type,is-referenced-by-count,score,abstract,link,license");
          const filters = [];
          if (provider === "chemrxiv") filters.push("prefix:10.26434");
          if (request.informationCutoff) filters.push(`until-pub-date:${request.informationCutoff.slice(0, 10)}`);
          if (filters.length) url.searchParams.set("filter", filters.join(","));
          const response = await this.fetchJson(provider, url, { signal });
          const items = response.data?.message?.items;
          if (!Array.isArray(items)) throw new ScholarlyDiscoveryError(`${provider === "chemrxiv" ? "ChemRxiv" : "Crossref"} result envelope is invalid`, "SCHOLARLY_RESPONSE_INVALID", { provider });
          items.slice(0, request.maxResults).forEach((item, index) => {
            const candidate = crossrefCandidate(item, index + 1, provider);
            if (candidate) addCandidate(map,candidate);
          });
          calls.push({ ...response.audit, resultCount: items.length });
        } else if (provider === "openalex") {
          const url = new URL("https://api.openalex.org/works");
          url.searchParams.set("search", request.query);
          url.searchParams.set("per_page", String(request.maxResults));
          url.searchParams.set("select", "id,doi,title,display_name,publication_date,language,type,authorships,primary_location,open_access,best_oa_location,locations,cited_by_count,relevance_score,abstract_inverted_index");
          const openAlexFilters = ["language:en"];
          if (request.informationCutoff) openAlexFilters.push(`from_publication_date:1000-01-01`, `to_publication_date:${request.informationCutoff.slice(0, 10)}`);
          url.searchParams.set("filter", openAlexFilters.join(","));
          const apiKey = this.openAlexCredentialLoader ? await this.openAlexCredentialLoader() : null;
          const response = await this.fetchJson("openalex", url, { headers: apiKey ? { authorization: `Bearer ${apiKey}` } : {}, signal });
          const items = response.data?.results;
          if (!Array.isArray(items)) throw new ScholarlyDiscoveryError("OpenAlex result envelope is invalid", "SCHOLARLY_RESPONSE_INVALID", { provider });
          items.slice(0, request.maxResults).forEach((item, index) => {
            const candidate = openAlexCandidate(item, index + 1);
            if (candidate) addCandidate(map,candidate);
          });
          calls.push({ ...response.audit, resultCount: items.length });
        } else if (provider === "google-scholar") {
          const apiKey = this.googleScholarApiKeyLoader ? await this.googleScholarApiKeyLoader() : null;
          if (!apiKey) throw new ScholarlyDiscoveryError("Google Scholar SerpApi credential is unavailable", "SCHOLARLY_CREDENTIAL_UNAVAILABLE", { provider });
          const url = new URL("https://serpapi.com/search");
          url.searchParams.set("engine", "google_scholar");
          url.searchParams.set("q", request.query);
          url.searchParams.set("num", String(Math.min(request.maxResults, 20)));
          url.searchParams.set("hl", "en");
          if (request.informationCutoff) url.searchParams.set("as_yhi", request.informationCutoff.slice(0, 4));
          url.searchParams.set("api_key", String(apiKey));
          const response = await this.fetchJson(provider, url, { signal });
          const items = response.data?.organic_results;
          if (!Array.isArray(items)) throw new ScholarlyDiscoveryError("Google Scholar SerpApi result envelope is invalid", "SCHOLARLY_RESPONSE_INVALID", { provider });
          items.slice(0, request.maxResults).forEach((item, index) => {
            const candidate = googleScholarCandidate(item, index + 1);
            if (candidate) addCandidate(map,candidate);
          });
          calls.push({ ...response.audit, resultCount: items.length });
        }
      } catch (error) {
        if (error?.code === "SCHOLARLY_REQUEST_CANCELLED") throw error;
        calls.push({ provider, urlHash: null, status: "failed", errorCode: String(error?.code || "SCHOLARLY_PROVIDER_FAILED"), httpStatus: Number(error?.details?.status || 0) || null, bytes: 0, durationMs: this.clock() - providerStartedAt, resultCount: 0 });
      }
    }
    if (!calls.some((call) => call.status === "completed")) {
      throw new ScholarlyDiscoveryError("Every selected scholarly provider failed", "SCHOLARLY_ALL_PROVIDERS_FAILED", { providers: request.providers, failureCodes: calls.map((call) => call.errorCode) });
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
    const candidates = selectDiverseCandidates(map.values(), request.maxResults, request.query)
      .map((candidate, index) => ({
        candidateId: `OLC-${hash({ key: candidate.key, queryHash: request.queryHash }).slice("sha256:".length, "sha256:".length + 24)}`,
        rank: index + 1,
        doi: candidate.doi,
        title: candidate.title,
        language: candidate.language,
        authors: candidate.authors,
        publicationDate: candidate.publicationDate,
        venue: candidate.venue,
        workType: candidate.workType,
        landingUrl: candidate.landingUrl,
        citedByCount: candidate.citedByCount,
        abstractAvailable: candidate.abstractAvailable,
        ...(this.includeAbstractText ? { abstractText: boundedText(candidate.abstractText,1800) } : {}),
        providers: candidate.providers,
        ...(candidate.scholar?{scholar:candidate.scholar}:{}),
        access: candidate.access,
        metadataOnly: true,
        fullTextRetrieved: false,
        evidenceEligible: false,
        candidateHash: hash({ ...candidate, rank: index + 1 })
      }));
    const result = {
      adapterVersion: "scholarly-discovery-adapter-v2",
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
