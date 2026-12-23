import crypto from "node:crypto";
import {
  chmod,
  lstat,
  mkdir,
  readdir,
  readFile,
  rm,
  stat,
  writeFile
} from "node:fs/promises";
import path from "node:path";

export const ROLE_PERMISSION_MATRIX = Object.freeze({
  "computation-worker": Object.freeze({
    version: 1,
    readScopes: ["computation-input:read"],
    writeScopes: ["computation-output:draft"],
    allowedTools: [],
    allowedSkills: [],
    sideEffectLevels: ["read-only", "draft-only"],
    filesystemAreas: ["inputs", "scratch", "outputs"]
  }),
  "research-supervisor": Object.freeze({
    version: 3,
    readScopes: ["brief:read", "run:read", "artifact-metadata:read", "verified-state:read"],
    writeScopes: ["task:propose", "run-state:propose", "approval:request", "capability:request"],
    allowedTools: ["manage-run", "create-task", "request-approval", "request-capability", "get-approved-brief-v1"],
    allowedSkills: ["research-planning-skill-v1"],
    sideEffectLevels: ["read-only", "draft-only"],
    filesystemAreas: ["inputs", "scratch", "outputs"]
  }),
  "retrieval-worker": Object.freeze({
    version: 4,
    readScopes: ["literature:read", "source-span:read", "retrieval-index:read", "online-literature:search"],
    writeScopes: ["finding:draft", "coverage:draft", "capability:request"],
    allowedTools: ["search-literature", "get-source-span", "search-literature-v1", "get-source-span-v1", "discover-online-literature-v2", "discover-online-literature-v3", "discover-online-literature-v4", "request-capability"],
    allowedSkills: ["literature-retrieval-skill-v1", "online-literature-discovery-skill-v2", "online-literature-discovery-skill-v3", "online-literature-discovery-skill-v4"],
    sideEffectLevels: ["read-only", "draft-only"],
    filesystemAreas: ["inputs", "scratch", "outputs"]
  }),
  "chemistry-extractor": Object.freeze({
    version: 1,
    readScopes: ["source-span:read", "schema:read", "encoding-result:read"],
    writeScopes: ["structured-extraction:draft"],
    allowedTools: ["get-source-span", "encode-smiles", "create-structured-draft"],
    allowedSkills: ["chemistry-extraction-skill-v1"],
    sideEffectLevels: ["read-only", "draft-only"],
    filesystemAreas: ["inputs", "scratch", "outputs"]
  }),
  "verifier-auditor": Object.freeze({
    version: 1,
    readScopes: ["artifact:read", "source-span:read", "manifest:read", "environment-evidence:read"],
    writeScopes: ["review:create", "verification-report:create", "failure:attribute"],
    allowedTools: ["get-artifact", "get-source-span", "verify-assertion", "create-review"],
    allowedSkills: ["citation-review-skill-v1"],
    sideEffectLevels: ["read-only", "draft-only"],
    filesystemAreas: ["inputs", "scratch", "outputs"]
  })
});

export class ResourceSecurityError extends Error {
  constructor(message, code, details = {}) {
    super(message);
    this.name = "ResourceSecurityError";
    this.code = code;
    this.details = details;
  }
}

export function getRolePermissionPolicy(roleId) {
  const policy = ROLE_PERMISSION_MATRIX[roleId];
  if (!policy) {
    throw new ResourceSecurityError("Agent role has no permission policy", "ROLE_POLICY_MISSING", {
      roleId
    });
  }
  return policy;
}

export function assertCapabilityRequest({ roleId, toolId, scopes, sideEffectLevel }) {
  const policy = getRolePermissionPolicy(roleId);
  if (!policy.allowedTools.includes(toolId)) {
    throw new ResourceSecurityError("Tool is not allowed for Agent role", "TOOL_NOT_ALLOWED", {
      roleId,
      toolId
    });
  }
  const allowedScopes = new Set([...policy.readScopes, ...policy.writeScopes]);
  const deniedScope = scopes.find((scope) => !allowedScopes.has(scope));
  if (deniedScope) {
    throw new ResourceSecurityError("Scope is not allowed for Agent role", "SCOPE_NOT_ALLOWED", {
      roleId,
      deniedScope
    });
  }
  if (!policy.sideEffectLevels.includes(sideEffectLevel)) {
    throw new ResourceSecurityError(
      "Side-effect level is not allowed for Agent role",
      "SIDE_EFFECT_NOT_ALLOWED",
      { roleId, sideEffectLevel }
    );
  }
  return policy;
}

function validateIdentifier(value, field) {
  const normalized = String(value || "").normalize("NFC");
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,199}$/.test(normalized)) {
    throw new ResourceSecurityError(`${field} is not a safe identifier`, "UNSAFE_IDENTIFIER", {
      field
    });
  }
  return normalized;
}

function ensureInside(root, candidate) {
  const normalizedRoot = path.resolve(root);
  const normalizedCandidate = path.resolve(candidate);
  if (normalizedCandidate !== normalizedRoot
      && !normalizedCandidate.startsWith(`${normalizedRoot}${path.sep}`)) {
    throw new ResourceSecurityError("Resolved path escapes Sandbox boundary", "PATH_ESCAPE");
  }
  return normalizedCandidate;
}

async function assertNoSymlink(root, candidate) {
  const relative = path.relative(root, candidate);
  let current = root;
  for (const segment of relative.split(path.sep).filter(Boolean)) {
    current = path.join(current, segment);
    try {
      const metadata = await lstat(current);
      if (metadata.isSymbolicLink()) {
        throw new ResourceSecurityError("Sandbox path contains a symbolic link", "SYMLINK_ESCAPE", {
          segment
        });
      }
    } catch (error) {
      if (error.code === "ENOENT") return;
      throw error;
    }
  }
}

async function directoryBytes(directory) {
  let total = 0;
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const entryPath = path.join(directory, entry.name);
    if (entry.isSymbolicLink()) {
      throw new ResourceSecurityError("Sandbox contains an unexpected symbolic link", "SYMLINK_ESCAPE");
    }
    if (entry.isDirectory()) total += await directoryBytes(entryPath);
    else if (entry.isFile()) total += (await stat(entryPath)).size;
  }
  return total;
}

export class LocalSandboxProvider {
  constructor({ rootDir, defaultQuota = {} }) {
    this.rootDir = path.resolve(rootDir);
    this.defaultQuota = {
      maxFileBytes: defaultQuota.maxFileBytes ?? 1_000_000,
      maxTotalBytes: defaultQuota.maxTotalBytes ?? 10_000_000,
      maxFiles: defaultQuota.maxFiles ?? 200
    };
  }

  async provision({ runId, agentId, projectId, roleId, inputRefs = [], quota = {} }) {
    const safeRunId = validateIdentifier(runId, "runId");
    const safeAgentId = validateIdentifier(agentId, "agentId");
    const safeProjectId = validateIdentifier(projectId, "projectId");
    getRolePermissionPolicy(roleId);
    const sandboxRoot = ensureInside(this.rootDir, path.join(this.rootDir, safeRunId, safeAgentId));
    const policy = { ...this.defaultQuota, ...quota };
    await mkdir(path.join(sandboxRoot, "inputs"), { recursive: true, mode: 0o700 });
    await mkdir(path.join(sandboxRoot, "scratch"), { recursive: true, mode: 0o700 });
    await mkdir(path.join(sandboxRoot, "outputs"), { recursive: true, mode: 0o700 });
    const manifest = {
      sandboxId: `SBX-${safeRunId}-${safeAgentId}`,
      runId: safeRunId,
      agentId: safeAgentId,
      projectId: safeProjectId,
      roleId,
      inputRefs,
      quota: policy,
      networkEgress: "deny-by-default",
      hostAccess: false
    };
    await writeFile(path.join(sandboxRoot, "inputs", "manifest.json"), JSON.stringify(manifest, null, 2), {
      encoding: "utf8",
      mode: 0o400
    });
    await chmod(path.join(sandboxRoot, "inputs"), 0o500);
    await writeFile(path.join(sandboxRoot, "policy.json"), JSON.stringify(manifest, null, 2), {
      encoding: "utf8",
      mode: 0o400
    });
    return { ...manifest, root: sandboxRoot };
  }

  async resolvePath(sandbox, area, relativePath) {
    const policy = getRolePermissionPolicy(sandbox.roleId);
    if (!policy.filesystemAreas.includes(area)) {
      throw new ResourceSecurityError("Filesystem area is not allowed", "FILESYSTEM_AREA_NOT_ALLOWED", {
        area
      });
    }
    const normalized = String(relativePath || "").normalize("NFC");
    if (!normalized || path.isAbsolute(normalized) || normalized.includes("\\")
        || normalized.split("/").includes("..") || normalized.includes("\0")) {
      throw new ResourceSecurityError("Relative path is unsafe", "UNSAFE_PATH", { relativePath });
    }
    const areaRoot = ensureInside(sandbox.root, path.join(sandbox.root, area));
    const candidate = ensureInside(areaRoot, path.resolve(areaRoot, normalized));
    await assertNoSymlink(areaRoot, candidate);
    return candidate;
  }

  async writeFile(sandbox, area, relativePath, contents) {
    if (!['scratch', 'outputs'].includes(area)) {
      throw new ResourceSecurityError("Sandbox area is read-only", "READ_ONLY_AREA", { area });
    }
    const buffer = Buffer.isBuffer(contents) ? contents : Buffer.from(String(contents), "utf8");
    if (buffer.length > sandbox.quota.maxFileBytes) {
      throw new ResourceSecurityError("Sandbox file exceeds size limit", "FILE_QUOTA_EXCEEDED");
    }
    const target = await this.resolvePath(sandbox, area, relativePath);
    const extension = path.extname(target).toLowerCase();
    if (![".json", ".txt", ".md", ".csv"].includes(extension)) {
      throw new ResourceSecurityError("Sandbox file type is not allowed", "FILE_TYPE_NOT_ALLOWED", {
        extension
      });
    }
    const areaRoot = path.join(sandbox.root, area);
    const entries = await readdir(areaRoot, { recursive: true });
    if (entries.length >= sandbox.quota.maxFiles) {
      throw new ResourceSecurityError("Sandbox file count exceeds quota", "FILE_COUNT_QUOTA_EXCEEDED");
    }
    const usedBytes = await directoryBytes(areaRoot);
    if (usedBytes + buffer.length > sandbox.quota.maxTotalBytes) {
      throw new ResourceSecurityError("Sandbox total size exceeds quota", "TOTAL_QUOTA_EXCEEDED");
    }
    await mkdir(path.dirname(target), { recursive: true, mode: 0o700 });
    await assertNoSymlink(areaRoot, target);
    await writeFile(target, buffer, { mode: 0o600, flag: "wx" });
    return { relativePath, bytes: buffer.length, area };
  }

  async writeTaskModule(sandbox, relativePath, contents) {
    const buffer = Buffer.isBuffer(contents) ? contents : Buffer.from(String(contents), "utf8");
    if (buffer.length > sandbox.quota.maxFileBytes) {
      throw new ResourceSecurityError("Sandbox task module exceeds size limit", "FILE_QUOTA_EXCEEDED");
    }
    const target = await this.resolvePath(sandbox, "scratch", relativePath);
    if (![".mjs", ".py"].includes(path.extname(target).toLowerCase())) {
      throw new ResourceSecurityError("Sandbox task module must be an .mjs or .py file", "TASK_MODULE_TYPE_INVALID");
    }
    const scratchRoot = path.join(sandbox.root, "scratch");
    const entries = await readdir(scratchRoot, { recursive: true });
    if (entries.length >= sandbox.quota.maxFiles) {
      throw new ResourceSecurityError("Sandbox file count exceeds quota", "FILE_COUNT_QUOTA_EXCEEDED");
    }
    const usedBytes = await directoryBytes(scratchRoot);
    if (usedBytes + buffer.length > sandbox.quota.maxTotalBytes) {
      throw new ResourceSecurityError("Sandbox total size exceeds quota", "TOTAL_QUOTA_EXCEEDED");
    }
    await mkdir(path.dirname(target), { recursive: true, mode: 0o700 });
    await assertNoSymlink(scratchRoot, target);
    await writeFile(target, buffer, { mode: 0o500, flag: "wx" });
    return { relativePath, bytes: buffer.length, area: "scratch", taskModule: true };
  }

  async writeInputFile(sandbox, relativePath, contents) {
    const buffer = Buffer.isBuffer(contents) ? contents : Buffer.from(contents);
    if (buffer.length > sandbox.quota.maxFileBytes) throw new ResourceSecurityError("Sandbox input exceeds size limit", "FILE_QUOTA_EXCEEDED");
    const target = await this.resolvePath(sandbox, "inputs", relativePath);
    const extension = path.extname(target).toLowerCase();
    if (![".pdf", ".png", ".jpg", ".jpeg", ".tif", ".tiff"].includes(extension)) throw new ResourceSecurityError("Sandbox input file type is not allowed", "FILE_TYPE_NOT_ALLOWED", { extension });
    const inputsRoot = path.join(sandbox.root, "inputs");
    const entries = await readdir(inputsRoot, { recursive: true });
    if (entries.length >= sandbox.quota.maxFiles) throw new ResourceSecurityError("Sandbox input file count exceeds quota", "FILE_COUNT_QUOTA_EXCEEDED");
    const usedBytes = await directoryBytes(inputsRoot);
    if (usedBytes + buffer.length > sandbox.quota.maxTotalBytes) throw new ResourceSecurityError("Sandbox total size exceeds quota", "TOTAL_QUOTA_EXCEEDED");
    await chmod(inputsRoot, 0o700);
    try {
      await mkdir(path.dirname(target), { recursive: true, mode: 0o700 });
      await assertNoSymlink(inputsRoot, target);
      await writeFile(target, buffer, { mode: 0o400, flag: "wx" });
    } finally {
      await chmod(inputsRoot, 0o500);
    }
    return { relativePath, bytes: buffer.length, area: "inputs", contentHash: `sha256:${crypto.createHash("sha256").update(buffer).digest("hex")}` };
  }

  async readInputManifest(sandbox) {
    return JSON.parse(await readFile(path.join(sandbox.root, "inputs", "manifest.json"), "utf8"));
  }

  async destroy(sandbox) {
    const sandboxRoot = ensureInside(this.rootDir, sandbox.root);
    if (sandboxRoot === this.rootDir) {
      throw new ResourceSecurityError("Sandbox root cannot be destroyed", "UNSAFE_DESTROY_TARGET");
    }
    await assertNoSymlink(this.rootDir, sandboxRoot);
    await chmod(sandboxRoot, 0o700);
    await chmod(path.join(sandboxRoot, "inputs"), 0o700);
    await rm(sandboxRoot, { recursive: true, force: true });
    return { destroyed: true, sandboxId: sandbox.sandboxId };
  }
}

function isPrivateIpv4(hostname) {
  const parts = hostname.split(".").map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) {
    return false;
  }
  return parts[0] === 10
    || parts[0] === 127
    || (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127)
    || (parts[0] === 169 && parts[1] === 254)
    || (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31)
    || (parts[0] === 192 && parts[1] === 168)
    || (parts[0] === 198 && (parts[1] === 18 || parts[1] === 19))
    || parts[0] >= 224
    || parts[0] === 0;
}

function isForbiddenAddress(hostname) {
  const normalized = String(hostname || "").toLowerCase().replaceAll("[", "").replaceAll("]", "");
  const mappedIpv4 = normalized.match(/^(?:0:0:0:0:0:ffff:|::ffff:)(\d+\.\d+\.\d+\.\d+)$/);
  const mappedHex = normalized.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
  const mappedHexIpv4 = mappedHex
    ? `${parseInt(mappedHex[1], 16) >> 8}.${parseInt(mappedHex[1], 16) & 255}.${parseInt(mappedHex[2], 16) >> 8}.${parseInt(mappedHex[2], 16) & 255}`
    : null;
  return isPrivateIpv4(normalized)
    || Boolean(mappedIpv4 && isPrivateIpv4(mappedIpv4[1]))
    || Boolean(mappedHexIpv4 && isPrivateIpv4(mappedHexIpv4))
    || normalized === "localhost"
    || normalized === "::1"
    || normalized === "0:0:0:0:0:0:0:1"
    || normalized.startsWith("fc")
    || normalized.startsWith("fd")
    || normalized.startsWith("fe80:");
}

export function authorizeNetworkEgress(request, allowlist = []) {
  let target;
  try {
    target = new URL(request.url);
  } catch {
    throw new ResourceSecurityError("Network destination URL is invalid", "INVALID_EGRESS_URL");
  }
  const hostname = target.hostname.toLowerCase();
  if (target.protocol !== "https:" || hostname.endsWith(".local") || isForbiddenAddress(hostname)) {
    throw new ResourceSecurityError("Network destination is forbidden", "EGRESS_DESTINATION_FORBIDDEN", {
      hostname
    });
  }
  const method = String(request.method || "GET").toUpperCase();
  const policy = allowlist.find((entry) => {
    const allowed = new URL(entry.baseUrl);
    return allowed.origin === target.origin
      && target.pathname.startsWith(entry.pathPrefix || "/")
      && (entry.methods || ["GET"]).includes(method)
      && (entry.dataClasses || ["public"]).includes(request.dataClass || "public");
  });
  if (!policy) {
    throw new ResourceSecurityError("Network egress is not allowlisted", "EGRESS_NOT_ALLOWLISTED", {
      origin: target.origin,
      method
    });
  }
  return {
    origin: target.origin,
    pathname: target.pathname,
    method,
    dataClass: request.dataClass || "public",
    requiresResolvedAddressCheck: true,
    policyId: policy.policyId
  };
}

export async function resolveAndAuthorizeNetworkEgress(request, allowlist = [], resolver) {
  const authorization = authorizeNetworkEgress(request, allowlist);
  const lookup = resolver || (await import("node:dns/promises")).lookup;
  const addresses = await lookup(new URL(request.url).hostname, { all: true, verbatim: true });
  if (!addresses.length) {
    throw new ResourceSecurityError("Network destination did not resolve", "EGRESS_DNS_EMPTY");
  }
  for (const address of addresses) {
    const hostname = String(address.address || "").toLowerCase();
    if (isForbiddenAddress(hostname)) {
      throw new ResourceSecurityError("Resolved network address is forbidden", "EGRESS_RESOLVED_ADDRESS_FORBIDDEN", {
        address: hostname
      });
    }
  }
  return { ...authorization, resolvedAddresses: addresses.map((address) => address.address) };
}

export class CapabilityTokenService {
  constructor({ tokenStore, clock = () => new Date() }) {
    this.tokenStore = tokenStore;
    this.clock = clock;
  }

  async issue(request) {
    assertCapabilityRequest(request);
    const expiresInSeconds = Number(request.expiresInSeconds ?? 300);
    if (!Number.isInteger(expiresInSeconds) || expiresInSeconds < 1 || expiresInSeconds > 900) {
      throw new ResourceSecurityError("Capability Token lifetime is invalid", "TOKEN_LIFETIME_INVALID");
    }
    const tokenId = `CAP-TOK-${crypto.randomUUID()}`;
    const secret = crypto.randomBytes(32).toString("base64url");
    const expiresAt = new Date(this.clock().getTime() + expiresInSeconds * 1000);
    const record = {
      tokenId,
      tokenHash: crypto.createHash("sha256").update(secret).digest("hex"),
      roleId: request.roleId,
      agentId: validateIdentifier(request.agentId, "agentId"),
      runId: validateIdentifier(request.runId, "runId"),
      projectId: validateIdentifier(request.projectId, "projectId"),
      toolId: request.toolId,
      scopes: [...request.scopes],
      sideEffectLevel: request.sideEffectLevel,
      resourceIds: [...(request.resourceIds || [])],
      expiresAt: expiresAt.toISOString(),
      transferable: false,
      status: "active"
    };
    await this.tokenStore.insert(record);
    return {
      token: `${tokenId}.${secret}`,
      tokenId,
      expiresAt: record.expiresAt,
      transferable: false
    };
  }

  async verify(presentedToken, expected) {
    const separator = presentedToken.indexOf(".");
    if (separator < 1) throw new ResourceSecurityError("Capability Token is malformed", "TOKEN_MALFORMED");
    const tokenId = presentedToken.slice(0, separator);
    const secret = presentedToken.slice(separator + 1);
    const record = await this.tokenStore.get(tokenId);
    if (!record || record.status !== "active") {
      throw new ResourceSecurityError("Capability Token is unavailable", "TOKEN_UNAVAILABLE");
    }
    const actual = Buffer.from(record.tokenHash, "hex");
    const supplied = Buffer.from(crypto.createHash("sha256").update(secret).digest("hex"), "hex");
    if (actual.length !== supplied.length || !crypto.timingSafeEqual(actual, supplied)) {
      throw new ResourceSecurityError("Capability Token is invalid", "TOKEN_INVALID");
    }
    if (new Date(record.expiresAt) <= this.clock()) {
      await this.tokenStore.expire(tokenId);
      throw new ResourceSecurityError("Capability Token expired", "TOKEN_EXPIRED");
    }
    for (const field of ["agentId", "runId", "projectId", "toolId", "sideEffectLevel"]) {
      if (record[field] !== expected[field]) {
        throw new ResourceSecurityError("Capability Token binding mismatch", "TOKEN_BINDING_MISMATCH", {
          field
        });
      }
    }
    if ((expected.scopes || []).some((scope) => !record.scopes.includes(scope))) {
      throw new ResourceSecurityError("Capability Token scope mismatch", "TOKEN_SCOPE_MISMATCH");
    }
    if ((expected.resourceIds || []).some((id) => !record.resourceIds.includes(id))) {
      throw new ResourceSecurityError("Capability Token resource mismatch", "TOKEN_RESOURCE_MISMATCH");
    }
    return { ...record, tokenHash: undefined };
  }

  async revoke(tokenId, reason) {
    await this.tokenStore.revoke(tokenId, reason);
    return { tokenId, revoked: true };
  }
}
