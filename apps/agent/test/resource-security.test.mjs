import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, symlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
test('credential-like values after assignment, quotes or Chinese prose are detected without matching word suffixes',()=>{
 const key='sk-'+ 'a'.repeat(48),bearer='Bearer '+ 'b'.repeat(32);
 for(const text of [`OPENAI_API_KEY=${key}`,`"${key}"`,`密钥${key}`,`Authorization:${bearer}`])assert.equal(scanForSensitiveData({text}).safe,false);
 assert.equal(scanForSensitiveData({text:'task-'+ 'a'.repeat(48)}).safe,true);
});
import {
  CapabilityTokenService,
  CredentialReferenceResolver,
  LocalSandboxProvider,
  ProcessSandboxProvider,
  ResourceSecurityError,
  ToolProxy,
  assertCapabilityRequest,
  authorizeNetworkEgress,
  buildLinuxBubblewrapArgs,
  detectOsSandbox,
  pythonFrameworkHelper,
  resolveAndAuthorizeNetworkEgress,
  scanForSensitiveData,
  validateCredentialReference
} from "../src/index.mjs";

class MemoryTokenStore {
  records = new Map();
  async insert(record) { this.records.set(record.tokenId, { ...record }); }
  async get(tokenId) { return this.records.get(tokenId) || null; }
  async expire(tokenId) { this.records.get(tokenId).status = "expired"; }
  async revoke(tokenId, reason) { Object.assign(this.records.get(tokenId), { status: "revoked", revocationReason: reason }); }
}

test("Role Permission Matrix denies unknown tools, scopes, and side effects", () => {
  assert.doesNotThrow(() => assertCapabilityRequest({
    roleId: "retrieval-worker",
    toolId: "search-literature",
    scopes: ["literature:read"],
    sideEffectLevel: "read-only"
  }));
  assert.throws(() => assertCapabilityRequest({
    roleId: "retrieval-worker",
    toolId: "delete-project",
    scopes: ["project:delete"],
    sideEffectLevel: "researcher-confirmed"
  }), (error) => error.code === "TOOL_NOT_ALLOWED");
});

test("Local Sandbox rejects traversal, absolute paths, symlinks, file types, and quotas", async (t) => {
  const rootDir = await mkdtemp(path.join(os.tmpdir(), "auto-r-sandbox-test-"));
  const provider = new LocalSandboxProvider({ rootDir, defaultQuota: {
    maxFileBytes: 30,
    maxTotalBytes: 500,
    maxFiles: 3
  } });
  const sandbox = await provider.provision({
    runId: "RUN-001",
    agentId: "retrieval-001",
    projectId: "PRJ-001",
    roleId: "retrieval-worker",
    inputRefs: ["LIT-001"]
  });
  t.after(() => provider.destroy(sandbox));
  assert.equal((await provider.readInputManifest(sandbox)).hostAccess, false);
  const input = await provider.writeInputFile(sandbox, "source.pdf", Buffer.from("%PDF-1.4\n"));
  assert.match(input.contentHash, /^sha256:/);
  await assert.rejects(provider.writeInputFile(sandbox, "secret.txt", Buffer.from("blocked")), (error) => error.code === "FILE_TYPE_NOT_ALLOWED");
  await assert.rejects(provider.resolvePath(sandbox, "scratch", "../secret.txt"),
    (error) => error.code === "UNSAFE_PATH");
  await assert.rejects(provider.resolvePath(sandbox, "scratch", "/tmp/secret.txt"),
    (error) => error.code === "UNSAFE_PATH");
  await assert.rejects(provider.writeFile(sandbox, "inputs", "write.txt", "blocked"),
    (error) => error.code === "READ_ONLY_AREA");
  await assert.rejects(provider.writeFile(sandbox, "scratch", "script.sh", "blocked"),
    (error) => error.code === "FILE_TYPE_NOT_ALLOWED");
  await provider.writeFile(sandbox, "scratch", "note.txt", "bounded");
  await assert.rejects(provider.writeFile(sandbox, "scratch", "large.txt", "x".repeat(31)),
    (error) => error.code === "FILE_QUOTA_EXCEEDED");
  await mkdir(path.join(sandbox.root, "scratch", "links"));
  await symlink(os.tmpdir(), path.join(sandbox.root, "scratch", "links", "outside"));
  await assert.rejects(provider.resolvePath(sandbox, "scratch", "links/outside/file.txt"),
    (error) => error.code === "SYMLINK_ESCAPE");
});

test("Network egress is deny-by-default and blocks local/private destinations", () => {
  assert.throws(() => authorizeNetworkEgress({ url: "https://example.com/search", method: "GET" }),
    (error) => error.code === "EGRESS_NOT_ALLOWLISTED");
  assert.throws(() => authorizeNetworkEgress({ url: "http://127.0.0.1/admin", method: "GET" }, [{
    policyId: "bad",
    baseUrl: "http://127.0.0.1",
    pathPrefix: "/",
    methods: ["GET"],
    dataClasses: ["public"]
  }]), (error) => error.code === "EGRESS_DESTINATION_FORBIDDEN");
  assert.throws(() => authorizeNetworkEgress({ url: "https://[::ffff:127.0.0.1]/admin", method: "GET" }, [{
    policyId: "mapped-loopback",
    baseUrl: "https://[::ffff:127.0.0.1]",
    pathPrefix: "/",
    methods: ["GET"],
    dataClasses: ["public"]
  }]), (error) => error.code === "EGRESS_DESTINATION_FORBIDDEN");
  assert.equal(authorizeNetworkEgress({
    url: "https://literature.example/search?q=chemistry",
    method: "POST",
    dataClass: "public"
  }, [{
    policyId: "literature-search-v1",
    baseUrl: "https://literature.example",
    pathPrefix: "/search",
    methods: ["POST"],
    dataClasses: ["public"]
  }]).policyId, "literature-search-v1");
});

test("DNS resolution is rechecked after origin allowlist matching", async () => {
  const resolver = async () => [{ address: "127.0.0.1", family: 4 }];
  await assert.rejects(resolveAndAuthorizeNetworkEgress({
    url: "https://literature.example/search",
    method: "GET",
    dataClass: "public"
  }, [{
    policyId: "literature-search-v1",
    baseUrl: "https://literature.example",
    pathPrefix: "/search",
    methods: ["GET"],
    dataClasses: ["public"]
  }], resolver), (error) => error.code === "EGRESS_RESOLVED_ADDRESS_FORBIDDEN");
  const allowed = await resolveAndAuthorizeNetworkEgress({
    url: "https://literature.example/search",
    method: "GET",
    dataClass: "public"
  }, [{
    policyId: "literature-search-v1",
    baseUrl: "https://literature.example",
    pathPrefix: "/search",
    methods: ["GET"],
    dataClasses: ["public"]
  }], async () => [{ address: "203.0.113.20", family: 4 }]);
  assert.deepEqual(allowed.resolvedAddresses, ["203.0.113.20"]);
});

test("Tool Proxy enforces schema, DLP, idempotency, egress, and capability binding", async () => {
  const store = new MemoryTokenStore();
  const tokenService = new CapabilityTokenService({ tokenStore: store });
  const issued = await tokenService.issue({
    roleId: "retrieval-worker",
    agentId: "retrieval-001",
    runId: "RUN-001",
    projectId: "PRJ-001",
    toolId: "get-source-span",
    scopes: ["source-span:read"],
    sideEffectLevel: "read-only",
    resourceIds: ["SPAN-001"]
  });
  let calls = 0;
  const proxy = new ToolProxy({
    registry: new Map([[
      "get-source-span",
      {
        status: "active",
        inputSchema: { type: "object", required: ["sourceSpanId"], additionalProperties: false, properties: { sourceSpanId: { type: "string" } } },
        outputSchema: { type: "object", required: ["text"], additionalProperties: false, properties: { text: { type: "string" } } }
      }
    ]]),
    tokenService,
    invoke: async () => { calls += 1; return { text: "source text" }; }
  });
  const request = {
    token: issued.token,
    roleId: "retrieval-worker",
    agentId: "retrieval-001",
    runId: "RUN-001",
    projectId: "PRJ-001",
    toolId: "get-source-span",
    scopes: ["source-span:read"],
    sideEffectLevel: "read-only",
    resourceIds: ["SPAN-001"],
    input: { sourceSpanId: "SPAN-001" },
    idempotencyKey: "span-001"
  };
  const firstInvocation = await proxy.invoke(request);
  assert.equal(firstInvocation.output.text, "source text");
  assert.equal(firstInvocation.invocationId, undefined);
  assert.equal((await proxy.invoke(request)).output.text, "source text");
  assert.equal(calls, 1);
  await assert.rejects(proxy.invoke({ ...request, input: { sourceSpanId: "SPAN-001", secret: "x" } }),
    (error) => error.code === "TOOL_SCHEMA_EXTRA_FIELD");
  await assert.rejects(proxy.invoke({ ...request, input: { sourceSpanId: "SPAN-001" }, idempotencyKey: "span-002", networkRequest: { url: "https://example.com" } }),
    (error) => error.code === "EGRESS_NOT_ALLOWLISTED");
  const egressProxy = new ToolProxy({
    registry: new Map([[
      "get-source-span",
      {
        status: "active",
        inputSchema: { type: "object", required: ["sourceSpanId"], properties: { sourceSpanId: { type: "string" } } },
        outputSchema: { type: "object", required: ["text"], properties: { text: { type: "string" } } }
      }
    ]]),
    tokenService,
    egressAllowlist: [{
      policyId: "literature-search-v1",
      baseUrl: "https://literature.example",
      pathPrefix: "/search",
      methods: ["GET"],
      dataClasses: ["public"]
    }],
    networkResolver: async () => [{ address: "192.168.1.20", family: 4 }],
    invoke: async () => ({ text: "never reached" })
  });
  await assert.rejects(egressProxy.invoke({ ...request, idempotencyKey: "span-003", networkRequest: {
    url: "https://literature.example/search",
    method: "GET",
    dataClass: "public"
  } }), (error) => error.code === "EGRESS_RESOLVED_ADDRESS_FORBIDDEN");
  assert.equal(scanForSensitiveData({ credentialRef: "vault://provider/model" }).safe, true);
  assert.equal(scanForSensitiveData({ apiKey: "not-safe" }).safe, false);
  assert.equal(validateCredentialReference("vault://model/provider"), "vault://model/provider");
  assert.throws(() => validateCredentialReference("https://provider/key"),
    (error) => error.code === "CREDENTIAL_REFERENCE_INVALID");
  const resolver = new CredentialReferenceResolver({ resolve: async (reference) => {
    assert.equal(reference, "vault://model/provider");
    return "credential-never-returned-to-agent";
  } });
  assert.equal(await resolver.resolve("vault://model/provider", { runId: "RUN-001" }), "credential-never-returned-to-agent");
});

test("Tool Proxy requires an active capability binding when the Harness enables the boundary", async () => {
  const store = new MemoryTokenStore();
  const tokenService = new CapabilityTokenService({ tokenStore: store });
  const issued = await tokenService.issue({
    roleId: "retrieval-worker",
    agentId: "retrieval-001",
    runId: "RUN-001",
    projectId: "PRJ-001",
    toolId: "get-source-span",
    scopes: ["source-span:read"],
    sideEffectLevel: "read-only",
    resourceIds: ["SPAN-001"]
  });
  const proxy = new ToolProxy({
    requireCapabilityBinding: true,
    registry: new Map([[
      "get-source-span",
      { status: "active", sideEffectLevel: "read-only", requiredScopes: ["source-span:read"], inputSchema: { type: "object", required: ["sourceSpanId"], properties: { sourceSpanId: { type: "string" } } }, outputSchema: { type: "object", required: ["text"], properties: { text: { type: "string" } } } }
    ]]),
    tokenService,
    capabilityBindingVerifier: async ({ tokenRecord, capabilityLoadId }) => {
      assert.equal(tokenRecord.tokenId, issued.tokenId);
      assert.equal(capabilityLoadId, "LOAD-001");
    },
    invoke: async () => ({ text: "source text" })
  });
  const request = {
    token: issued.token,
    roleId: "retrieval-worker",
    agentId: "retrieval-001",
    runId: "RUN-001",
    projectId: "PRJ-001",
    toolId: "get-source-span",
    scopes: ["source-span:read"],
    sideEffectLevel: "read-only",
    resourceIds: ["SPAN-001"],
    input: { sourceSpanId: "SPAN-001" },
    idempotencyKey: "bound-001"
  };
  await assert.rejects(proxy.invoke(request), (error) => error.code === "CAPABILITY_BINDING_REQUIRED");
  assert.equal((await proxy.invoke({ ...request, capabilityRequestId: "REQ-001", capabilityAuthorizationId: "AUTH-001", capabilityLoadId: "LOAD-001" })).output.text, "source text");
});

test("Process Sandbox fails closed when OS isolation is unavailable", async () => {
  const provider = new ProcessSandboxProvider({
    sandboxProvider: {},
    osSandbox: async () => ({ available: false, type: "unavailable", command: null })
  });
  await assert.rejects(provider.execute({
    sandbox: { root: "/tmp/sandbox", sandboxId: "SBX-1", runId: "RUN-1", agentId: "AG-1", projectId: "PRJ-1", quota: {} },
    taskModule: "/tmp/sandbox/scratch/task.mjs"
  }), (error) => error.code === "OS_ISOLATION_UNAVAILABLE");
  const isolation = await detectOsSandbox();
  assert.equal(typeof isolation.available, "boolean");
});

test("macOS Command Line Tools Python permits only its exact Framework helper", () => {
  assert.equal(
    pythonFrameworkHelper("/Library/Developer/CommandLineTools/Library/Frameworks/Python3.framework/Versions/3.9/bin/python3.9"),
    "/Library/Developer/CommandLineTools/Library/Frameworks/Python3.framework/Versions/3.9/Resources/Python.app/Contents/MacOS/Python"
  );
  assert.equal(pythonFrameworkHelper("/opt/homebrew/bin/python3"), null);
  assert.equal(pythonFrameworkHelper("/tmp/Python3.framework/Versions/3.9/bin/python3.9"), null);
});

test("Linux bubblewrap plan exposes only the exact runtime and the current Sandbox", () => {
  const commandArgs = buildLinuxBubblewrapArgs({
    sandboxRoot: "/tmp/auto-r/RUN-001/worker-001",
    scratch: "/tmp/auto-r/RUN-001/worker-001/scratch",
    outputs: "/tmp/auto-r/RUN-001/worker-001/outputs",
    runtimePath: "/usr/bin/python3",
    runtimeType: "python",
    modulePath: "/tmp/auto-r/RUN-001/worker-001/scratch/task.py",
    args: ["--mode", "audit"],
    env: { AUTO_R_RUN_ID: "RUN-001", AUTO_R_SANDBOX_ID: "SBX-001" },
    runtimeReadOnlyPaths: ["/opt/auto-r/paddleocr"]
  });
  assert.ok(commandArgs.includes("--unshare-all"));
  assert.ok(commandArgs.includes("--unshare-net"));
  assert.ok(commandArgs.includes("--clearenv"));
  assert.ok(commandArgs.some((v,i)=>v==='--setenv'&&commandArgs[i+1]==='HOME'&&commandArgs[i+2]==='/sandbox/scratch'));
  assert.ok(commandArgs.includes("/sandbox/scratch/task.py"));
  assert.ok(!commandArgs.some((value, index) => value === "/" && commandArgs[index - 1] === "--ro-bind"));
  assert.ok(!commandArgs.some((value) => value.includes("/Users/")));
  assert.ok(commandArgs.some((value, index) => value === "/usr/bin" && commandArgs[index - 1] === "--tmpfs"));
  assert.ok(commandArgs.some((value, index) => value === "/usr/bin/python3" && commandArgs[index - 1] === "--ro-bind"));
  assert.ok(commandArgs.some((value, index) => value === "/opt" && commandArgs[index - 1] === "--ro-bind-try"));
  assert.doesNotThrow(() => buildLinuxBubblewrapArgs({
    sandboxRoot: "/tmp/auto-r/RUN-001/worker-001",
    scratch: "/tmp/auto-r/RUN-001/worker-001/scratch",
    outputs: "/tmp/auto-r/RUN-001/worker-001/outputs",
    runtimePath: "/opt/auto-r/conda/envs/paddleocr/bin/python",
    runtimeType: "python",
    modulePath: "/tmp/auto-r/RUN-001/worker-001/scratch/task.py",
    args: [],
    env: {},
    runtimeReadOnlyPaths: ["/opt/auto-r/paddleocr"]
  }));
  assert.throws(() => buildLinuxBubblewrapArgs({
    sandboxRoot: "/tmp/auto-r/RUN-001/worker-001",
    scratch: "/tmp/auto-r/RUN-001/worker-001/scratch",
    outputs: "/tmp/auto-r/RUN-001/worker-001/outputs",
    runtimePath: "/opt/custom/python",
    runtimeType: "python",
    modulePath: "/tmp/auto-r/RUN-001/worker-001/scratch/task.py",
    args: [],
    env: {}
  }), (error) => error.code === "LINUX_RUNTIME_OUTSIDE_ISOLATED_ROOT");
});

test('Linux shared Python binds only autoresearch, never the home or other environments',()=>{
  const root=path.join(os.homedir(),'miniforge3/envs/autoresearch');
  const input={sandboxRoot:'/tmp/auto-r-test',scratch:'/tmp/auto-r-test/scratch',outputs:'/tmp/auto-r-test/outputs',runtimePath:path.join(root,'bin/python3.11'),runtimeType:'python',modulePath:'/tmp/auto-r-test/scratch/task.py',args:[],env:{},runtimeReadOnlyPaths:[path.join(root,'lib/python3.11/site-packages')]};
  const args=buildLinuxBubblewrapArgs(input);
  assert.ok(args.some((v,i)=>v==='--ro-bind'&&args[i+1]===root&&args[i+2]===root));
  assert.ok(!args.includes(os.homedir()));
  assert.ok(!args.includes(path.dirname(root)));
  assert.throws(()=>buildLinuxBubblewrapArgs({...input,runtimePath:path.join(os.homedir(),'miniforge3/envs/other/bin/python')}),e=>e.code==='LINUX_RUNTIME_OUTSIDE_ISOLATED_ROOT');
});

test("Process Sandbox enforces runtime-specific task module types", async (t) => {
  const rootDir = await mkdtemp(path.join(os.tmpdir(), "auto-r-runtime-type-test-"));
  const local = new LocalSandboxProvider({ rootDir });
  const sandbox = await local.provision({
    runId: "RUN-RUNTIME-TYPE",
    agentId: "chemistry-001",
    projectId: "PRJ-001",
    roleId: "chemistry-extractor"
  });
  t.after(async () => {
    await local.destroy(sandbox);
    await rm(rootDir, { recursive: true, force: true });
  });
  const taskModule = path.join(sandbox.root, "scratch", "task.mjs");
  await writeFile(taskModule, "console.log('{}');");
  const provider = new ProcessSandboxProvider({
    sandboxProvider: local,
    osSandbox: async () => ({ available: true, type: "test-isolation", command: "/usr/bin/true" })
  });
  await assert.rejects(provider.execute({
    sandbox,
    taskModule,
    runtime: { type: "python", executable: "/usr/bin/python3" }
  }), (error) => error.code === "PROCESS_MODULE_TYPE_FORBIDDEN");
  await assert.rejects(provider.execute({
    sandbox,
    taskModule,
    runtime: { type: "node", readOnlyPaths: [rootDir] }
  }), (error) => error.code === "PROCESS_RUNTIME_READ_PATH_FORBIDDEN");
});

test("Process Sandbox runs only inside the OS boundary when available", { skip: process.platform !== "darwin", concurrency: false }, async (t) => {
  const rootDir = await mkdtemp(path.join(os.tmpdir(), "auto-r-process-test-"));
  const local = new LocalSandboxProvider({ rootDir });
  const sandbox = await local.provision({
    runId: "RUN-OS-TEST",
    agentId: "agent-001",
    projectId: "PRJ-001",
    roleId: "retrieval-worker"
  });
  t.after(async () => {
    await local.destroy(sandbox);
    await rm(rootDir, { recursive: true, force: true });
  });
  const taskModule = path.join(sandbox.root, "scratch", "task.mjs");
  const hostFixture = path.join(rootDir, "outside-workspace.txt");
  await writeFile(hostFixture, "host-only fixture");
  await writeFile(taskModule, `import fs from "node:fs";
const outputPath = new URL("../outputs/result.json", import.meta.url);
let hostRead = "blocked";
try { fs.readFileSync(${JSON.stringify(hostFixture)}, "utf8"); hostRead = "allowed"; } catch {}
fs.writeFileSync(outputPath, JSON.stringify({ sandbox: process.env.AUTO_R_SANDBOX_ID, cwd: process.cwd(), hostRead }));
console.log(JSON.stringify({ sandbox: process.env.AUTO_R_SANDBOX_ID, cwd: process.cwd(), hostRead }));\n`);
  const provider = new ProcessSandboxProvider({ sandboxProvider: local });
  let result;
  try {
    result = await provider.execute({ sandbox, taskModule, timeoutMs: 10_000 });
  } catch (error) {
    if (/sandbox_apply: Operation not permitted/.test(error.details?.stderr || "")) {
      t.skip("macOS host denied nested sandbox-exec for this test process");
      return;
    }
    throw error;
  }
  const output = JSON.parse(result.stdout.trim());
  assert.equal(result.isolation, "macos-sandbox-exec");
  assert.equal(output.sandbox, sandbox.sandboxId);
  assert.equal(output.hostRead, "blocked");
  assert.match(output.cwd, /scratch$/);
});

test("Python Process Sandbox blocks repository reads and network access", { skip: process.platform !== "darwin", concurrency: false }, async (t) => {
  const rootDir = await mkdtemp(path.join(os.tmpdir(), "auto-r-python-process-test-"));
  const local = new LocalSandboxProvider({ rootDir });
  const sandbox = await local.provision({
    runId: "RUN-PYTHON-OS-TEST",
    agentId: "chemistry-001",
    projectId: "PRJ-001",
    roleId: "chemistry-extractor",
    quota: { maxFileBytes: 200_000, maxTotalBytes: 500_000, maxFiles: 10 }
  });
  t.after(async () => {
    await local.destroy(sandbox);
    await rm(rootDir, { recursive: true, force: true });
  });
  const taskModule = path.join(sandbox.root, "scratch", "worker.py");
  await local.writeTaskModule(sandbox, "worker.py", `import json, socket, subprocess, sys
request = json.loads(sys.stdin.readline())
host_read = "blocked"
network = "blocked"
child_process = "blocked"
try:
    open(${JSON.stringify(path.join(process.cwd(), ".env"))}, "r", encoding="utf-8").read()
    host_read = "allowed"
except Exception:
    pass
try:
    socket.create_connection(("127.0.0.1", 9), timeout=0.1)
    network = "allowed"
except Exception:
    pass
try:
    subprocess.run(["/usr/bin/true"], check=True)
    child_process = "allowed"
except Exception:
    pass
print(json.dumps({"requestId": request["requestId"], "hostRead": host_read, "network": network, "childProcess": child_process, "cwd": __import__("os").getcwd()}))
`);
  const provider = new ProcessSandboxProvider({ sandboxProvider: local });
  let result;
  try {
    result = await provider.execute({
      sandbox,
      taskModule,
      runtime: { type: "python", executable: process.env.AUTO_R_PYTHON_EXECUTABLE || path.join(os.homedir(), "miniforge3/envs/autoresearch/bin/python") },
      stdin: `${JSON.stringify({ requestId: "REQ-PYTHON-001" })}\n`,
      timeoutMs: 10_000,
      outputByteLimit: 100_000
    });
  } catch (error) {
    if (/sandbox_apply: Operation not permitted/.test(error.details?.stderr || "")) {
      t.skip("macOS host denied nested sandbox-exec for this test process");
      return;
    }
    throw error;
  }
  const output = JSON.parse(result.stdout.trim());
  assert.equal(output.requestId, "REQ-PYTHON-001");
  assert.equal(output.hostRead, "blocked");
  assert.equal(output.network, "blocked");
  assert.equal(output.childProcess, "blocked");
  assert.match(output.cwd, /scratch$/);
});

test("Process Sandbox rejects symlinked task modules outside the Sandbox", { skip: process.platform !== "darwin", concurrency: false }, async (t) => {
  const rootDir = await mkdtemp(path.join(os.tmpdir(), "auto-r-process-link-test-"));
  const local = new LocalSandboxProvider({ rootDir });
  const sandbox = await local.provision({
    runId: "RUN-LINK-TEST",
    agentId: "agent-001",
    projectId: "PRJ-001",
    roleId: "retrieval-worker"
  });
  t.after(async () => {
    await local.destroy(sandbox);
    await rm(rootDir, { recursive: true, force: true });
  });
  const outsideModule = path.join(rootDir, "outside.mjs");
  await writeFile(outsideModule, "console.log(\"outside\");");
  const linkedModule = path.join(sandbox.root, "scratch", "linked.mjs");
  await symlink(outsideModule, linkedModule);
  const provider = new ProcessSandboxProvider({ sandboxProvider: local });
  await assert.rejects(provider.execute({
    sandbox,
    taskModule: linkedModule,
    timeoutMs: 10_000
  }), (error) => error.code === "PROCESS_MODULE_ESCAPE");
});

test("Capability Tokens are hashed, short-lived, bound, non-transferable, and revocable", async () => {
  const store = new MemoryTokenStore();
  let now = new Date("2026-08-27T00:00:00.000Z");
  const service = new CapabilityTokenService({ tokenStore: store, clock: () => now });
  const issued = await service.issue({
    roleId: "retrieval-worker",
    agentId: "retrieval-001",
    runId: "RUN-001",
    projectId: "PRJ-001",
    toolId: "get-source-span",
    scopes: ["source-span:read"],
    sideEffectLevel: "read-only",
    resourceIds: ["SPAN-001"],
    expiresInSeconds: 60
  });
  assert.equal(issued.transferable, false);
  assert.equal(store.records.get(issued.tokenId).tokenHash.includes(issued.token), false);
  const expected = {
    agentId: "retrieval-001",
    runId: "RUN-001",
    projectId: "PRJ-001",
    toolId: "get-source-span",
    sideEffectLevel: "read-only",
    scopes: ["source-span:read"],
    resourceIds: ["SPAN-001"]
  };
  assert.equal((await service.verify(issued.token, expected)).tokenId, issued.tokenId);
  await assert.rejects(service.verify(issued.token, { ...expected, projectId: "PRJ-OTHER" }),
    (error) => error.code === "TOKEN_BINDING_MISMATCH");
  await service.revoke(issued.tokenId, "test revocation");
  await assert.rejects(service.verify(issued.token, expected),
    (error) => error.code === "TOKEN_UNAVAILABLE");
  const expiring = await service.issue({
    roleId: "retrieval-worker",
    agentId: "retrieval-001",
    runId: "RUN-001",
    projectId: "PRJ-001",
    toolId: "get-source-span",
    scopes: ["source-span:read"],
    sideEffectLevel: "read-only",
    resourceIds: ["SPAN-001"],
    expiresInSeconds: 1
  });
  now = new Date("2026-08-27T00:00:02.000Z");
  await assert.rejects(service.verify(expiring.token, expected),
    (error) => error.code === "TOKEN_EXPIRED");
});
