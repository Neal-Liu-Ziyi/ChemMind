import assert from "node:assert/strict";
import test from "node:test";
import {setTimeout as delay} from 'node:timers/promises';
import {
  AnthropicMessagesAdapter,
  DisabledModelAdapter,
  ModelAdapterError,
  OpenAICompatibleResponsesAdapter
} from "../src/index.mjs";

const outputSchema = {
  name: "retrieval-draft-v1",
  schema: { type: "object", properties: { answer: { type: "string" } }, required: ["answer"], additionalProperties: false }
};

for(const Adapter of [OpenAICompatibleResponsesAdapter,AnthropicMessagesAdapter]){
 test(`${Adapter.name} uses the per-call deadline instead of the constructor default`,async()=>{
  const adapter=new Adapter({baseUrl:'https://provider.example/v1',model:'fixture',enabled:true,credentialLoader:async()=>'test-key',timeoutMs:1,
   fetchImplementation:async(_url,{signal,body})=>{
    await delay(20,undefined,{signal});
    const request=JSON.parse(body);
    return {ok:true,json:async()=>Adapter===OpenAICompatibleResponsesAdapter?{output_text:'{"answer":"ok"}'}:{content:[{type:'tool_use',name:request.tools[0].name,input:{answer:'ok'}}]}};
   }});
  const result=await adapter.generate({context:{},outputSchema,timeoutMs:1000});assert.equal(result.output.answer,'ok');
 });
 test(`${Adapter.name} classifies cancellation while receiving the body as an uncertain request`,async()=>{
  const controller=new AbortController();
  const adapter=new Adapter({baseUrl:'https://provider.example/v1',model:'fixture',enabled:true,credentialLoader:async()=>'test-key',
   fetchImplementation:async(_url,{signal})=>({ok:true,json:async()=>{controller.abort(new Error('Stopped'));await delay(1000,undefined,{signal});}})});
  await assert.rejects(adapter.generate({context:{},outputSchema,signal:controller.signal}),e=>e.code==='MODEL_REQUEST_ABORTED'&&e.details.modelExecutionStarted===true);
 });
 test(`${Adapter.name} marks explicit 429 rejection as not executed and preserves Retry-After`,async()=>{
  const adapter=new Adapter({baseUrl:'https://provider.example/v1',model:'fixture',enabled:true,credentialLoader:async()=>'test-key',
   fetchImplementation:async()=>({ok:false,status:429,headers:new Headers({'retry-after':'12'}),json:async()=>({error:{message:'Concurrency limit exceeded'}})})});
  await assert.rejects(adapter.generate({context:{},outputSchema}),e=>e.details.status===429&&e.details.modelExecutionStarted===false&&e.details.retryAfterMs===12000);
 });
}

test('stable prompt prefix remains identical across batches and cache usage comes from provider',async()=>{
 const requests=[];const adapter=new OpenAICompatibleResponsesAdapter({baseUrl:'https://provider.example/v1',model:'fixture',enabled:true,credentialLoader:async()=>'test-key',fetchImplementation:async(_url,options)=>{requests.push(JSON.parse(options.body));return {ok:true,json:async()=>({output_text:JSON.stringify({answer:'ok'}),usage:{input_tokens:2000,output_tokens:10,input_tokens_details:{cached_tokens:requests.length===1?0:1024}}})};}});
 const results=[];for(const batch of ['first','second'])results.push(await adapter.generate({context:{stablePrefix:{rules:'Stable scientific instructions',project:'P1'},batch},promptCache:{key:'auto-r:test-project'},outputSchema,maxTotalTokens:6000,maxOutputTokens:200}));
 assert.deepEqual(requests[0].input[0],requests[1].input[0]);assert.notDeepEqual(requests[0].input[1],requests[1].input[1]);
 assert.equal(requests[0].prompt_cache_key,requests[1].prompt_cache_key);assert.equal(results[0].usage.input_tokens_details.cached_tokens,0);assert.equal(results[1].usage.input_tokens_details.cached_tokens,1024);
 assert.equal(results[1].usage.input_tokens,2000);
});

test('chat can retain a validated over-budget response without exposing it in error serialization',async()=>{
  const adapter=new OpenAICompatibleResponsesAdapter({baseUrl:'https://provider.example/v1',model:'fixture',enabled:true,credentialLoader:async()=>'test-key',fetchImplementation:async()=>({ok:true,json:async()=>({output_text:JSON.stringify({answer:'Completed report'}),usage:{input_tokens:9000,output_tokens:100}})})});
  for(const retainOverBudgetResult of [false,true])await assert.rejects(adapter.generate({context:{},outputSchema,maxOutputTokens:100,maxTotalTokens:8000,retainOverBudgetResult}),error=>{
    assert.equal(error.code,'MODEL_TOKEN_BUDGET_EXCEEDED');assert.equal(!!error.completedResult,retainOverBudgetResult);assert.equal(JSON.stringify(error).includes('Completed report'),false);return true;
  });
});

test("ModelAdapter is disabled by default and never calls a provider", async () => {
  const adapter = new DisabledModelAdapter();
  assert.equal(adapter.status().enabled, false);
  await assert.rejects(adapter.generate({ context: {}, outputSchema }), (error) => {
    assert.equal(error.code, "MODEL_ADAPTER_DISABLED");
    return true;
  });
});

test('Responses image inputs use inline image blocks and do not leak base64 into result records',async()=>{
  let body;
  const adapter=new OpenAICompatibleResponsesAdapter({baseUrl:'https://provider.example/v1',model:'test',enabled:true,credentialLoader:async()=> 'test-key',fetchImplementation:async(_url,options)=>{
    body=JSON.parse(options.body);return {ok:true,json:async()=>({output_text:JSON.stringify({answer:'Red diagram'}),usage:{input_tokens:100,output_tokens:10}})};
  }});
  const image={mediaType:'image/png',data:Buffer.from('validated image test').toString('base64')};
  const result=await adapter.generate({context:{question:'Describe the diagram'},images:[image],outputSchema,maxTotalTokens:10000,maxOutputTokens:500});
  assert.equal(body.input[0].content[1].type,'input_image');
  assert.equal(body.input[0].content[1].image_url,`data:image/png;base64,${image.data}`);
  assert.equal(JSON.stringify(result).includes(image.data),false);
  await assert.rejects(adapter.generate({context:{},images:[{mediaType:'image/svg+xml',data:'bad'}],outputSchema}),error=>error.code==='MODEL_IMAGE_INPUT_INVALID');
});

test("Responses Adapter sends safe structured-output requests and returns hashes", async () => {
  let captured;
  const adapter = new OpenAICompatibleResponsesAdapter({
    baseUrl: "https://provider.example/v1",
    model: "gpt-5.6-terra",
    enabled: true,
    credentialLoader: async () => "secret-not-returned",
    fetchImplementation: async (url, options) => {
      captured = { url, options, body: JSON.parse(options.body) };
      return { ok: true, status: 200, json: async () => ({ id: "resp-1", model: "gpt-5.6-terra", output_text: JSON.stringify({ answer: "draft" }), usage: { input_tokens: 12, output_tokens: 4 } }) };
    }
  });
  const result = await adapter.generate({
    context: { runId: "RUN-001", sourceSpanIds: ["LIT-001:p1"] },
    outputSchema,
    maxOutputTokens: 500,
    metadata: { runId: "RUN-001" }
  });
  assert.equal(captured.url, "https://provider.example/v1/responses");
  assert.equal(captured.body.store, false);
  assert.equal(captured.body.model, "gpt-5.6-terra");
  assert.equal(captured.body.text.format.type, "json_schema");
  assert.equal(result.output.answer, "draft");
  assert.match(result.requestHash, /^sha256:/);
  assert.match(result.responseHash, /^sha256:/);
  assert.equal(JSON.stringify(result).includes("secret-not-returned"), false);
});

test("Responses Adapter blocks secret-like Context and invalid model output", async () => {
  const adapter = new OpenAICompatibleResponsesAdapter({
    baseUrl: "https://provider.example/v1",
    model: "gpt-5.6-terra",
    enabled: true,
    credentialLoader: async () => "secret",
    fetchImplementation: async () => ({ ok: true, status: 200, json: async () => ({ id: "resp-2", output_text: "not json" }) })
  });
  await assert.rejects(adapter.generate({ context: { apiKey: "do-not-send" }, outputSchema }), (error) => error.code === "MODEL_CONTEXT_SECRET_BLOCKED");
  await assert.rejects(adapter.generate({ context: { runId: "RUN-001" }, outputSchema }), (error) => error.code === "MODEL_OUTPUT_INVALID_JSON");
  assert.ok(ModelAdapterError);
});

test("Responses Adapter propagates a Harness cancellation to the provider request", async () => {
  const controller = new AbortController();
  const adapter = new OpenAICompatibleResponsesAdapter({
    baseUrl: "https://provider.example/v1",
    model: "gpt-5.6-terra",
    enabled: true,
    credentialLoader: async () => "secret",
    fetchImplementation: async (_url, options) => new Promise((_, reject) => {
      options.signal.addEventListener("abort", () => reject(options.signal.reason), { once: true });
    })
  });
  const reason = Object.assign(new Error("Recovery lease was revoked"), { code: "RECOVERY_JOB_CANCELLED" });
  const pending = adapter.generate({
    context: { runId: "RUN-001" },
    outputSchema,
    signal: controller.signal
  });
  controller.abort(reason);
  await assert.rejects(pending, (error) => {
    assert.equal(error.code, "RECOVERY_JOB_CANCELLED");
    assert.equal(error.details.modelExecutionStarted, false);
    return true;
  });
});

test("Responses Adapter fails closed when provider egress is not authorized", async () => {
  let fetchCalled = false;
  let credentialLoaded = false;
  const adapter = new OpenAICompatibleResponsesAdapter({
    baseUrl: "https://provider.example/v1",
    model: "gpt-5.6-terra",
    enabled: true,
    credentialLoader: async () => {
      credentialLoaded = true;
      return "secret";
    },
    egressAuthorizer: async () => {
      const error = new Error("not allowlisted");
      error.code = "EGRESS_NOT_ALLOWLISTED";
      throw error;
    },
    fetchImplementation: async () => {
      fetchCalled = true;
      return { ok: true, status: 200, json: async () => ({}) };
    }
  });
  await assert.rejects(adapter.generate({ context: { runId: "RUN-001" }, outputSchema }), (error) => error.code === "MODEL_EGRESS_BLOCKED");
  assert.equal(fetchCalled, false);
  assert.equal(credentialLoaded, false);
});

test("Responses Adapter enforces total token budgets before and after the provider call", async () => {
  let fetchCalls = 0;
  const preflight = new OpenAICompatibleResponsesAdapter({
    baseUrl: "https://provider.example/v1",
    model: "gpt-5.6-terra",
    enabled: true,
    credentialLoader: async () => "secret",
    fetchImplementation: async () => {
      fetchCalls += 1;
      return { ok: true, status: 200, json: async () => ({}) };
    }
  });
  await assert.rejects(preflight.generate({
    context: { sourceText: "x".repeat(5000) },
    outputSchema,
    maxOutputTokens: 400,
    maxTotalTokens: 1000
  }), (error) => error.code === "MODEL_CONTEXT_BUDGET_EXCEEDED"
    && error.details.modelCallMetadata.model === "gpt-5.6-terra"
    && /^sha256:/.test(error.details.modelCallMetadata.requestHash));
  assert.equal(fetchCalls, 0);

  const providerOverhead = new OpenAICompatibleResponsesAdapter({
    baseUrl: "https://provider.example/v1",
    model: "gpt-5.6-terra",
    enabled: true,
    inputTokenOverhead: 4000,
    credentialLoader: async () => "secret",
    fetchImplementation: async () => {
      fetchCalls += 1;
      return { ok: true, status: 200, json: async () => ({}) };
    }
  });
  await assert.rejects(providerOverhead.generate({
    context: { runId: "RUN-001" },
    outputSchema,
    maxOutputTokens: 800,
    maxTotalTokens: 4500
  }), (error) => error.code === "MODEL_CONTEXT_BUDGET_EXCEEDED" && error.details.estimatedInputTokens >= 4000);
  assert.equal(fetchCalls, 0);

  const postflight = new OpenAICompatibleResponsesAdapter({
    baseUrl: "https://provider.example/v1",
    model: "gpt-5.6-terra",
    enabled: true,
    credentialLoader: async () => "secret",
    fetchImplementation: async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        id: "resp-over-budget",
        output_text: JSON.stringify({ answer: "draft" }),
        usage: { input_tokens: 850, output_tokens: 300 }
      })
    })
  });
  await assert.rejects(postflight.generate({
    context: { runId: "RUN-001" },
    outputSchema,
    maxOutputTokens: 300,
    maxTotalTokens: 1100
  }), (error) => error.code === "MODEL_TOKEN_BUDGET_EXCEEDED" && error.details.modelExecutionStarted === true);
});

test("Anthropic Messages Adapter forces Schema-bound tool output without exposing its key", async () => {
  let captured;
  const adapter = new AnthropicMessagesAdapter({
    baseUrl: "https://api.anthropic.example/v1",
    model: "claude-test",
    enabled: true,
    credentialLoader: async () => "anthropic-secret-not-returned",
    fetchImplementation: async (url, options) => {
      captured = { url, options, body: JSON.parse(options.body) };
      return {
        ok: true,
        status: 200,
        json: async () => ({
          id: "msg-1",
          model: "claude-test",
          content: [{
            type: "tool_use",
            name: "emit_retrieval-draft-v1",
            input: { answer: "structured draft" }
          }],
          usage: { input_tokens: 12, output_tokens: 4 }
        })
      };
    }
  });
  const result = await adapter.generate({
    context: { runId: "RUN-001", sourceSpanIds: ["LIT-001:p1"] },
    outputSchema,
    maxOutputTokens: 500,
    metadata: { runId: "RUN-001" }
  });
  assert.equal(captured.url, "https://api.anthropic.example/v1/messages");
  assert.equal(captured.options.headers["anthropic-version"], "2023-06-01");
  assert.equal(captured.body.tool_choice.name, "emit_retrieval-draft-v1");
  assert.deepEqual(captured.body.tools[0].input_schema, outputSchema.schema);
  assert.equal(result.output.answer, "structured draft");
  assert.equal(JSON.stringify(result).includes("anthropic-secret-not-returned"), false);
});

test("Anthropic Messages Adapter rejects non-tool and locally invalid structured output", async () => {
  const responses = [
    { id: "msg-empty", content: [{ type: "text", text: "free text" }], usage: {} },
    { id: "msg-invalid", content: [{ type: "tool_use", name: "emit_retrieval-draft-v1", input: {} }], usage: {} }
  ];
  const adapter = new AnthropicMessagesAdapter({
    baseUrl: "https://api.anthropic.example/v1",
    model: "claude-test",
    enabled: true,
    credentialLoader: async () => "secret",
    fetchImplementation: async () => ({ ok: true, status: 200, json: async () => responses.shift() })
  });
  await assert.rejects(
    adapter.generate({ context: { runId: "RUN-1" }, outputSchema }),
    (error) => error.code === "MODEL_OUTPUT_EMPTY"
  );
  await assert.rejects(
    adapter.generate({ context: { runId: "RUN-1" }, outputSchema }),
    (error) => error.code === "MODEL_OUTPUT_SCHEMA_INVALID"
  );
});
