import assert from "node:assert/strict";
import test from "node:test";
import { OpenAccessPdfAcquisitionAdapter, validateOpenAccessCandidate } from "../src/index.mjs";

const candidate = {
  title: "Open chemistry article",
  doi: "10.1000/open",
  candidateHash: "sha256:candidate",
  access: {
    status: "open",
    pdfUrl: "https://repository.example/article.pdf",
    license: "cc-by",
    version: "acceptedVersion"
  }
};

test("Open-access acquisition checks exact URL, licence, byte bound and PDF header", async () => {
  const calls = [];
  const bytes = Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n");
  const adapter = new OpenAccessPdfAcquisitionAdapter({
    enabled: true,
    egressAuthorizer: async (request, policies) => calls.push({ request, policies }),
    fetchImplementation: async (_url, options) => {
      assert.equal(options.redirect, "manual");
      return new Response(bytes, { status: 200, headers: { "content-type": "application/pdf", "content-length": String(bytes.length) } });
    }
  });
  const result = await adapter.acquire(candidate, { researcherConfirmed: true });
  assert.equal(result.bytes.equals(bytes), true);
  assert.equal(result.receipt.adapterVersion, "open-access-pdf-acquisition-v2");
  assert.equal(result.receipt.metadataResolved, false);
  assert.equal(result.receipt.license, "cc-by");
  assert.equal(result.receipt.credentialUsed, false);
  assert.equal(result.receipt.evidenceWritten, false);
  assert.equal(result.receipt.formalRecordWrite, false);
  assert.match(result.receipt.sha256, /^sha256:/);
  assert.equal(calls[0].request.dataClass, "public-open-pdf");
  assert.equal(calls[0].policies[0].baseUrl, "https://repository.example");
  assert.equal(calls[0].policies[0].pathPrefix, "/article.pdf");
});

test("Open-access acquisition fails closed on missing licence, confirmation and redirects", async () => {
  assert.throws(() => validateOpenAccessCandidate({ ...candidate, access: { ...candidate.access, license: null } }), (error) => error.code === "OPEN_ACCESS_LICENSE_REQUIRED");
  assert.throws(() => validateOpenAccessCandidate({ ...candidate, access: { ...candidate.access, pdfUrl: "http://repository.example/article.pdf" } }), (error) => error.code === "OPEN_ACCESS_PDF_UNAVAILABLE");
  const adapter = new OpenAccessPdfAcquisitionAdapter({
    enabled: true,
    egressAuthorizer: async () => {},
    fetchImplementation: async () => new Response(null, { status: 302, headers: { location: "https://other.example/article.pdf" } })
  });
  await assert.rejects(adapter.acquire(candidate), (error) => error.code === "OPEN_ACCESS_ACQUISITION_CONFIRMATION_REQUIRED");
  await assert.rejects(adapter.acquire(candidate, { researcherConfirmed: true }), (error) => error.code === "OPEN_ACCESS_REDIRECT_BLOCKED");
});

const chemRxivCandidate = {
  title: "Machine Learning-Guided Catalyst Selection Reveals Nickel's Advantages Over Palladium in Suzuki-Miyaura Cross-Coupling",
  doi: "10.26434/chemrxiv-2025-9tpkv",
  candidateHash: "sha256:chemrxiv-candidate",
  access: { status: "open", source: "chemrxiv", pdfUrl: null, license: "cc-by-4.0", version: "submittedVersion" }
};

function chemRxivMetadata(overrides = {}) {
  return {
    id: "6939438cbc44e47cf48d3b17",
    doi: chemRxivCandidate.doi,
    title: chemRxivCandidate.title,
    origin: "CHEMRXIV",
    status: "PUBLISHED",
    isLatestVersion: true,
    version: "1",
    license: { name: "CC BY 4.0", url: "https://creativecommons.org/licenses/by/4.0/" },
    asset: { mimeType: "application/pdf", fileSizeBytes: 1000, original: { url: "https://www.cambridge.org/engage/api-gateway/coe/assets/orp/resource/item/6939438cbc44e47cf48d3b17/original/machine-learning-guided-catalyst-selection-reveals-nickel-s-advantages-over-palladium-in-suzuki-miyaura-cross-coupling.pdf" } },
    ...overrides
  };
}

test("ChemRxiv acquisition resolves one exact official PDF from DOI metadata", async () => {
  const bytes = Buffer.from("%PDF-1.4\nresolved ChemRxiv PDF\n%%EOF\n");
  const requests = [];
  const adapter = new OpenAccessPdfAcquisitionAdapter({
    enabled: true,
    egressAuthorizer: async (request, policies) => requests.push({ request, policies }),
    fetchImplementation: async (url, options) => {
      assert.equal(options.redirect, "manual");
      if (String(url).includes("/public-api/v1/items/doi/")) return new Response(JSON.stringify(chemRxivMetadata()), { status: 200, headers: { "content-type": "application/json" } });
      return new Response(bytes, { status: 200, headers: { "content-type": "application/pdf", "content-length": String(bytes.length) } });
    }
  });
  const result = await adapter.acquire(chemRxivCandidate, { researcherConfirmed: true });
  assert.equal(result.bytes.equals(bytes), true);
  assert.equal(result.receipt.adapterVersion, "open-access-pdf-acquisition-v2");
  assert.equal(result.receipt.metadataResolved, true);
  assert.equal(result.receipt.license, "cc-by-4.0");
  assert.equal(result.receipt.version, "submittedVersion-v1");
  assert.match(result.receipt.metadataUrlHash, /^sha256:/);
  assert.match(result.receipt.metadataRecordHash, /^sha256:/);
  assert.deepEqual(requests.map((entry) => entry.request.dataClass), ["public-open-metadata", "public-open-pdf"]);
  assert.equal(requests[0].policies[0].baseUrl, "https://www.cambridge.org");
  assert.match(requests[1].policies[0].pathPrefix, /^\/engage\/api-gateway\/coe\/assets\/orp\/resource\/item\/6939438/);
});

test("ChemRxiv resolution rejects DOI, title, licence or official asset drift before PDF access", async () => {
  let pdfRequested = false;
  const adapter = new OpenAccessPdfAcquisitionAdapter({
    enabled: true,
    egressAuthorizer: async () => {},
    fetchImplementation: async (url) => {
      if (String(url).includes("/public-api/v1/items/doi/")) return new Response(JSON.stringify(chemRxivMetadata({ license: { name: "CC BY-NC 4.0", url: "https://creativecommons.org/licenses/by-nc/4.0/" } })), { status: 200 });
      pdfRequested = true;
      return new Response(Buffer.from("%PDF-1.4"), { status: 200 });
    }
  });
  await assert.rejects(adapter.acquire(chemRxivCandidate, { researcherConfirmed: true }), (error) => error.code === "CHEMRXIV_METADATA_BINDING_MISMATCH");
  assert.equal(pdfRequested, false);
});
