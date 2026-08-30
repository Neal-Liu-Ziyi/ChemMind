import crypto from "node:crypto";
import { resolveAndAuthorizeNetworkEgress } from "./resource-security.mjs";

const MAX_PDF_BYTES = 25 * 1024 * 1024;
const OPEN_LICENSE = /^(?:cc0|cc-by(?:-sa|-nc|-nd|-nc-sa|-nc-nd)?|public-domain)(?:-[0-9.]+)?$/i;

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

  async acquire(candidate, { researcherConfirmed = false, signal = null } = {}) {
    if (!this.enabled) throw new OpenAccessAcquisitionError("Open-access PDF acquisition is disabled", "OPEN_ACCESS_ACQUISITION_DISABLED");
    if (researcherConfirmed !== true) throw new OpenAccessAcquisitionError("Researcher confirmation is required for PDF acquisition", "OPEN_ACCESS_ACQUISITION_CONFIRMATION_REQUIRED");
    const source = validateOpenAccessCandidate(candidate);
    const policy = [{ policyId: `open-access-pdf:${hash(source.url.origin).slice(-16)}`, baseUrl: source.url.origin, pathPrefix: source.url.pathname, methods: ["GET"], dataClasses: ["public-open-pdf"] }];
    await this.egressAuthorizer({ url: source.url.toString(), method: "GET", dataClass: "public-open-pdf" }, policy, this.resolver);
    const controller = new AbortController();
    const abort = () => controller.abort(signal?.reason);
    if (signal?.aborted) abort();
    else signal?.addEventListener("abort", abort, { once: true });
    const timer = setTimeout(() => controller.abort(new Error("timeout")), this.timeoutMs);
    const startedAt = this.clock();
    try {
      const response = await this.fetchImplementation(source.url, { method: "GET", headers: { accept: "application/pdf", "user-agent": "AutoResearch-Chemistry/2 open-access-acquisition-v1" }, redirect: "manual", signal: controller.signal });
      if (response.status >= 300 && response.status < 400) throw new OpenAccessAcquisitionError("Open-access PDF redirected outside the exact approved URL", "OPEN_ACCESS_REDIRECT_BLOCKED", { status: response.status });
      if (!response.ok) throw new OpenAccessAcquisitionError("Open-access PDF provider rejected the request", "OPEN_ACCESS_PROVIDER_REJECTED", { status: response.status });
      const declaredLength = Number(response.headers.get("content-length") || 0);
      if (declaredLength > this.maxPdfBytes) throw new OpenAccessAcquisitionError("Open-access PDF exceeds the byte budget", "OPEN_ACCESS_PDF_TOO_LARGE");
      const bytes = Buffer.from(await response.arrayBuffer());
      if (!bytes.length || bytes.length > this.maxPdfBytes) throw new OpenAccessAcquisitionError("Open-access PDF exceeds the byte budget", "OPEN_ACCESS_PDF_TOO_LARGE");
      if (!bytes.subarray(0, 1024).toString("latin1").includes("%PDF-")) throw new OpenAccessAcquisitionError("Open-access response is not a PDF", "OPEN_ACCESS_PDF_INVALID");
      const receipt = {
        adapterVersion: "open-access-pdf-acquisition-v1",
        candidateHash: source.candidateHash,
        sourceUrlHash: hash(source.url.toString()),
        license: source.license,
        version: source.version,
        bytes: bytes.length,
        sha256: hash(bytes),
        durationMs: this.clock() - startedAt,
        redirectFollowed: false,
        credentialUsed: false,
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
