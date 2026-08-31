import crypto from "node:crypto";
import { resolveAndAuthorizeNetworkEgress } from "./resource-security.mjs";

const MAX_PDF_BYTES = 25 * 1024 * 1024;
const MAX_METADATA_BYTES = 1_000_000;
const OPEN_LICENSE = /^(?:cc0|cc-by(?:-sa|-nc|-nd|-nc-sa|-nc-nd)?|public-domain)(?:-[0-9.]+)?$/i;
const CHEMRXIV_DOI_PREFIX = "10.26434/";
const CAMBRIDGE_ORIGIN = "https://www.cambridge.org";

function hash(value) {
  return `sha256:${crypto.createHash("sha256").update(value).digest("hex")}`;
}

function safePdfUrl(value) {
  try {
    const url = new URL(String(value || ""));
    if (url.protocol !== "https:" || url.username || url.password || url.searchParams.toString().length > 2000) return null;
    return url;
  } catch {
    return null;
  }
}

function normalizeDoi(value) {
  return String(value || "").trim().toLowerCase().replace(/^https?:\/\/(?:dx[.])?doi[.]org\//i, "");
}

function normalizedText(value) {
  return String(value || "").normalize("NFC").replace(/\s+/g, " ").trim();
}

function normalizeOpenLicense(value) {
  const normalized = String(value || "").trim().toLowerCase();
  const creativeCommons = normalized.match(/^https:\/\/creativecommons[.]org\/(?:licenses|publicdomain)\/([^/]+)(?:\/([0-9.]+))?\/?$/i);
  if (creativeCommons) {
    const code = creativeCommons[1] === "zero" ? "cc0" : `cc-${creativeCommons[1]}`;
    return creativeCommons[2] ? `${code}-${creativeCommons[2]}` : code;
  }
  const named = normalized.match(/^cc[ -](by(?:[ -](?:sa|nc|nd|nc[ -]sa|nc[ -]nd))?)[ -]([0-9.]+)(?: license)?$/i);
  if (named) return `cc-${named[1].replaceAll(" ", "-")}-${named[2]}`;
  return normalized;
}

function chemRxivResolutionEligible(candidate) {
  const doi = normalizeDoi(candidate?.doi);
  return candidate?.access?.status === "open"
    && candidate?.access?.source === "chemrxiv"
    && doi.startsWith(CHEMRXIV_DOI_PREFIX)
    && !candidate?.access?.pdfUrl;
}

export class OpenAccessAcquisitionError extends Error {
  constructor(message, code, details = {}) {
    super(message);
    this.name = "OpenAccessAcquisitionError";
    this.code = code;
    this.details = details;
  }
}

export function validateOpenAccessCandidate(candidate) {
  const license = String(candidate?.access?.license || "").trim().toLowerCase();
  const url = safePdfUrl(candidate?.access?.pdfUrl);
  if (candidate?.access?.status !== "open" || !url) throw new OpenAccessAcquisitionError("Candidate has no exact HTTPS open-access PDF", "OPEN_ACCESS_PDF_UNAVAILABLE");
  if (!OPEN_LICENSE.test(license)) throw new OpenAccessAcquisitionError("Candidate does not have an approved open licence", "OPEN_ACCESS_LICENSE_REQUIRED", { license: license || null });
  if (!candidate?.candidateHash || !candidate?.title) throw new OpenAccessAcquisitionError("Candidate provenance is incomplete", "OPEN_ACCESS_CANDIDATE_INVALID");
  return { url, license, candidateHash: candidate.candidateHash, title: String(candidate.title), doi: candidate.doi || null, version: candidate.access.version || null };
}

export class OpenAccessPdfAcquisitionAdapter {
  constructor({ fetchImplementation = globalThis.fetch, egressAuthorizer = resolveAndAuthorizeNetworkEgress, resolver, enabled = false, timeoutMs = 30_000, maxPdfBytes = MAX_PDF_BYTES, clock = () => Date.now() } = {}) {
    this.fetchImplementation = fetchImplementation;
    this.egressAuthorizer = egressAuthorizer;
    this.resolver = resolver;
    this.enabled = enabled;
    this.timeoutMs = timeoutMs;
    this.maxPdfBytes = maxPdfBytes;
    this.clock = clock;
  }

  async resolveChemRxivSource(candidate, signal) {
    const doi = normalizeDoi(candidate?.doi);
    const candidateLicense = normalizeOpenLicense(candidate?.access?.license);
    if (!chemRxivResolutionEligible(candidate) || !candidate?.candidateHash || !candidate?.title) {
      throw new OpenAccessAcquisitionError("ChemRxiv Candidate is not eligible for official metadata resolution", "CHEMRXIV_RESOLUTION_INELIGIBLE");
    }
    if (!OPEN_LICENSE.test(candidateLicense)) {
      throw new OpenAccessAcquisitionError("ChemRxiv Candidate does not have an approved open licence", "OPEN_ACCESS_LICENSE_REQUIRED", { license: candidateLicense || null });
    }
    const metadataUrl = new URL(`/engage/coe/public-api/v1/items/doi/${doi}`, CAMBRIDGE_ORIGIN);
    const metadataPolicy = [{ policyId: `chemrxiv-public-item:${hash(doi).slice(-16)}`, baseUrl: CAMBRIDGE_ORIGIN, pathPrefix: metadataUrl.pathname, methods: ["GET"], dataClasses: ["public-open-metadata"] }];
    await this.egressAuthorizer({ url: metadataUrl.toString(), method: "GET", dataClass: "public-open-metadata" }, metadataPolicy, this.resolver);
    const response = await this.fetchImplementation(metadataUrl, { method: "GET", headers: { accept: "application/json", "user-agent": "AutoResearch-Chemistry/2 chemrxiv-resolution-v1" }, redirect: "manual", signal });
    if (response.status >= 300 && response.status < 400) throw new OpenAccessAcquisitionError("ChemRxiv metadata redirected outside the exact approved URL", "CHEMRXIV_METADATA_REDIRECT_BLOCKED", { status: response.status });
    if (!response.ok) throw new OpenAccessAcquisitionError("ChemRxiv metadata provider rejected the request", "CHEMRXIV_METADATA_REJECTED", { status: response.status });
    const declaredLength = Number(response.headers.get("content-length") || 0);
    if (declaredLength > MAX_METADATA_BYTES) throw new OpenAccessAcquisitionError("ChemRxiv metadata exceeds the byte budget", "CHEMRXIV_METADATA_TOO_LARGE");
    const metadataText = await response.text();
    if (!metadataText || Buffer.byteLength(metadataText) > MAX_METADATA_BYTES) throw new OpenAccessAcquisitionError("ChemRxiv metadata exceeds the byte budget", "CHEMRXIV_METADATA_TOO_LARGE");
    let metadata;
    try { metadata = JSON.parse(metadataText); } catch { throw new OpenAccessAcquisitionError("ChemRxiv metadata is invalid JSON", "CHEMRXIV_METADATA_INVALID"); }
    const resolvedDoi = normalizeDoi(metadata?.doi);
    const resolvedLicense = normalizeOpenLicense(metadata?.license?.url || metadata?.license?.name);
    const assetUrl = safePdfUrl(metadata?.asset?.original?.url);
    const exactAssetPrefix = `/engage/api-gateway/coe/assets/orp/resource/item/${metadata?.id}/original/`;
    const bindingsValid = resolvedDoi === doi
      && normalizedText(metadata?.title) === normalizedText(candidate.title)
      && metadata?.origin === "CHEMRXIV"
      && metadata?.status === "PUBLISHED"
      && metadata?.isLatestVersion === true
      && resolvedLicense === candidateLicense
      && metadata?.asset?.mimeType === "application/pdf"
      && Number(metadata?.asset?.fileSizeBytes) > 0
      && Number(metadata?.asset?.fileSizeBytes) <= this.maxPdfBytes
      && assetUrl?.origin === CAMBRIDGE_ORIGIN
      && assetUrl.pathname.startsWith(exactAssetPrefix)
      && /[.]pdf$/i.test(assetUrl.pathname);
    if (!bindingsValid) throw new OpenAccessAcquisitionError("ChemRxiv metadata does not match the exact Candidate and official PDF boundary", "CHEMRXIV_METADATA_BINDING_MISMATCH");
    return {
      url: assetUrl,
      license: resolvedLicense,
      candidateHash: candidate.candidateHash,
      title: String(candidate.title),
      doi,
      version: `submittedVersion-v${String(metadata.version || "unknown")}`,
      resolution: { metadataResolved: true, metadataUrlHash: hash(metadataUrl.toString()), metadataRecordHash: hash(metadataText), itemIdHash: hash(String(metadata.id)) }
    };
  }

  async acquire(candidate, { researcherConfirmed = false, signal = null } = {}) {
    if (!this.enabled) throw new OpenAccessAcquisitionError("Open-access PDF acquisition is disabled", "OPEN_ACCESS_ACQUISITION_DISABLED");
    if (researcherConfirmed !== true) throw new OpenAccessAcquisitionError("Researcher confirmation is required for PDF acquisition", "OPEN_ACCESS_ACQUISITION_CONFIRMATION_REQUIRED");
    let source = null;
    try { source = { ...validateOpenAccessCandidate(candidate), resolution: { metadataResolved: false, metadataUrlHash: null, metadataRecordHash: null, itemIdHash: null } }; }
    catch (error) {
      if (!chemRxivResolutionEligible(candidate) || error.code !== "OPEN_ACCESS_PDF_UNAVAILABLE") throw error;
    }
    const controller = new AbortController();
    const abort = () => controller.abort(signal?.reason);
    if (signal?.aborted) abort();
    else signal?.addEventListener("abort", abort, { once: true });
    const timer = setTimeout(() => controller.abort(new Error("timeout")), this.timeoutMs);
    const startedAt = this.clock();
    try {
      if (!source) source = await this.resolveChemRxivSource(candidate, controller.signal);
      const policy = [{ policyId: `open-access-pdf:${hash(source.url.origin).slice(-16)}`, baseUrl: source.url.origin, pathPrefix: source.url.pathname, methods: ["GET"], dataClasses: ["public-open-pdf"] }];
      await this.egressAuthorizer({ url: source.url.toString(), method: "GET", dataClass: "public-open-pdf" }, policy, this.resolver);
      const response = await this.fetchImplementation(source.url, { method: "GET", headers: { accept: "application/pdf", "user-agent": "AutoResearch-Chemistry/2 open-access-acquisition-v2" }, redirect: "manual", signal: controller.signal });
      if (response.status >= 300 && response.status < 400) throw new OpenAccessAcquisitionError("Open-access PDF redirected outside the exact approved URL", "OPEN_ACCESS_REDIRECT_BLOCKED", { status: response.status });
      if (!response.ok) throw new OpenAccessAcquisitionError("Open-access PDF provider rejected the request", "OPEN_ACCESS_PROVIDER_REJECTED", { status: response.status });
      const declaredLength = Number(response.headers.get("content-length") || 0);
      if (declaredLength > this.maxPdfBytes) throw new OpenAccessAcquisitionError("Open-access PDF exceeds the byte budget", "OPEN_ACCESS_PDF_TOO_LARGE");
      const bytes = Buffer.from(await response.arrayBuffer());
      if (!bytes.length || bytes.length > this.maxPdfBytes) throw new OpenAccessAcquisitionError("Open-access PDF exceeds the byte budget", "OPEN_ACCESS_PDF_TOO_LARGE");
      if (!bytes.subarray(0, 1024).toString("latin1").includes("%PDF-")) throw new OpenAccessAcquisitionError("Open-access response is not a PDF", "OPEN_ACCESS_PDF_INVALID");
      const receipt = {
        adapterVersion: "open-access-pdf-acquisition-v2",
        candidateHash: source.candidateHash,
        sourceUrlHash: hash(source.url.toString()),
        license: source.license,
        version: source.version,
        bytes: bytes.length,
        sha256: hash(bytes),
        durationMs: this.clock() - startedAt,
        redirectFollowed: false,
        credentialUsed: false,
        ...source.resolution,
        evidenceWritten: false,
        formalRecordWrite: false
      };
      return { bytes, receipt: { ...receipt, receiptHash: hash(JSON.stringify(receipt)) } };
    } catch (error) {
      if (error instanceof OpenAccessAcquisitionError) throw error;
      throw new OpenAccessAcquisitionError("Open-access PDF request failed", signal?.aborted ? "OPEN_ACCESS_ACQUISITION_CANCELLED" : "OPEN_ACCESS_PROVIDER_FAILED");
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
    }
  }
}
