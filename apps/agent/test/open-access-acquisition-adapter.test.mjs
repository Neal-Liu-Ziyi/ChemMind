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
