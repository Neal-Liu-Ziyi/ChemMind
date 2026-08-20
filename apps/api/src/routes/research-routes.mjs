import {
  addProjectEvidence,
  addProjectReaction,
  addHypothesisEvidenceLink,
  addProjectHypothesis,
  archiveResearchProject,
  approveExperimentCandidate,
  createResearchProject,
  deferExperimentCandidate,
  exportProjectReactions,
  generateExperimentCandidates,
  getProjectAuditEvents,
  getProjectHypothesisHistory,
  getResearchProjects,
  getResearchState,
  getSystemStatus,
  permanentlyDeleteResearchProject,
  resetResearchState,
  restoreResearchProject,
  reviseProjectHypothesis,
  submitExperimentResult
} from "../services/research-service.mjs";
import { ContractValidationError } from "../../../../packages/contracts/src/research-contracts.mjs";

function json(res, status, value) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  res.end(JSON.stringify(value));
}

function csv(res, filename, value) {
  res.writeHead(200, {
    "Content-Type": "text/csv; charset=utf-8",
    "Content-Disposition": `attachment; filename="${filename}"`,
    "Cache-Control": "no-store"
  });
  res.end(value);
}

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  if (!chunks.length) return {};
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

export async function handleApiRequest(req, res, url) {
  const pathname = url.pathname;
  const selectedProjectId = () => url.searchParams.get("projectId") || undefined;
  try {
    if (req.method === "GET" && pathname === "/api/state") {
      return json(res, 200, await getResearchState(selectedProjectId()));
    }

    if (req.method === "GET" && pathname === "/api/system/status") {
      return json(res, 200, await getSystemStatus());
    }

    if (req.method === "GET" && pathname === "/api/projects") {
      return json(res, 200, await getResearchProjects());
    }

    if (req.method === "POST" && pathname === "/api/projects") {
      return json(res, 201, await createResearchProject(await readBody(req)));
    }

    const archiveMatch = pathname.match(/^\/api\/projects\/([^/]+)\/archive$/);
    if (req.method === "POST" && archiveMatch) {
      return json(
        res,
        200,
        await archiveResearchProject(decodeURIComponent(archiveMatch[1]))
      );
    }

    const restoreMatch = pathname.match(/^\/api\/projects\/([^/]+)\/restore$/);
    if (req.method === "POST" && restoreMatch) {
      return json(
        res,
        200,
        await restoreResearchProject(decodeURIComponent(restoreMatch[1]))
      );
    }

    const projectMatch = pathname.match(/^\/api\/projects\/([^/]+)$/);
    if (req.method === "DELETE" && projectMatch) {
      return json(
        res,
        200,
        await permanentlyDeleteResearchProject(
          decodeURIComponent(projectMatch[1]),
          await readBody(req)
        )
      );
    }

    if (req.method === "POST" && pathname === "/api/reset") {
      return json(res, 200, await resetResearchState(selectedProjectId()));
    }

    if (req.method === "POST" && pathname === "/api/candidates/generate") {
      return json(res, 200, await generateExperimentCandidates(selectedProjectId()));
    }

    const evidenceMatch = pathname.match(/^\/api\/projects\/([^/]+)\/evidence$/);
    if (req.method === "POST" && evidenceMatch) {
      return json(
        res,
        201,
        await addProjectEvidence(
          decodeURIComponent(evidenceMatch[1]),
          await readBody(req)
        )
      );
    }

    const reactionExportMatch = pathname.match(
      /^\/api\/projects\/([^/]+)\/reactions\/export\.csv$/
    );
    if (req.method === "GET" && reactionExportMatch) {
      const exported = await exportProjectReactions(
        decodeURIComponent(reactionExportMatch[1])
      );
      return csv(res, exported.filename, exported.csv);
    }

    const reactionsMatch = pathname.match(/^\/api\/projects\/([^/]+)\/reactions$/);
    if (req.method === "POST" && reactionsMatch) {
      return json(
        res,
        201,
        await addProjectReaction(
          decodeURIComponent(reactionsMatch[1]),
          await readBody(req)
        )
      );
    }

    const hypothesesMatch = pathname.match(/^\/api\/projects\/([^/]+)\/hypotheses$/);
    if (req.method === "POST" && hypothesesMatch) {
      return json(
        res,
        201,
        await addProjectHypothesis(
          decodeURIComponent(hypothesesMatch[1]),
          await readBody(req)
        )
      );
    }

    const hypothesisHistoryMatch = pathname.match(
      /^\/api\/projects\/([^/]+)\/hypotheses\/([^/]+)\/history$/
    );
    if (req.method === "GET" && hypothesisHistoryMatch) {
      return json(
        res,
        200,
        await getProjectHypothesisHistory(
          decodeURIComponent(hypothesisHistoryMatch[1]),
          decodeURIComponent(hypothesisHistoryMatch[2])
        )
      );
    }

    const hypothesisEvidenceMatch = pathname.match(
      /^\/api\/projects\/([^/]+)\/hypotheses\/([^/]+)\/evidence$/
    );
    if (req.method === "POST" && hypothesisEvidenceMatch) {
      return json(
        res,
        201,
        await addHypothesisEvidenceLink(
          decodeURIComponent(hypothesisEvidenceMatch[1]),
          decodeURIComponent(hypothesisEvidenceMatch[2]),
          await readBody(req)
        )
      );
    }

    const hypothesisMatch = pathname.match(
      /^\/api\/projects\/([^/]+)\/hypotheses\/([^/]+)$/
    );
    if (req.method === "PATCH" && hypothesisMatch) {
      return json(
        res,
        200,
        await reviseProjectHypothesis(
          decodeURIComponent(hypothesisMatch[1]),
          decodeURIComponent(hypothesisMatch[2]),
          await readBody(req)
        )
      );
    }

    const auditMatch = pathname.match(/^\/api\/projects\/([^/]+)\/audit$/);
    if (req.method === "GET" && auditMatch) {
      return json(
        res,
        200,
        await getProjectAuditEvents(decodeURIComponent(auditMatch[1]))
      );
    }

    const approveMatch = pathname.match(/^\/api\/candidates\/([^/]+)\/approve$/);
    if (req.method === "POST" && approveMatch) {
      return json(
        res,
        200,
        await approveExperimentCandidate(
          selectedProjectId(),
          decodeURIComponent(approveMatch[1])
        )
      );
    }

    const rejectMatch = pathname.match(/^\/api\/candidates\/([^/]+)\/reject$/);
    if (req.method === "POST" && rejectMatch) {
      const payload = await readBody(req);
      return json(
        res,
        200,
        await deferExperimentCandidate(
          selectedProjectId(),
          decodeURIComponent(rejectMatch[1]),
          payload.reason
        )
      );
    }

    const resultMatch = pathname.match(/^\/api\/experiments\/([^/]+)\/result$/);
    if (req.method === "POST" && resultMatch) {
      return json(
        res,
        200,
        await submitExperimentResult(
          selectedProjectId(),
          decodeURIComponent(resultMatch[1]),
          await readBody(req)
        )
      );
    }

    return json(res, 404, { error: "API endpoint not found" });
  } catch (error) {
    const status = error instanceof ContractValidationError
      ? 422
      : ["Research project not found", "Hypothesis not found", "Evidence record not found"].includes(error.message)
        ? 404
        : 400;
    return json(res, status, { error: error.message, field: error.field });
  }
}
