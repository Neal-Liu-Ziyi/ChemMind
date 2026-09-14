import assert from "node:assert/strict";
import test from "node:test";
import sharp from "sharp";
import { validateProjectInput } from "@auto-r/contracts";
import {
  boundChatContext,
  executeChatWorkflow,
  validateChatRequest,
  verifyChatAnswer,
} from "../src/services/research-chat-service.mjs";
import { validateChatFile } from "../src/services/research-chat-files-service.mjs";

const job = {
  id: "CHAT-1",
  projectId: "PRJ-1",
  sequence: 2,
  attachmentIds: [],
  message: "What changes the rate of a reaction?",
  language: "en",
  onlineAllowed: true,
};

test("a citation-label mismatch gets one automatic source-bound repair", async () => {
  let generated = 0;
  const result = await executeChatWorkflow(
    { ...job, onlineAllowed: false },
    setup({
      searchLocal: async () => ({
        results: [{ documentId: "LIT-1", pageNumber: 1 }],
      }),
      searchDense: async () => ({ candidates: [] }),
      getChatState: async () => ({
        ...emptyChat,
        documents: [{ id: "LIT-1", title: "Rates", pageCount: 1 }],
      }),
      readSpan: async () => ({
        sourceSpan: {
          documentTitle: "Rates",
          textContent: "A reported measurement",
        },
      }),
      generate: async ({ outputSchema }) => {
        generated++;
        if (generated === 1)
          return {
            output: {
              intent: "answer",
              queries: ["reaction rate"],
              fileIds: [],
              answer: "",
              researchNotes: "",
            },
          };
        assert.deepEqual(
          outputSchema.schema.properties.citationIds.items.enum,
          ["S1"],
        );
        return {
          output: {
            answer:
              generated === 2
                ? "A measured rate [S99]"
                : "A reported measurement [S1]",
            citationIds: [],
            nextQueries: [],
            researchNotes: "",
          },
        };
      },
    }),
  );
  assert.equal(generated, 3);
  assert.equal(result.citations[0].id, "S1");
});
const emptyChat = { jobs: [], files: [], documents: [], legacyMessages: [] };
const setup = (extra = {}) => ({
  loadState: async () => ({
    project: { name: "Chemistry" },
    hypotheses: [],
    reactions: [],
    experimentResults: [],
  }),
  getChatState: async () => emptyChat,
  fileInputs: async () => ({ images: [], documents: [] }),
  progress: async () => {},
  retrieveSharedContext: async () => ({projectMemory:[],relatedHistory:[],relatedFileIds:[],programExperiences:[],totalMemoryItems:0}),
  ...extra,
});
test('ordinary chat preserves planned reaction purpose instead of presenting targets as observations',async()=>{
 const state={project:{name:'Fixture'},hypotheses:[],experimentResults:[],evidence:[{id:'E',evidenceBasis:'inferred',provenance:{recordContract:'planned-reaction-v1'}}],reactions:[{title:'Target',canonicalReactionSmiles:'CCO>>CC=O',yieldPercent:80,temperatureC:40,sourceEvidenceId:'E'}]};let calls=0;
 await executeChatWorkflow({...job,message:'Explain the current project reaction records.'},setup({loadState:async()=>state,generate:async({context})=>{calls++;assert.equal(context.projectState.reactionCount,1);assert.equal(context.projectState.evidenceCount,1);assert.equal(context.projectState.experimentCount,0);assert.equal(context.projectState.resultCount,0);assert.equal(context.projectState.reactions[0].recordPurpose,'planned-target');assert.equal(context.projectState.reactions[0].evidenceBasis,'inferred');assert.equal(context.projectState.reactions[0].yieldPercent,null);assert.equal(context.projectState.reactions[0].conditionsBasis,'planned-not-observed');return {output:{intent:'answer',answer:'The structure is a target, not an experimental observation.',queries:[],fileIds:[],researchNotes:''}};}}));assert.equal(calls,1);assert.equal(state.reactions[0].yieldPercent,80);
});

test('ordinary product requests return persisted-shape validated candidates without an extra model call',async()=>{
 const progress={version:1,state:{stageQuestion:'Evaluate a target structure',questions:[],hypotheses:[],baseline:{basis:'unknown',description:'',sourceIds:[]}},context:{brief:{version:1,fields:{question:{value:'Evaluate a target structure'}}},sourceOptions:[]}};
 let calls=0;
 const result=await executeChatWorkflow({...job,message:'Suggest a candidate product SMILES for this explicit example.'},setup({getResearchProgress:async()=>progress,generate:async()=>{calls++;return {output:{intent:'answer',answer:'Here is an unverified candidate.',queries:[],fileIds:[],researchNotes:'',reactionCandidates:[{title:'Software fixture',reactants:[{name:'Example',smiles:'CCO'}],product:{name:'Candidate',smiles:'CC=O'},basis:'hypothesis',rationale:'For testing only.',evidence:[],uncertainties:['Not an observed reaction'],validationPlan:['Check analytical data'],missingInformation:[]}]}};}}));
 assert.equal(calls,1);assert.equal(result.reactionCandidates[0].product.status,'validated');assert.equal(result.reactionCandidates[0].reactionVerified,false);assert.equal(result.reactionCandidateDrafts,undefined);
 assert.equal(result.reactionCandidateContext.version,'reaction-candidate-review-v1');assert.equal(result.reactionCandidateContext.planGoal,progress.state.stageQuestion);assert.ok(result.reactionCandidateContext.briefHash);
});

test("a name-only project retains empty research fields rather than invented constraints", () => {
  const input = validateProjectInput({ name: "New idea" });
  assert.equal(input.objective, "");
  assert.deepEqual(input.constraints, []);
  assert.deepEqual(input.successCriteria, []);
});

test("ordinary chemistry questions answer without a Brief, PDF or external search", async () => {
  let calls = 0;
  const result = await executeChatWorkflow(
    job,
    setup({
      generate: async () => {
        calls++;
        return {
          output: {
            intent: "answer",
            answer:
              "Temperature and activation energy affect the rate. Which reaction are you considering?",
            queries: [],
            fileIds: [],
            researchNotes: "Interested in reaction rates.",
          },
        };
      },
      capabilityStatus: async () => assert.fail("No search for this answer"),
    }),
  );
  assert.match(result.answer, /Temperature/);
  assert.equal(calls, 1);
  assert.equal(result.statistics.pages, 0);
});

test("follow-up images are loaded from the same project and sent as image content", async () => {
  const image = { id: "FILE-1", filename: "scheme.png", kind: "image" };
  const received = [];
  const result = await executeChatWorkflow(
    { ...job, message: "Explain the earlier scheme" },
    setup({
      getChatState: async () => ({ ...emptyChat, files: [image] }),
      fileInputs: async (_id, files) => ({
        images: files.map((f) => ({
          id: f.id,
          mediaType: "image/png",
          data: "aGVsbG8=",
        })),
        documents: [],
      }),
      generate: async (input) => {
        received.push(input.images);
        return {
          output:
            received.length === 1
              ? {
                  intent: "answer",
                  answer: "Reading",
                  queries: [],
                  fileIds: ["FILE-1"],
                  researchNotes: "",
                }
              : {
                  answer: "The scheme has an aromatic reactant.",
                  citationIds: [],
                  nextQueries: [],
                  researchNotes: "",
                },
        };
      },
    }),
  );
  assert.equal(received[0].length, 0);
  assert.equal(received[1][0].id, "FILE-1");
  assert.match(result.answer, /scheme/);
});

test("project PDF queries use retrieved pages and validated citations with web disabled", async () => {
  const phases = [];
  let generated = 0;
  const result = await executeChatWorkflow(
    {
      ...job,
      onlineAllowed: false,
      message: "Summarize this paper",
      attachmentIds: ["FILE-1"],
    },
    setup({
      progress: async (phase) => phases.push(phase),
      getChatState: async () => ({
        ...emptyChat,
        files: [{ id: "FILE-1", documentId: "LIT-1", kind: "literature" }],
        documents: [{ id: "LIT-1", title: "Rate study", pageCount: 2 }],
      }),
      searchLocal: async () => ({
        results: [{ documentId: "LIT-1", pageNumber: 2 }],
      }),
      searchDense: async () => {
        throw new Error("not deployed");
      },
      readSpan: async (_project, _document, page) => ({
        sourceSpan: {
          documentTitle: "Rate study",
          textContent: `Measured rate at page ${page}`,
        },
      }),
      capabilityStatus: async () => assert.fail("web disabled"),
      generate: async () => ({
        output:
          ++generated === 1
            ? {
                intent: "answer",
                answer: "",
                queries: ["reaction rate"],
                fileIds: ["FILE-1"],
                researchNotes: "",
              }
            : {
                answer: "The reported rates differ [S2].",
                citationIds: ["S2"],
                nextQueries: [],
                researchNotes: "Rate measurements compared.",
              },
      }),
    }),
  );
  assert.equal(result.citations[0].pageNumber, 2);
  assert.equal(result.statistics.pages, 2);
  assert.ok(phases.includes("reading"));
});

test("research searches several English strategies and stops once no additional query is proposed", async () => {
  const requests = [];
  let generated = 0;
  const result = await executeChatWorkflow(
    { ...job, message: "Research a catalyst" },
    setup({
      capabilityStatus: async () => ({
        onlineLiterature: { providers: [{ id: "crossref", configured: true }] },
      }),
      scholarAdapter: {
        search: async (request) => {
          requests.push(request);
          return {
            candidates: [
              {
                candidateHash: "paper-1",
                doi: "10.1/example",
                title: "Catalyst comparison",
                language: "en",
                access: { status: "closed" },
              },
            ],
          };
        },
      },
      searchLocal: async () => ({ results: [] }),
      searchDense: async () => ({ candidates: [] }),
      generate: async () => ({
        output:
          ++generated === 1
            ? {
                intent: "research",
                answer: "",
                queries: [
                  "catalyst precedent",
                  "catalyst analog",
                  "catalyst failure",
                ],
                fileIds: [],
                researchNotes: "Catalyst study",
              }
            : generated === 2
              ? { candidateIds: ["paper-1"] }
              : {
                  answer:
                    "Only metadata was available [S1]; detailed conditions remain unverified.",
                  researchNotes: "Full text is needed for conditions.",
                  citationIds: ["S1"],
                  nextQueries: [],
                },
      }),
    }),
  );
  assert.equal(requests[0].queryVariants.length, 3);
  assert.equal(result.statistics.candidates, 1);
  assert.equal(result.statistics.pages, 0);
});

test("chat citation verification rejects model-invented sources", () => {
  assert.throws(
    () => verifyChatAnswer({ answer: "Proven [S99]", citationIds: [] }, []),
    /citation/,
  );
  assert.throws(
    () =>
      validateChatRequest({
        message: "hello",
        attachmentIds: Array(9)
          .fill(0)
          .map((_, i) => `F${i}`),
        requestKey: "x",
      }),
    /large/,
  );
});
test('citation verification treats code labels and existing links as literal text, matching Markdown rendering',()=>{
 const sources=[{id:'S1',title:'Current result',kind:'project-result'}];
 for(const answer of ['旧引用 `[S2]`，本轮结果 [S1]。','Old label `` `[S2]` ``; current [S1].','```text\n[S2]\n```\nCurrent [S1].','~~~text\n[S2]\n~~~\nCurrent [S1].','    [S2]\n\nCurrent [S1].','[old [S2]](https://example.test) Current [S1].'])assert.deepEqual(verifyChatAnswer({answer,citationIds:[]},sources).citations,sources,answer);
 assert.throws(()=>verifyChatAnswer({answer:'Current [S2], old `[S2]`.',citationIds:[]},sources),{code:'CHAT_CITATION_BINDING_REQUIRED'});
 assert.throws(()=>verifyChatAnswer({answer:'Old `[S2]`.',citationIds:['S2']},sources),{code:'CHAT_CITATION_BINDING_REQUIRED'},'Structured explicit citations still require a current source');
});
test('local and online source choice is bound in the request hash and imported mode fails closed',()=>{
 const local=validateChatRequest({message:'Read current papers',purpose:'research',onlineAllowed:false,requestKey:'local-choice-001'}),online=validateChatRequest({message:'Search online literature',purpose:'research',onlineAllowed:true,requestKey:'online-choice-001'}),imported=validateChatRequest({message:'Analyze imported papers',purpose:'research',sourceMode:'imported',onlineAllowed:true,requestKey:'imported-choice-001'});
 assert.equal(local.onlineAllowed,false);assert.equal(online.onlineAllowed,true);assert.equal(imported.onlineAllowed,false);assert.equal(imported.sourceMode,'imported');assert.notEqual(local.requestHash,online.requestHash);assert.notEqual(local.requestHash,imported.requestHash);
 assert.throws(()=>validateChatRequest({message:'x',sourceMode:'online',requestKey:'bad-mode'}),/source mode/);
});

test('acquisition audit distinguishes acquired, reused, failed, unavailable and unselected sources',async()=>{
  let generated=0;const progress=[];
  const candidates=Array.from({length:5},(_,i)=>({candidateHash:`p${i}`,doi:`10.1/p${i}`,title:`Paper ${i}`,language:'en',access:{status:i===3?'closed':'open'}}));
  const result=await executeChatWorkflow({...job,message:'Research papers'},setup({
    getChatState:async()=>({...emptyChat,documents:[{id:'LIT-existing',doi:'10.1/p1',title:'Paper 1',status:'ready',pageCount:1}]}),
    capabilityStatus:async()=>({onlineLiterature:{providers:[{id:'crossref',configured:true}]}}),scholarAdapter:{search:async()=>({candidates})},
    searchLocal:async()=>({results:[]}),searchDense:async()=>({candidates:[]}),
    readSpan:async(_p,id,page)=>({sourceSpan:{documentTitle:id,textContent:'Supported text'}}),
    acquisitionAdapter:{acquire:async c=>{if(c.candidateHash==='p2')throw Object.assign(new Error('secret backend message'),{code:'OPEN_ACCESS_PROVIDER_FAILED'});return {bytes:Buffer.from('PDF'),receipt:{verified:true}};}},
    ingest:async()=>({id:'LIT-new',title:'Paper 0',doi:'10.1/p0',status:'ready',pageCount:1}),
    progress:async(phase,details)=>progress.push({phase,...details}),
    generate:async()=>({output:++generated===1?{intent:'research',queries:['test research'],fileIds:[],answer:'',researchNotes:''}:generated===2?{candidateIds:['p0','p1','p2','p3']}:{answer:'Review complete.',citationIds:[],nextQueries:[],researchNotes:''}}),
  }));
  assert.deepEqual(result.literatureAcquisition.map(r=>r.status),['acquired','reused','failed','skipped','skipped']);
  assert.equal(result.literatureAcquisition[2].reasonCode,'provider-unavailable');
  assert.equal(result.literatureAcquisition[3].reasonCode,'full-text-not-found');
  assert.equal(result.literatureAcquisition[4].reasonCode,'not-selected');
  assert.equal(result.statistics.acquired,1);assert.equal(result.statistics.pages,2);
  assert.equal(progress.at(-1).acquired,1);assert.equal(progress.at(-1).pages,2);
  assert.ok(!JSON.stringify(result.literatureAcquisition).includes('secret backend message'));
});

test("research pauses with its completed report preserved when additional rounds exceed the budget", async () => {
  let generated = 0;
  const checkpoints = [];
  let paused;
  await assert.rejects(executeChatWorkflow(
    { ...job, budget:{perCallTokens:48000,totalTokens:65000,modelCalls:8},message: "Systematically research this catalyst" },
    setup({
      checkpoint: async (report) => checkpoints.push(report),
      capabilityStatus: async () => ({
        onlineLiterature: { providers: [{ id: "crossref", configured: true }] },
      }),
      scholarAdapter: {
        search: async () => ({
          candidates: [
            {
              candidateHash: "p1",
              doi: "10.1/example",
              title: "Catalyst comparison",
              language: "en",
              access: { status: "closed" },
            },
          ],
        }),
      },
      searchLocal: async () => ({ results: [] }),
      searchDense: async () => ({ candidates: [] }),
      generate: async ({outputSchema}) => ({
        usage: { input_tokens: 20000, output_tokens: 200 },
        output:
          ++generated === 1
            ? {
                intent: "research",
                answer: "",
                queries: ["catalyst precedent"],
                fileIds: [],
                researchNotes: "",
              }
            : outputSchema.name.includes('reading')
              ? { candidateIds: [] }
              : {
                  answer:
                    "Metadata comparison [S1]. Full-text verification remains necessary.",
                  researchNotes: "Current findings",
                  citationIds: ["S1"],
                  nextQueries: ["another study"],
                },
      }),
    }),
  ),error=>{paused=error;return error.code==='CHAT_BUDGET_REQUIRED';});
  assert.equal(paused.resumeState.partialResult.partial, true);
  assert.equal(generated, 3);
  assert.equal(paused.budgetRequest.reason, 'CHAT_REPORT_RESERVE_REQUIRED');
  assert.match(paused.resumeState.partialResult.answer, /Metadata/);
  assert.equal(checkpoints.length, 1);
});

test("long conversations keep the latest request and research notes while bounding old source text", () => {
  const context = {
    researcherMessage: "Current specific question",
    previousResearchNotes: "Remember these constraints",
    history: Array.from({ length: 50 }, () => ({
      role: "assistant",
      content: "x".repeat(8000),
    })),
    sources: Array.from({ length: 40 }, (_, i) => ({
      id: `S${i + 1}`,
      text: "y".repeat(10000),
    })),
  };
  const bounded = boundChatContext(context);
  assert.equal(bounded.researcherMessage, context.researcherMessage);
  assert.equal(bounded.previousResearchNotes, context.previousResearchNotes);
  assert.ok(bounded.history.map((m) => m.content).join("").length <= 18000);
  assert.ok(bounded.sources.map((s) => s.text).join("").length <= 38000);
});

test("uploaded images are decoded and previewed; disguised files and unsupported inputs are rejected", async () => {
  const image = await sharp({
    create: { width: 12, height: 12, channels: 3, background: "#e23030" },
  })
    .png()
    .toBuffer();
  const result = await validateChatFile("scheme.png", "image/png", image);
  assert.equal(result.kind, "image");
  assert.ok(result.preview.length);
  await assert.rejects(
    validateChatFile("fake.png", "image/png", Buffer.from("not an image")),
  );
  await assert.rejects(
    validateChatFile(
      "page.html",
      "text/html",
      Buffer.from("<script>alert(1)</script>"),
    ),
    /Supported/,
  );
});
