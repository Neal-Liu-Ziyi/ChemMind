import crypto from "node:crypto";
import { resolveAndAuthorizeNetworkEgress } from "./resource-security.mjs";
import {accessLocations} from './literature-access.mjs';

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

export function validateOpenAccessCandidate(candidate,{allowPublicReading=false}={}) {
  const license = normalizeOpenLicense(candidate?.access?.license)||null;
  const url = safePdfUrl(candidate?.access?.pdfUrl);
  const indexedPublicCopy=allowPublicReading&&candidate?.access?.status!=='closed'&&['openalex','unpaywall','google-scholar','crossref','chemrxiv','repository-metadata'].includes(candidate?.access?.source);
  if ((!indexedPublicCopy&&candidate?.access?.status !== "open") || !url) throw new OpenAccessAcquisitionError("Candidate has no exact HTTPS open-access PDF", "OPEN_ACCESS_PDF_UNAVAILABLE");
  if (!OPEN_LICENSE.test(license||'')&&!indexedPublicCopy) throw new OpenAccessAcquisitionError("Candidate does not have an approved open licence", "OPEN_ACCESS_LICENSE_REQUIRED", { license });
  if (!candidate?.candidateHash || !candidate?.title) throw new OpenAccessAcquisitionError("Candidate provenance is incomplete", "OPEN_ACCESS_CANDIDATE_INVALID");
  return { url, license, accessBasis:OPEN_LICENSE.test(license||'')?'open-license':'publicly-indexed-copy', candidateHash: candidate.candidateHash, title: String(candidate.title), doi: candidate.doi || null, version: candidate.access.version || null };
}

export class OpenAccessPdfAcquisitionAdapter {
  constructor({ fetchImplementation = globalThis.fetch, egressAuthorizer = resolveAndAuthorizeNetworkEgress, resolver, enabled = false, allowPublicReading=false, timeoutMs = 30_000, maxPdfBytes = MAX_PDF_BYTES, clock = () => Date.now() } = {}) {
    this.fetchImplementation = fetchImplementation;
    this.egressAuthorizer = egressAuthorizer;
    this.resolver = resolver;
    this.enabled = enabled;
    this.allowPublicReading=allowPublicReading;
    this.rateLimitedOrigins=new Map();
    this.timeoutMs = timeoutMs;
    this.maxPdfBytes = maxPdfBytes;
    this.clock = clock;
  }

  async fetchPublic(url,signal,accept='application/pdf') {
    let current=new URL(url),redirects=0;
    const requestSignal=this.allowPublicReading?AbortSignal.any([signal,AbortSignal.timeout(Math.min(this.timeoutMs,12000))]):signal;
    const seen=new Set();
    while(true){
      if((this.rateLimitedOrigins.get(current.origin)||0)>Date.now())throw new OpenAccessAcquisitionError('Public source is rate limited','OPEN_ACCESS_RATE_LIMITED',{status:429});
      if(seen.has(current.toString()))throw new OpenAccessAcquisitionError('Public source redirect loop','OPEN_ACCESS_REDIRECT_BLOCKED');
      seen.add(current.toString());
      const policy=[{policyId:`public-literature:${hash(current.origin).slice(-16)}`,baseUrl:current.origin,pathPrefix:current.pathname,methods:['GET'],dataClasses:['public-open-pdf']}];
      await this.egressAuthorizer({url:current.toString(),method:'GET',dataClass:'public-open-pdf'},policy,this.resolver);
      const response=await this.fetchImplementation(current,{method:'GET',headers:{accept,'user-agent':'AutoResearch-Chemistry/3 public-literature-reading'},redirect:'manual',credentials:'omit',signal:requestSignal});
      if(response.status>=300&&response.status<400){
        await response.body?.cancel();
        if(!this.allowPublicReading||redirects>=5)throw new OpenAccessAcquisitionError('Public PDF redirect not followed','OPEN_ACCESS_REDIRECT_BLOCKED',{status:response.status});
        const next=safePdfUrl(new URL(response.headers.get('location')||'',current).toString());
        if(!next)throw new OpenAccessAcquisitionError('Invalid public source redirect','OPEN_ACCESS_REDIRECT_BLOCKED');
        current=next;redirects++;continue;
      }
      if(!response.ok){
        await response.body?.cancel();
        if(response.status===429){const retryAfter=response.headers.get('retry-after');const seconds=Number(retryAfter);const delay=retryAfter&&Number.isFinite(seconds)?seconds*1000:retryAfter&&Number.isFinite(Date.parse(retryAfter))?Date.parse(retryAfter)-Date.now():60000;this.rateLimitedOrigins.set(current.origin,Date.now()+Math.max(1000,delay));throw new OpenAccessAcquisitionError('Public source is rate limited','OPEN_ACCESS_RATE_LIMITED',{status:429});}
        throw new OpenAccessAcquisitionError('Public source request failed','OPEN_ACCESS_PROVIDER_REJECTED',{status:response.status});
      }
      return {response,url:current,redirects};
    }
  }

  async boundedBody(response,limit,code) {
    if(Number(response.headers.get('content-length')||0)>limit){await response.body?.cancel();throw new OpenAccessAcquisitionError('Source exceeds byte budget',code);}
    const chunks=[];let length=0;
    for await(const chunk of response.body||[]){length+=chunk.length;if(length>limit)throw new OpenAccessAcquisitionError('Source exceeds byte budget',code);chunks.push(Buffer.from(chunk));}
    return Buffer.concat(chunks);
  }

  async resolveRepositoryPage(candidate,location,signal) {
    const landing=safePdfUrl(location.bestUrl);
    if(!landing)throw new OpenAccessAcquisitionError('No public source page','OPEN_ACCESS_PDF_UNAVAILABLE');
    const fetched=await this.fetchPublic(landing,signal,'text/html');
    const html=(await this.boundedBody(fetched.response,MAX_METADATA_BYTES,'OPEN_ACCESS_METADATA_TOO_LARGE')).toString('utf8');
    const decode=value=>String(value||'').replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&lt;/g,'<').replace(/&gt;/g,'>');
    const meta=new Map();
    for(const tag of html.match(/<meta\b[^>]*>/gi)||[]){
      const attrs=Object.fromEntries([...tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map(match=>[match[1].toLowerCase(),decode(match[2]??match[3])]));
      const name=(attrs.name||attrs.property||'').toLowerCase();
      if(name&&attrs.content)meta.set(name,attrs.content);
    }
    const doi=normalizeDoi(meta.get('citation_doi')||meta.get('dc.identifier')||'');
    const title=normalizedText(meta.get('citation_title')||meta.get('dc.title')).toLowerCase().replace(/[^\p{L}\p{N}]+/gu,'');
    const expected=normalizedText(candidate.title).toLowerCase().replace(/[^\p{L}\p{N}]+/gu,'');
    if(candidate.doi&&doi.startsWith('10.')&&doi!==normalizeDoi(candidate.doi)||!(candidate.doi&&doi===normalizeDoi(candidate.doi)||title&&title===expected))throw new OpenAccessAcquisitionError('Source page does not match selected paper','OPEN_ACCESS_SOURCE_MISMATCH');
    const pdf=safePdfUrl(meta.get('citation_pdf_url')?new URL(meta.get('citation_pdf_url'),fetched.url).toString():null);
    if(!pdf)throw new OpenAccessAcquisitionError('Source page has no PDF link','OPEN_ACCESS_PDF_UNAVAILABLE');
    const accepted=/(?:Accepted Version|author accepted manuscript)/i.test(html);
    return {...location,source:'repository-metadata',status:'open',pdfUrl:pdf.toString(),bestUrl:fetched.url.toString(),license:null,version:accepted?'acceptedVersion':location.version||null};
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
    if(!this.allowPublicReading){
      try { source = { ...validateOpenAccessCandidate(candidate), resolution: { metadataResolved: false, metadataUrlHash: null, metadataRecordHash: null, itemIdHash: null } }; }
      catch (error) {if (!chemRxivResolutionEligible(candidate) || error.code !== "OPEN_ACCESS_PDF_UNAVAILABLE") throw error;}
    }
    const controller = new AbortController();
    const abort = () => controller.abort(signal?.reason);
    if (signal?.aborted) abort();
    else signal?.addEventListener("abort", abort, { once: true });
    const timer = setTimeout(() => controller.abort(new Error("timeout")), this.timeoutMs);
    const startedAt = this.clock();
    try {
      const attempts=[];let fetched,bytes;
      if(this.allowPublicReading){
        let lastError;
        const locations=accessLocations(candidate.access).filter(l=>l.status!=='closed').flatMap(location=>{
          const url=safePdfUrl(location.pdfUrl);
          // EPrints exposes the same record/revision/file in its canonical namespace.
          // Try that namespace first for legacy repository URLs returned by indexes.
          if(url&&/^(?:discovery|eprints|eprint)[.]/i.test(url.hostname)&&/^\/\d+\/\d+\/[^/]+\.pdf$/i.test(url.pathname))return [{...location,pdfUrl:new URL(`/id/eprint${url.pathname}`,url.origin).toString(),license:null,version:null,linkRecovery:'eprints-canonical-path'},location];
          return [location];
        });
        for(let location of locations.slice(0,4)){
          try {
            if(!location.pdfUrl&&chemRxivResolutionEligible({...candidate,access:location}))source=await this.resolveChemRxivSource({...candidate,access:location},controller.signal);
            else {
              if(!location.pdfUrl)location=await this.resolveRepositoryPage(candidate,location,controller.signal);
              source={...validateOpenAccessCandidate({...candidate,access:location},{allowPublicReading:true}),resolution:{metadataResolved:location.source==='repository-metadata',...(location.linkRecovery?{linkRecovery:location.linkRecovery}:{})}};
            }
            try {fetched=await this.fetchPublic(source.url,controller.signal);}
            catch(error){
              // EPrints repositories can retire legacy /record/file/ URLs without
              // redirects. Resolve the canonical record, verify its DOI/title,
              // and follow only the PDF URL actually advertised by that record.
              const legacy=/^\/(\d+)\/\d+\/[^/]+\.pdf$/i.exec(source.url.pathname);
              if(error.code!=='OPEN_ACCESS_PROVIDER_REJECTED'||error.details?.status!==404||!legacy)throw error;
              const recordUrl=new URL(`/id/eprint/${legacy[1]}/`,source.url.origin);
              try {
                const linked=await this.resolveRepositoryPage(candidate,{...location,bestUrl:recordUrl.toString()},controller.signal);
                source={...validateOpenAccessCandidate({...candidate,access:linked},{allowPublicReading:true}),resolution:{metadataResolved:true}};
              }catch(metadataError){
                if(metadataError.code!=='OPEN_ACCESS_PROVIDER_REJECTED'||![403,429].includes(metadataError.details?.status))throw metadataError;
                // Some EPrints sites restrict HTML automation but serve the public
                // file. Preserve the same record, revision and filename under the
                // canonical namespace; do not infer a licence or manuscript version.
                source={...source,url:new URL(`/id/eprint${source.url.pathname}`,source.url.origin),license:null,version:null,accessBasis:'publicly-indexed-copy',resolution:{metadataResolved:false,linkRecovery:'eprints-canonical-path'}};
              }
              fetched=await this.fetchPublic(source.url,controller.signal);
            }
            bytes=await this.boundedBody(fetched.response,this.maxPdfBytes,'OPEN_ACCESS_PDF_TOO_LARGE');
            if(!bytes.subarray(0,1024).toString('latin1').includes('%PDF-')){
              if(!/text\/html/i.test(fetched.response.headers.get('content-type')||''))throw new OpenAccessAcquisitionError('Public source returned a webpage rather than PDF','OPEN_ACCESS_PDF_INVALID');
              const linked=await this.resolveRepositoryPage(candidate,{...location,bestUrl:fetched.url.toString()},controller.signal);
              source={...validateOpenAccessCandidate({...candidate,access:linked},{allowPublicReading:true}),resolution:{metadataResolved:true}};
              fetched=await this.fetchPublic(source.url,controller.signal);
              bytes=await this.boundedBody(fetched.response,this.maxPdfBytes,'OPEN_ACCESS_PDF_TOO_LARGE');
              if(!bytes.subarray(0,1024).toString('latin1').includes('%PDF-'))throw new OpenAccessAcquisitionError('Source link did not return a PDF','OPEN_ACCESS_PDF_INVALID');
            }
            break;
          }catch(error){
            if(controller.signal.aborted)throw error;
            attempts.push({urlHash:hash(location.pdfUrl||location.bestUrl||''),code:error.code||'OPEN_ACCESS_PROVIDER_FAILED',status:error.details?.status||null});
            lastError=error;source=null;bytes=null;
          }
        }
        if(!source||!bytes){if(lastError){lastError.details={...lastError.details,attempts};throw lastError;}throw new OpenAccessAcquisitionError('No publicly indexed full text found','OPEN_ACCESS_PDF_UNAVAILABLE');}
      }else{
        if (!source) source = await this.resolveChemRxivSource(candidate, controller.signal);
        fetched=await this.fetchPublic(source.url,controller.signal);
        bytes=await this.boundedBody(fetched.response,this.maxPdfBytes,'OPEN_ACCESS_PDF_TOO_LARGE');
      }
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
        redirectFollowed: fetched.redirects>0,
        ...(this.allowPublicReading?{sourceUrl:fetched.url.toString(),accessBasis:source.accessBasis||'open-license',reuseLicenseKnown:!!source.license,alternativeAttempts:attempts}:{}),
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
