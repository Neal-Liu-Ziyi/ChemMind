import {
  approveExperimentCandidate,
  deferExperimentCandidate,
  generateExperimentCandidates,
  getResearchState,
  getSystemStatus,
  resetResearchState,
  submitExperimentResult
} from "../services/research-service.mjs";

function json(res, status, value) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  res.end(JSON.stringify(value));
}

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  if (!chunks.length) return {};
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

export async function handleApiRequest(req, res, pathname) {
  try {
    if (req.method === "GET" && pathname === "/api/state") {
      return json(res, 200, await getResearchState());
    }

    if (req.method === "GET" && pathname === "/api/system/status") {
      return json(res, 200, getSystemStatus());
    }

    if (req.method === "POST" && pathname === "/api/reset") {
      return json(res, 200, await resetResearchState());
    }

    if (req.method === "POST" && pathname === "/api/candidates/generate") {
      return json(res, 200, await generateExperimentCandidates());
    }

    const approveMatch = pathname.match(/^\/api\/candidates\/([^/]+)\/approve$/);
    if (req.method === "POST" && approveMatch) {
      return json(res, 200, await approveExperimentCandidate(decodeURIComponent(approveMatch[1])));
    }

    const rejectMatch = pathname.match(/^\/api\/candidates\/([^/]+)\/reject$/);
    if (req.method === "POST" && rejectMatch) {
      const payload = await readBody(req);
      return json(
        res,
        200,
        await deferExperimentCandidate(decodeURIComponent(rejectMatch[1]), payload.reason)
      );
    }

    const resultMatch = pathname.match(/^\/api\/experiments\/([^/]+)\/result$/);
    if (req.method === "POST" && resultMatch) {
      return json(
        res,
        200,
        await submitExperimentResult(decodeURIComponent(resultMatch[1]), await readBody(req))
      );
    }

    return json(res, 404, { error: "API endpoint not found" });
  } catch (error) {
    return json(res, 400, { error: error.message });
  }
}
