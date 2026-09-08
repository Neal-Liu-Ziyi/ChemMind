import assert from "node:assert/strict";
import test from "node:test";
import {
  ScholarlyDiscoveryAdapter,
  validateScholarlyDiscoveryRequest
} from "../src/index.mjs";

function jsonResponse(value, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "content-type": "application/json" }
  });
}

test('Scholar preserves PDF-looking HTML resources and version identifiers',async()=>{
  const adapter=new ScholarlyDiscoveryAdapter({enabled:true,egressAuthorizer:async()=>{},googleScholarApiKeyLoader:async()=>'fixture-key',fetchImplementation:async()=>jsonResponse({organic_results:[{title:'Esterification of benzoic acid in microwave tubular flow reactor',link:'https://publisher.example/abstract',resources:[{file_format:'HTML',link:'https://repository.example/article.pdf'},{file_format:'HTML',link:'https://repository.example/record/1'}],inline_links:{versions:{cluster_id:'123456'},cited_by:{cites_id:'123456'}}}]})});
  const result=await adapter.search({query:'"benzoic acid" esterification',providers:['google-scholar'],queryPrivacy:'public',researcherConfirmed:true,resolveOpenAccess:false});
  assert.equal(result.candidates[0].access.pdfUrl,'https://repository.example/article.pdf');assert.equal(result.candidates[0].scholar.clusterId,'123456');assert.ok(result.candidates[0].access.locations.some(l=>l.bestUrl==='https://repository.example/record/1'));
});

test('Scholar versions lookup uses cluster without q and keeps only matching paper versions',async()=>{
  const requests=[];const title='Esterification of benzoic acid in microwave tubular flow reactor';
  const adapter=new ScholarlyDiscoveryAdapter({enabled:true,egressAuthorizer:async()=>{},googleScholarApiKeyLoader:async()=>'fixture-key',fetchImplementation:async url=>{requests.push(url);return jsonResponse({organic_results:[{title,resources:[{file_format:'PDF',link:'https://repository.example/accepted.pdf'}]},{title:'Unrelated catalysis paper',resources:[{file_format:'PDF',link:'https://repository.example/wrong.pdf'}]}]});}});
  const result=await adapter.resolveFullText({title,candidateHash:'original-hash',authors:[],providers:[],scholar:{clusterId:'123456'},access:{status:'unknown',source:'google-scholar',pdfUrl:'https://publisher.example/paper.pdf'}});
  assert.equal(requests.length,1);assert.equal(requests[0].searchParams.get('cluster'),'123456');assert.equal(requests[0].searchParams.has('q'),false);assert.ok(result.access.locations.some(l=>l.pdfUrl==='https://repository.example/accepted.pdf'));assert.equal(JSON.stringify(result.access).includes('wrong.pdf'),false);assert.equal(result.candidateHash,'original-hash');
});

test("Scholarly Discovery merges Crossref, OpenAlex and Unpaywall into non-evidentiary candidates", async () => {
  const requests = [];
  const egress = [];
  const adapter = new ScholarlyDiscoveryAdapter({
    enabled: true,
    egressAuthorizer: async (request, allowlist) => {
      egress.push({ request, policyId: allowlist[0].policyId });
      return { policyId: allowlist[0].policyId };
    },
    openAlexCredentialLoader: async () => "openalex-secret",
    unpaywallEmailLoader: async () => "researcher@example.org",
    fetchImplementation: async (url, options) => {
      requests.push({ url: url.toString(), headers: options.headers });
      if (url.hostname === "api.crossref.org") {
        return jsonResponse({ message: { items: [{
          DOI: "10.1000/suzuki.1",
          title: ["Source-grounded Suzuki coupling optimization"],
          author: [{ given: "Ada", family: "Chemist" }],
          "container-title": ["Journal of Test Chemistry"],
          published: { "date-parts": [[2025, 4, 2]] },
          URL: "https://doi.org/10.1000/suzuki.1",
          type: "journal-article",
          "is-referenced-by-count": 14,
          score: 21.5,
          abstract: "<jats:p>Copyrighted abstract is not persisted.</jats:p>"
        }] } });
      }
      if (url.hostname === "api.openalex.org") {
        assert.equal(options.headers.authorization, "Bearer openalex-secret");
        return jsonResponse({ results: [{
          id: "https://openalex.org/W123",
          doi: "https://doi.org/10.1000/suzuki.1",
          title: "Source-grounded Suzuki coupling optimization",
          publication_date: "2025-04-02",
          type: "article",
          authorships: [{ author: { display_name: "Ada Chemist" } }],
          primary_location: { source: { display_name: "Journal of Test Chemistry" }, landing_page_url: "https://publisher.example/article" },
          open_access: { is_oa: true, oa_status: "green" },
          best_oa_location: { landing_page_url: "https://repository.example/article", pdf_url: "https://repository.example/article.pdf", license: "cc-by", version: "acceptedVersion" },
          cited_by_count: 16,
          relevance_score: 18.2,
          abstract_inverted_index: { source: [0] }
        }] });
      }
      assert.equal(url.hostname, "api.unpaywall.org");
      return jsonResponse({
        doi: "10.1000/suzuki.1",
        is_oa: true,
        oa_status: "green",
        best_oa_location: {
          url_for_landing_page: "https://repository.example/article",
          url_for_pdf: "https://repository.example/article.pdf",
          license: "cc-by",
          version: "acceptedVersion"
        }
      });
    }
  });
  const result = await adapter.search({
    query: "Suzuki coupling palladium ligand optimization",
    queryPrivacy: "public",
    providers: ["crossref", "openalex"],
    maxResults: 5,
    resolveOpenAccess: true,
    informationCutoff: "2026-08-30T00:00:00.000Z",
    researcherConfirmed: true
  });
  assert.equal(result.candidates.length, 1);
  assert.equal(result.candidates[0].doi, "10.1000/suzuki.1");
  assert.equal(result.candidates[0].language, "en");
  assert.deepEqual(result.candidates[0].providers.map((item) => item.provider), ["crossref", "openalex"]);
  assert.equal(result.candidates[0].access.source, "unpaywall");
  assert.equal(result.candidates[0].access.status, "open");
  assert.equal(result.candidates[0].metadataOnly, true);
  assert.equal(result.candidates[0].fullTextRetrieved, false);
  assert.equal(result.candidates[0].evidenceEligible, false);
  assert.equal(result.formalRecordWrite, false);
  assert.equal(JSON.stringify(result).includes("Copyrighted abstract"), false);
  assert.equal(JSON.stringify(result).includes("researcher@example.org"), false);
  assert.equal(JSON.stringify(result).includes("openalex-secret"), false);
  assert.deepEqual(egress.map((item) => [item.policyId, item.request.dataClass]), [
    ["crossref-works-v1", "public-query"],
    ["openalex-works-v1", "public-query"],
    ["unpaywall-doi-v2", "public-doi"]
  ]);
  assert.equal(requests.length, 3);
  assert.match(result.resultHash, /^sha256:/);
});

test("Scholarly Discovery treats ChemRxiv as an open preprint source with explicit licence", async () => {
  let requestedUrl;
  let policyId;
  const adapter = new ScholarlyDiscoveryAdapter({
    enabled: true,
    egressAuthorizer: async (_request, allowlist) => { policyId = allowlist[0].policyId; },
    fetchImplementation: async (url) => {
      requestedUrl = new URL(url);
      return jsonResponse({ message: { items: [{
        DOI: "10.26434/chemrxiv-2026-example-v1",
        title: ["Open chemistry reaction optimization preprint"],
        author: [{ given: "Ada", family: "Chemist" }],
        published: { "date-parts": [[2026, 8, 1]] },
        URL: "https://doi.org/10.26434/chemrxiv-2026-example-v1",
        type: "posted-content",
        score: 12,
        link: [{ URL: "https://chemrxiv.org/engage/api-gateway/chemrxiv/assets/orp/resource/item/example/original/manuscript.pdf", "content-type": "application/pdf" }],
        license: [{ URL: "https://creativecommons.org/licenses/by/4.0/" }]
      }] } });
    }
  });
  const result = await adapter.search({
    query: "reaction optimization catalyst",
    queryPrivacy: "public",
    providers: ["chemrxiv"],
    maxResults: 5,
    resolveOpenAccess: false,
    informationCutoff: "2026-08-30T00:00:00.000Z",
    researcherConfirmed: true
  });
  const candidate = result.candidates[0];
  assert.equal(result.adapterVersion, "scholarly-discovery-adapter-v2");
  assert.equal(policyId, "chemrxiv-crossref-works-v1");
  assert.match(requestedUrl.searchParams.get("filter"), /prefix:10[.]26434/);
  assert.match(requestedUrl.searchParams.get("filter"), /until-pub-date:2026-08-30/);
  assert.equal(candidate.providers[0].provider, "chemrxiv");
  assert.equal(candidate.venue, "ChemRxiv");
  assert.equal(candidate.workType, "preprint-not-peer-reviewed");
  assert.equal(candidate.access.status, "open");
  assert.equal(candidate.access.source, "chemrxiv");
  assert.equal(candidate.access.license, "cc-by-4.0");
  assert.equal(candidate.access.version, "submittedVersion");
  assert.match(candidate.access.pdfUrl, /^https:\/\/chemrxiv[.]org\//);
  assert.equal(candidate.metadataOnly, true);
  assert.equal(candidate.evidenceEligible, false);
});

test("Scholarly Discovery preserves successful providers when another provider is rate limited", async () => {
  const adapter = new ScholarlyDiscoveryAdapter({
    enabled: true,
    retryBaseMs: 0,
    egressAuthorizer: async () => {},
    fetchImplementation: async (url) => {
      if (url.hostname === "api.crossref.org") return jsonResponse({ message: "rate limited" }, 429);
      return jsonResponse({ results: [{
        id: "https://openalex.org/W-RATE-LIMIT-FALLBACK",
        doi: "https://doi.org/10.1000/openalex-only",
        title: "OpenAlex result retained after Crossref limit",
        publication_date: "2026-08-01",
        type: "article",
        authorships: [],
        primary_location: { source: { display_name: "Test Chemistry" }, landing_page_url: "https://example.org/article" },
        open_access: { is_oa: false },
        best_oa_location: null,
        cited_by_count: 0,
        relevance_score: 1,
        abstract_inverted_index: null
      }] });
    }
  });
  const result = await adapter.search({ query: "public chemistry", queryPrivacy: "public", providers: ["crossref", "openalex"], maxResults: 5, resolveOpenAccess: false, researcherConfirmed: true });
  assert.equal(result.candidates.length, 1);
  assert.deepEqual(result.providerCalls.map((call) => [call.provider, call.status]), [["crossref", "failed"], ["openalex", "completed"]]);
  assert.equal(result.providerCalls[0].errorCode, "SCHOLARLY_PROVIDER_REJECTED");
  assert.equal(result.providerCalls[0].httpStatus, 429);
  assert.equal(result.formalRecordWrite, false);
});

test("Scholarly Discovery supports a Keychain-backed SerpApi Google Scholar provider", async () => {
  const requests = [];
  const egress = [];
  const adapter = new ScholarlyDiscoveryAdapter({
    enabled: true,
    googleScholarApiKeyLoader: async () => "serpapi-secret",
    egressAuthorizer: async (request, allowlist) => { egress.push({ request, policyId: allowlist[0].policyId }); },
    fetchImplementation: async (url) => {
      requests.push(new URL(url));
      return jsonResponse({ organic_results: [{
        position: 0,
        result_id: "SCHOLAR-1",
        title: "Suzuki coupling of aryl bromides with phenylboronic acid",
        link: "https://repository.example/suzuki",
        snippet: "A source-grounded Suzuki coupling example.",
        publication_info: { summary: "A Chemist - Journal of Test Chemistry, 2024", authors: [{ name: "A Chemist" }] },
        inline_links: { cited_by: { total: 12 } },
        resources: [{ file_format: "PDF", link: "https://repository.example/suzuki.pdf" }]
      }] });
    }
  });
  const result = await adapter.search({ query: "bromobenzene phenylboronic acid Suzuki", queryPrivacy: "public", providers: ["google-scholar"], maxResults: 5, resolveOpenAccess: false, researcherConfirmed: true });
  assert.equal(result.candidates.length, 1);
  assert.equal(result.candidates[0].providers[0].provider, "google-scholar");
  assert.equal(result.candidates[0].publicationDate, null);
  assert.equal(result.candidates[0].access.status, "unknown");
  assert.equal(result.candidates[0].access.pdfUrl, "https://repository.example/suzuki.pdf");
  assert.equal(result.providerCalls[0].status, "completed");
  assert.equal(egress[0].policyId, "google-scholar-serpapi-v1");
  assert.equal(requests[0].searchParams.get("engine"), "google_scholar");
  assert.equal(requests[0].searchParams.get("num"), "5");
  assert.equal(JSON.stringify(result).includes("serpapi-secret"), false);
});

test("Scholarly Discovery prioritizes Google Scholar results when it is enabled with fallback providers", async () => {
  const adapter = new ScholarlyDiscoveryAdapter({
    enabled: true,
    googleScholarApiKeyLoader: async () => "serpapi-secret",
    egressAuthorizer: async () => {},
    fetchImplementation: async (url) => {
      const request = new URL(url);
      if (request.hostname === "serpapi.com") return jsonResponse({ organic_results: [{ title: "Suzuki coupling ligand study", link: "https://scholar.example/suzuki", publication_info: { summary: "A Chemist - Journal of Test Chemistry, 2024", authors: [{ name: "A Chemist" }] }, inline_links: { cited_by: { total: 1 } }, resources: [] }] });
      return jsonResponse({ message: { items: [{ DOI: "10.1000/unrelated", title: ["Unrelated Crossref result"], author: [], published: { "date-parts": [[2024]] }, URL: "https://doi.org/10.1000/unrelated", type: "journal-article", "is-referenced-by-count": 100, score: 100 }] } });
    }
  });
  const result = await adapter.search({ query: "Suzuki coupling ligand", queryPrivacy: "public", providers: ["crossref", "google-scholar"], maxResults: 2, resolveOpenAccess: false, researcherConfirmed: true });
  assert.equal(result.candidates[0].providers[0].provider, "google-scholar");
  assert.equal(result.candidates[0].title, "Suzuki coupling ligand study");
});

test("Scholarly Discovery preserves provider diversity when Scholar can fill the result budget", async () => {
  const adapter = new ScholarlyDiscoveryAdapter({
    enabled: true,
    googleScholarApiKeyLoader: async () => "serpapi-secret",
    egressAuthorizer: async () => {},
    fetchImplementation: async (url) => {
      const request = new URL(url);
      if (request.hostname === "serpapi.com") return jsonResponse({ organic_results: [
        { title: "Suzuki phenylboronic acid ligand result one", link: "https://scholar.example/one", publication_info: { summary: "A Chemist, 2024" } },
        { title: "Suzuki phenylboronic acid ligand result two", link: "https://scholar.example/two", publication_info: { summary: "B Chemist, 2023" } }
      ] });
      return jsonResponse({ results: [{
        id: "https://openalex.org/W-DIVERSE",
        doi: "https://doi.org/10.1000/open-suzuki",
        title: "Suzuki phenylboronic acid open ligand study",
        publication_date: "2022-01-01",
        type: "article",
        authorships: [],
        primary_location: { source: { display_name: "Open Chemistry" }, landing_page_url: "https://repository.example/open" },
        open_access: { is_oa: true, oa_status: "gold" },
        best_oa_location: { landing_page_url: "https://repository.example/open", pdf_url: "https://repository.example/open.pdf", license: "cc-by", version: "publishedVersion" },
        cited_by_count: 2,
        relevance_score: 2,
        abstract_inverted_index: null
      }] });
    }
  });
  const result = await adapter.search({ query: "Suzuki phenylboronic acid ligand", queryPrivacy: "public", providers: ["google-scholar", "openalex"], maxResults: 2, resolveOpenAccess: false, researcherConfirmed: true });
  assert.deepEqual(result.candidates.map((candidate) => candidate.providers[0].provider), ["openalex", "google-scholar"]);
  assert.equal(result.candidates[0].access.pdfUrl, "https://repository.example/open.pdf");
});

test("Scholarly Discovery ranks chemically relevant titles ahead of generic provider matches", async () => {
  const adapter = new ScholarlyDiscoveryAdapter({
    enabled: true,
    egressAuthorizer: async () => {},
    fetchImplementation: async () => jsonResponse({ message: { items: [
      { DOI: "10.1000/generic", title: ["The impact of digital transformation"], author: [], published: { "date-parts": [[2024]] }, URL: "https://doi.org/10.1000/generic", type: "journal-article", "is-referenced-by-count": 100, score: 100 },
      { DOI: "10.1000/relevant", title: ["Suzuki coupling of aryl bromides with phenylboronic acid"], author: [], published: { "date-parts": [[2024]] }, URL: "https://doi.org/10.1000/relevant", type: "journal-article", "is-referenced-by-count": 1, score: 1 }
    ] } })
  });
  const result = await adapter.search({ query: "Suzuki phenylboronic acid", queryPrivacy: "public", providers: ["crossref"], maxResults: 2, resolveOpenAccess: false, researcherConfirmed: true });
  assert.equal(result.candidates[0].doi, "10.1000/relevant");
});

test("Scholarly Discovery keeps global English papers and rejects declared non-English records", async () => {
  const adapter = new ScholarlyDiscoveryAdapter({
    enabled: true,
    egressAuthorizer: async () => {},
    fetchImplementation: async () => jsonResponse({ message: { items: [
      { DOI: "10.1000/english", title: ["Palladium-catalyzed Suzuki coupling study"], language: "en", author: [], published: { "date-parts": [[2024]] }, URL: "https://doi.org/10.1000/english", type: "journal-article", score: 1 },
      { DOI: "10.1000/chinese", title: ["钯催化 Suzuki 偶联研究"], language: "zh", author: [], published: { "date-parts": [[2024]] }, URL: "https://doi.org/10.1000/chinese", type: "journal-article", score: 2 }
    ] } })
  });
  const result = await adapter.search({ query: "Suzuki coupling", queryPrivacy: "public", providers: ["crossref"], maxResults: 10, resolveOpenAccess: false, researcherConfirmed: true });
  assert.deepEqual(result.candidates.map((candidate) => candidate.doi), ["10.1000/english"]);
  assert.equal(result.candidates[0].language, "en");
});

test("Scholarly Discovery executes a bounded three-query batch and deduplicates DOI results", async () => {
  let calls = 0;
  const adapter = new ScholarlyDiscoveryAdapter({
    enabled: true,
    egressAuthorizer: async () => {},
    fetchImplementation: async () => {
      calls += 1;
      return jsonResponse({ message: { items: [{
        DOI: "10.1000/batch-suzuki",
        title: ["Batch Suzuki precedent"],
        author: [{ given: "A", family: "Chemist" }],
        published: { "date-parts": [[2024, 1, 1]] },
        URL: "https://doi.org/10.1000/batch-suzuki",
        type: "journal-article",
        "is-referenced-by-count": 5,
        score: 10
      }] } });
    }
  });
  const result = await adapter.search({
    query: "bromobenzene phenylboronic acid Suzuki",
    queryVariants: [
      { purpose: "direct-prior-art", query: "bromobenzene phenylboronic acid Suzuki direct" },
      { purpose: "analog-expansion", query: "bromobenzene phenylboronic acid Suzuki analog" },
      { purpose: "negative-evidence", query: "bromobenzene phenylboronic acid Suzuki failed" }
    ],
    queryPrivacy: "public",
    providers: ["crossref"],
    maxResults: 5,
    resolveOpenAccess: false,
    researcherConfirmed: true
  });
  assert.equal(calls, 3);
  assert.equal(result.queryVariants.length, 3);
  assert.equal(result.candidates.length, 1);
  assert.equal(result.candidates[0].providers.length, 3);
  assert.deepEqual(result.providerCalls.map((call) => call.queryPurpose), ["direct-prior-art", "analog-expansion", "negative-evidence"]);
});

test("Scholarly Discovery blocks private, unconfirmed, secret-like and disabled queries before network access", async () => {
  let calls = 0;
  const adapter = new ScholarlyDiscoveryAdapter({
    enabled: true,
    egressAuthorizer: async () => { calls += 1; },
    fetchImplementation: async () => { calls += 1; return jsonResponse({}); }
  });
  for (const input of [
    { query: "unpublished catalyst", queryPrivacy: "project-private", researcherConfirmed: true },
    { query: "public catalyst", queryPrivacy: "public", researcherConfirmed: false },
    { query: "Bearer abcdefghijklmnopqrstuvwxyz123", queryPrivacy: "public", researcherConfirmed: true }
  ]) {
    await assert.rejects(adapter.search(input), (error) => ["SCHOLARLY_QUERY_APPROVAL_REQUIRED", "SCHOLARLY_QUERY_DLP_BLOCKED"].includes(error.code));
  }
  const disabled = new ScholarlyDiscoveryAdapter({
    enabled: false,
    fetchImplementation: async () => { calls += 1; return jsonResponse({}); }
  });
  await assert.rejects(disabled.search({ query: "public catalyst", queryPrivacy: "public", researcherConfirmed: true }), (error) => error.code === "SCHOLARLY_DISCOVERY_DISABLED");
  assert.equal(calls, 0);
});

test("Scholarly Discovery request contract is bounded and source-specific", () => {
  const request = validateScholarlyDiscoveryRequest({
    query: "  oxidative addition mechanism  ",
    queryPrivacy: "public",
    providers: ["openalex", "crossref", "openalex"],
    maxResults: 20,
    researcherConfirmed: true
  });
  assert.equal(request.query, "oxidative addition mechanism");
  assert.deepEqual(request.providers, ["crossref", "openalex"]);
  assert.match(request.queryHash, /^sha256:/);
  assert.throws(() => validateScholarlyDiscoveryRequest({ query: "x", queryPrivacy: "public", researcherConfirmed: true }), (error) => error.code === "SCHOLARLY_QUERY_INVALID");
  assert.throws(() => validateScholarlyDiscoveryRequest({ query: "chemistry", queryPrivacy: "public", providers: ["arbitrary-web"], researcherConfirmed: true }), (error) => error.code === "SCHOLARLY_PROVIDER_INVALID");
  assert.equal(validateScholarlyDiscoveryRequest({ query: "chemistry", queryPrivacy: "public", maxResults: 60, researcherConfirmed: true }).maxResults, 60);
  assert.throws(() => validateScholarlyDiscoveryRequest({ query: "chemistry", queryPrivacy: "public", maxResults: 101, researcherConfirmed: true }), (error) => error.code === "SCHOLARLY_RESULT_BUDGET_INVALID");
});
