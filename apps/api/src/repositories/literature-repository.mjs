import crypto from "node:crypto";
import { query, withTransaction } from "./database.mjs";

const PUBLIC_PROJECT_ID = "PRJ-PUBLIC-001";
const makeId = (prefix) => `${prefix}-${crypto.randomUUID()}`;
const iso = (value) => value ? new Date(value).toISOString() : null;

function mapDocument(row) {
  return {
    id: row.id,
    programId: row.program_id,
    uploadedByProjectId: row.uploaded_by_project_id,
    title: row.title,
    doi: row.doi,
    originalFilename: row.original_filename,
    storagePath: row.storage_path,
    sha256: row.sha256,
    fileSize: Number(row.file_size),
    mimeType: row.mime_type,
    status: row.status,
    pageCount: row.page_count == null ? null : Number(row.page_count),
    extractedPageCount: Number(row.extracted_page_count),
    errorMessage: row.error_message,
    parserVersion: row.parser_version,
    ocrSearchable: Boolean(row.ocr_searchable),
    activeOcrRunId: row.active_ocr_run_id || null,
    activeOcrVerificationId: row.active_ocr_verification_id || null,
    activeOcrDecisionId: row.active_ocr_decision_id || null,
    lifecycleStatus: row.lifecycle_status,
    archivedAt: iso(row.archived_at),
    archivedBy: row.archived_by,
    evidenceReferenceCount: Number(row.evidence_reference_count || 0),
    projectEvidenceReferenceCount: Number(row.project_evidence_reference_count || 0),
    linkedProjectCount: Number(row.linked_project_count || 0),
    linkedToProject: Boolean(row.linked_to_project),
    uploadedAt: iso(row.uploaded_at),
    parsedAt: iso(row.parsed_at),
    createdBy: row.created_by
  };
}

function mapPage(row) {
  return {
    id: row.id,
    programId: row.program_id,
    uploadedByProjectId: row.uploaded_by_project_id,
    documentId: row.document_id,
    pageNumber: Number(row.page_number),
    printedPageLabel: row.printed_page_label,
    textContent: row.text_content,
    textItems: row.text_items,
    characterCount: Number(row.character_count),
    extractionSource: row.extraction_source || "pdfjs-text-layer",
    ocrRunId: row.ocr_run_id || null,
    ocrVerificationId: row.verification_id || null,
    ocrDecisionId: row.source_decision_id || null,
    createdAt: iso(row.created_at)
  };
}

async function lockWritableProject(client, projectId) {
  const result = await client.query(
    `SELECT project.*, program.status AS program_status
     FROM projects project
     JOIN research_programs program ON program.id = project.program_id
     WHERE project.id = $1
     FOR UPDATE OF project`,
    [projectId]
  );
  if (!result.rowCount) throw new Error("Research project not found");
  const project = result.rows[0];
  if (project.id === PUBLIC_PROJECT_ID) {
    throw new Error("The public simulation sandbox is read-only. Create a private project to upload literature.");
  }
  if (project.status !== "active") {
    throw new Error("Archived projects are read-only. Restore the project before uploading literature.");
  }
  if (project.program_status !== "active") {
    throw new Error("Archived research programs are read-only. Restore the program before changing literature.");
  }
  return project;
}

async function getProject(client, projectId) {
  const result = await client.query("SELECT * FROM projects WHERE id = $1", [projectId]);
  if (!result.rowCount) throw new Error("Research project not found");
  return result.rows[0];
}

const documentSelect = `
  SELECT d.*,
    EXISTS (
      SELECT 1 FROM project_literature_links current_link
      WHERE current_link.project_id = $1 AND current_link.document_id = d.id
    ) AS linked_to_project,
    (SELECT COUNT(*)::integer
     FROM project_literature_links link
     WHERE link.document_id = d.id) AS linked_project_count,
    (SELECT COUNT(*)::integer
     FROM literature_evidence_spans span
     WHERE span.document_id = d.id) AS evidence_reference_count,
    (SELECT COUNT(*)::integer
     FROM literature_evidence_spans span
     WHERE span.project_id = $1 AND span.document_id = d.id) AS project_evidence_reference_count,
    EXISTS (SELECT 1 FROM active_literature_ocr_pages ocr WHERE ocr.document_id = d.id) AS ocr_searchable,
    (SELECT ocr.ocr_run_id FROM active_literature_ocr_pages ocr WHERE ocr.document_id = d.id ORDER BY ocr.page_number LIMIT 1) AS active_ocr_run_id,
    (SELECT ocr.verification_id FROM active_literature_ocr_pages ocr WHERE ocr.document_id = d.id ORDER BY ocr.page_number LIMIT 1) AS active_ocr_verification_id,
    (SELECT ocr.source_decision_id FROM active_literature_ocr_pages ocr WHERE ocr.document_id = d.id ORDER BY ocr.page_number LIMIT 1) AS active_ocr_decision_id
  FROM literature_documents d
  JOIN projects current_project ON current_project.id = $1
  WHERE d.program_id = current_project.program_id`;

async function insertAuditEvent(client, projectId, item) {
  await client.query(
    `INSERT INTO audit_events (
      id, project_id, cycle, occurred_at, type, title, detail,
      entity_type, entity_id, actor_type, payload
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb)`,
    [
      item.id,
      projectId,
      item.cycle,
      item.timestamp,
      item.type,
      item.title,
      item.detail,
      item.entityType,
      item.entityId,
      item.actorType || "researcher",
      JSON.stringify(item.payload || {})
    ]
  );
}

export async function listLiteratureDocuments(projectId) {
  const result = await query(
    `${documentSelect}
     ORDER BY d.uploaded_at DESC, d.id DESC`,
    [projectId]
  );
  if (!result.rowCount) {
    const project = await query("SELECT 1 FROM projects WHERE id = $1", [projectId]);
    if (!project.rowCount) throw new Error("Research project not found");
  }
  return result.rows.map(mapDocument);
}

export async function getLiteratureDocument(projectId, documentId) {
  const result = await query(
    `${documentSelect} AND d.id = $2`,
    [projectId, documentId]
  );
  if (!result.rowCount) throw new Error("Literature document not found");
  return mapDocument(result.rows[0]);
}

export async function getLiteraturePage(projectId, documentId, pageNumber) {
  const result = await query(
    `SELECT page.id, page.program_id, page.uploaded_by_project_id,
       page.document_id, page.page_number, page.printed_page_label,
       COALESCE(NULLIF(page.text_content, ''), ocr.text_content, '') AS text_content,
       CASE WHEN NULLIF(page.text_content, '') IS NOT NULL THEN page.text_items ELSE COALESCE(ocr.text_items, '[]'::jsonb) END AS text_items,
       length(COALESCE(NULLIF(page.text_content, ''), ocr.text_content, '')) AS character_count,
       page.created_at,
       CASE WHEN NULLIF(page.text_content, '') IS NOT NULL THEN 'pdfjs-text-layer' ELSE 'paddleocr-approved' END AS extraction_source,
       ocr.ocr_run_id, ocr.verification_id, ocr.source_decision_id
     FROM literature_pages page
     JOIN literature_documents document ON document.id = page.document_id
     JOIN projects project ON project.id = $1 AND project.program_id = document.program_id
     LEFT JOIN active_literature_ocr_pages ocr ON ocr.document_id = page.document_id AND ocr.page_number = page.page_number
     WHERE page.document_id = $2 AND page.page_number = $3`,
    [projectId, documentId, pageNumber]
  );
  if (!result.rowCount) throw new Error("Literature page not found");
  return mapPage(result.rows[0]);
}

export async function reserveLiteratureDocument(projectId, input) {
  const reservation = await withTransaction(async (client) => {
    const project = await lockWritableProject(client, projectId);
    const duplicate = await client.query(
      "SELECT * FROM literature_documents WHERE program_id = $1 AND sha256 = $2 FOR UPDATE",
      [project.program_id, input.sha256]
    );
    if (duplicate.rowCount) {
      const linked = await client.query(
        `INSERT INTO project_literature_links (
          program_id, project_id, document_id, linked_by, is_origin
        ) VALUES ($1, $2, $3, 'researcher', FALSE)
        ON CONFLICT (project_id, document_id) DO NOTHING
        RETURNING document_id`,
        [project.program_id, projectId, duplicate.rows[0].id]
      );
      if (linked.rowCount) {
        await insertAuditEvent(client, projectId, {
          id: makeId("EVT"),
          cycle: project.cycle,
          timestamp: new Date(),
          type: "literature-linked",
          title: "Program literature linked to project",
          detail: `${duplicate.rows[0].title} was already stored in the Program and is now available as a source for this Project.`,
          entityType: "literature-document",
          entityId: duplicate.rows[0].id,
          payload: { programId: project.program_id, reusedStoredFile: true }
        });
        await client.query("UPDATE projects SET updated_at = NOW() WHERE id = $1", [projectId]);
      }
      return { documentId: duplicate.rows[0].id, reused: true, linked: Boolean(linked.rowCount) };
    }
    await client.query(
      `INSERT INTO literature_documents (
        id, program_id, uploaded_by_project_id, title, doi, original_filename, storage_path,
        sha256, file_size, mime_type, status, created_by
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'application/pdf', 'processing', 'researcher')`,
      [
        input.id,
        project.program_id,
        projectId,
        input.title,
        input.doi,
        input.originalFilename,
        input.storagePath,
        input.sha256,
        input.fileSize
      ]
    );
    await client.query(
      `INSERT INTO project_literature_links (
        program_id, project_id, document_id, linked_by, is_origin
      ) VALUES ($1, $2, $3, 'researcher', TRUE)`,
      [project.program_id, projectId, input.id]
    );
    await insertAuditEvent(client, projectId, {
      id: makeId("EVT"),
      cycle: project.cycle,
      timestamp: new Date(),
      type: "literature-uploaded",
      title: "Literature PDF uploaded",
      detail: `${input.title} was stored locally and queued for page extraction.`,
      entityType: "literature-document",
      entityId: input.id,
      payload: {
        programId: project.program_id,
        originalFilename: input.originalFilename,
        sha256: input.sha256,
        fileSize: input.fileSize
      }
    });
    await client.query("UPDATE projects SET updated_at = NOW() WHERE id = $1", [projectId]);
    return { documentId: input.id, reused: false, linked: true };
  });
  return {
    document: await getLiteratureDocument(projectId, reservation.documentId),
    reused: reservation.reused,
    linked: reservation.linked
  };
}

export async function completeLiteratureParsing(projectId, documentId, input) {
  await withTransaction(async (client) => {
    const project = await getProject(client, projectId);
    const documentResult = await client.query(
      `SELECT d.*, project.cycle
       FROM literature_documents d
       JOIN projects project ON project.id = $1 AND project.program_id = d.program_id
       WHERE d.id = $2
       FOR UPDATE OF d`,
      [projectId, documentId]
    );
    if (!documentResult.rowCount) throw new Error("Literature document not found");
    if (documentResult.rows[0].status !== "processing") {
      throw new Error("Literature document is not awaiting parsing");
    }
    for (const page of input.pages) {
      await client.query(
        `INSERT INTO literature_pages (
          id, program_id, uploaded_by_project_id, document_id, page_number, printed_page_label,
          text_content, text_items, character_count
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9)`,
        [
          makeId("LPG"),
          project.program_id,
          projectId,
          documentId,
          page.pageNumber,
          page.printedPageLabel || "",
          page.textContent,
          JSON.stringify(page.textItems),
          page.textContent.length
        ]
      );
    }
    await client.query(
      `UPDATE literature_documents
       SET status = $3, page_count = $4, extracted_page_count = $5,
           error_message = $6, parser_version = $7, parsed_at = NOW()
       WHERE program_id = $1 AND id = $2`,
      [
        project.program_id,
        documentId,
        input.status,
        input.pageCount,
        input.pages.filter((page) => page.textContent.trim()).length,
        input.errorMessage || "",
        input.parserVersion
      ]
    );
    await insertAuditEvent(client, projectId, {
      id: makeId("EVT"),
      cycle: documentResult.rows[0].cycle,
      timestamp: new Date(),
      type: "literature-parsed",
      title: "Literature PDF processing completed",
      detail: input.status === "ready"
        ? `${documentResult.rows[0].title} is ready for page-level lexical search.`
        : input.status === "ocr-required"
          ? `${documentResult.rows[0].title} contains insufficient extractable text and requires OCR.`
          : `${documentResult.rows[0].title} could not be parsed.`,
      entityType: "literature-document",
      entityId: documentId,
      actorType: "system",
      payload: {
        status: input.status,
        pageCount: input.pageCount,
        extractedPageCount: input.pages.filter((page) => page.textContent.trim()).length,
        parserVersion: input.parserVersion
      }
    });
  });
  return getLiteratureDocument(projectId, documentId);
}

export async function prepareLiteratureReprocessing(projectId, documentId) {
  return withTransaction(async (client) => {
    const project = await lockWritableProject(client, projectId);
    const result = await client.query(
      `SELECT d.*,
        (SELECT COUNT(*)::integer FROM literature_pages page WHERE page.document_id = d.id) AS page_rows,
        (SELECT COUNT(*)::integer FROM literature_evidence_spans span WHERE span.document_id = d.id) AS evidence_rows
       FROM literature_documents d
       WHERE d.program_id = $1 AND d.id = $2
       FOR UPDATE OF d`,
      [project.program_id, documentId]
    );
    if (!result.rowCount) throw new Error("Literature document not found");
    const document = result.rows[0];
    if (document.lifecycle_status !== "active") {
      throw new Error("Restore the Program document before reprocessing it");
    }
    if (!["processing", "failed"].includes(document.status)) {
      throw new Error("Only processing or failed literature documents can be reprocessed");
    }
    if (Number(document.evidence_rows) > 0) {
      throw new Error("This literature document already has Evidence provenance and cannot be reprocessed");
    }
    if (Number(document.page_rows) > 0) {
      throw new Error("This literature document already has extracted pages; preserve its existing provenance");
    }
    if (document.status === "processing" && Date.now() - new Date(document.uploaded_at).getTime() < 60_000) {
      throw new Error("Literature document is still being processed. Try again after one minute");
    }
    await client.query(
      `UPDATE literature_documents
       SET status = 'processing', page_count = NULL, extracted_page_count = 0,
           error_message = '', parser_version = '', parsed_at = NULL
       WHERE program_id = $1 AND id = $2`,
      [project.program_id, documentId]
    );
    await insertAuditEvent(client, projectId, {
      id: makeId("EVT"),
      cycle: project.cycle,
      timestamp: new Date(),
      type: "literature-reprocess-started",
      title: "Literature PDF reprocessing started",
      detail: `${document.title} was reset for a safe page extraction retry without deleting its source file.`,
      entityType: "literature-document",
      entityId: documentId,
      actorType: "researcher",
      payload: { programId: project.program_id, previousStatus: document.status }
    });
    return mapDocument({ ...document, status: "processing", page_count: null, extracted_page_count: 0, error_message: "", parser_version: "", parsed_at: null });
  });
}

function contextSnippet(text, search) {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (!normalized) return "";
  const lower = normalized.toLowerCase();
  const terms = search.toLowerCase().split(/\s+/).filter((term) => term.length > 1);
  let index = lower.indexOf(search.toLowerCase());
  if (index < 0) index = terms.reduce((found, term) => found >= 0 ? found : lower.indexOf(term), -1);
  if (index < 0) index = 0;
  const start = Math.max(0, index - 180);
  const end = Math.min(normalized.length, index + search.length + 260);
  const quote = normalized.slice(start, end);
  return {
    quote,
    context: `${start > 0 ? "..." : ""}${quote}${end < normalized.length ? "..." : ""}`
  };
}

export async function searchLiteraturePages(projectId, documentId, search) {
  const normalized = String(search || "").trim();
  if (normalized.length < 2 || normalized.length > 200) {
    throw new Error("Literature search must contain between 2 and 200 characters");
  }
  const result = await query(
    `WITH requested_query AS (
      SELECT websearch_to_tsquery('english', $3) AS query
    ), effective_pages AS (
      SELECT p.document_id, p.page_number, p.printed_page_label,
        COALESCE(NULLIF(p.text_content, ''), ocr.text_content, '') AS text_content
      FROM literature_pages p
      JOIN literature_documents d ON d.id = p.document_id
      LEFT JOIN active_literature_ocr_pages ocr ON ocr.document_id = p.document_id AND ocr.page_number = p.page_number
      WHERE p.document_id = $2
        AND ((d.status = 'ready' AND NULLIF(p.text_content, '') IS NOT NULL)
          OR (d.status = 'ocr-required' AND ocr.id IS NOT NULL))
    )
    SELECT p.*,
      ts_rank_cd(to_tsvector('english', p.text_content), requested_query.query) AS rank
    FROM effective_pages p
    JOIN literature_documents d ON d.id = p.document_id
    JOIN projects project
      ON project.id = $1 AND project.program_id = d.program_id
    CROSS JOIN requested_query
    WHERE (
        to_tsvector('english', p.text_content) @@ requested_query.query
        OR p.text_content ILIKE '%' || $3 || '%'
      )
    ORDER BY rank DESC, p.page_number
    LIMIT 50`,
    [projectId, documentId, normalized]
  );
  return result.rows.map((row) => {
    const snippet = contextSnippet(row.text_content, normalized);
    return {
      pageNumber: Number(row.page_number),
      printedPageLabel: row.printed_page_label,
      quote: snippet.quote,
      context: snippet.context,
      rank: Number(row.rank)
    };
  });
}

export async function searchProjectLiteraturePages(projectId, search, limit = 20) {
  const normalized = String(search || "").trim();
  if (normalized.length < 2 || normalized.length > 200) {
    throw new Error("Literature search must contain between 2 and 200 characters");
  }
  const boundedLimit = Math.min(20, Math.max(1, Number(limit) || 20));
  const result = await query(
    `WITH requested_query AS (
      SELECT websearch_to_tsquery('english', $2) AS query
    ), effective_pages AS (
      SELECT p.document_id, p.page_number, p.printed_page_label,
        COALESCE(NULLIF(p.text_content, ''), ocr.text_content, '') AS text_content
      FROM literature_pages p
      JOIN literature_documents d ON d.id = p.document_id
      LEFT JOIN active_literature_ocr_pages ocr ON ocr.document_id = p.document_id AND ocr.page_number = p.page_number
      WHERE (d.status = 'ready' AND NULLIF(p.text_content, '') IS NOT NULL)
        OR (d.status = 'ocr-required' AND ocr.id IS NOT NULL)
    )
    SELECT p.*, d.title AS document_title,
      ts_rank_cd(to_tsvector('english', p.text_content), requested_query.query) AS rank
    FROM effective_pages p
    JOIN literature_documents d ON d.id = p.document_id
    JOIN project_literature_links link ON link.project_id = $1 AND link.document_id = p.document_id
    JOIN projects project ON project.id = link.project_id AND project.program_id = d.program_id
    CROSS JOIN requested_query
    WHERE (
        to_tsvector('english', p.text_content) @@ requested_query.query
        OR p.text_content ILIKE '%' || $2 || '%'
      )
    ORDER BY rank DESC, d.title, p.page_number
    LIMIT $3`,
    [projectId, normalized, boundedLimit]
  );
  return result.rows.map((row) => {
    const snippet = contextSnippet(row.text_content, normalized);
    return {
      documentId: row.document_id,
      documentTitle: row.document_title,
      pageNumber: Number(row.page_number),
      printedPageLabel: row.printed_page_label,
      quote: snippet.quote,
      context: snippet.context,
      rank: Number(row.rank)
    };
  });
}

export async function getLiteratureSourceSpan(projectId, documentId, pageNumber) {
  const result = await query(
    `SELECT p.id, p.program_id, p.uploaded_by_project_id, p.document_id,
       p.page_number, p.printed_page_label,
       COALESCE(NULLIF(p.text_content, ''), ocr.text_content, '') AS text_content,
       CASE WHEN NULLIF(p.text_content, '') IS NOT NULL THEN p.text_items ELSE COALESCE(ocr.text_items, '[]'::jsonb) END AS text_items,
       length(COALESCE(NULLIF(p.text_content, ''), ocr.text_content, '')) AS character_count,
       d.title AS document_title, d.status AS document_status,
       CASE WHEN NULLIF(p.text_content, '') IS NOT NULL THEN 'pdfjs-text-layer' ELSE 'paddleocr-approved' END AS extraction_source,
       ocr.ocr_run_id, ocr.verification_id, ocr.source_decision_id,
       ocr.profile_hash AS ocr_profile_hash, ocr.model_digest AS ocr_model_digest,
       ocr.runtime_hash AS ocr_runtime_hash, ocr.result_hash AS ocr_result_hash
     FROM literature_pages p
     JOIN literature_documents d ON d.id = p.document_id
     JOIN project_literature_links link ON link.project_id = $1 AND link.document_id = p.document_id
     JOIN projects project ON project.id = link.project_id AND project.program_id = d.program_id
     LEFT JOIN active_literature_ocr_pages ocr ON ocr.document_id = p.document_id AND ocr.page_number = p.page_number
     WHERE p.document_id = $2 AND p.page_number = $3
       AND ((d.status = 'ready' AND NULLIF(p.text_content, '') IS NOT NULL)
         OR (d.status = 'ocr-required' AND ocr.id IS NOT NULL))`,
    [projectId, documentId, pageNumber]
  );
  if (!result.rowCount) throw new Error("Literature source span not found");
  const row = result.rows[0];
  return {
    documentId: row.document_id,
    documentTitle: row.document_title,
    pageNumber: Number(row.page_number),
    printedPageLabel: row.printed_page_label,
    textContent: row.text_content,
    textItems: row.text_items,
    characterCount: Number(row.character_count),
    extractionSource: row.extraction_source,
    ocrRunId: row.ocr_run_id || null,
    ocrVerificationId: row.verification_id || null,
    ocrDecisionId: row.source_decision_id || null,
    ocrProfileHash: row.ocr_profile_hash || null,
    ocrModelDigest: row.ocr_model_digest || null,
    ocrRuntimeHash: row.ocr_runtime_hash || null,
    ocrResultHash: row.ocr_result_hash || null
  };
}

const normalizeWhitespace = (value) => String(value || "").replace(/\s+/g, " ").trim();

export async function appendLiteratureEvidence(projectId, documentId, input) {
  const evidenceId = makeId("EVD");
  await withTransaction(async (client) => {
    const project = await lockWritableProject(client, projectId);
    const result = await client.query(
      `SELECT d.*,
         COALESCE(NULLIF(p.text_content, ''), ocr.text_content, '') AS text_content,
         CASE WHEN NULLIF(p.text_content, '') IS NOT NULL THEN p.text_items ELSE COALESCE(ocr.text_items, '[]'::jsonb) END AS text_items,
         CASE WHEN NULLIF(p.text_content, '') IS NOT NULL THEN 'pdfjs-text-layer' ELSE 'paddleocr-approved' END AS extraction_source,
         ocr.ocr_run_id, ocr.verification_id AS ocr_verification_id,
         ocr.source_decision_id AS ocr_decision_id, ocr.profile_hash AS ocr_profile_hash,
         ocr.model_digest AS ocr_model_digest, ocr.runtime_hash AS ocr_runtime_hash,
         ocr.result_hash AS ocr_result_hash
       FROM literature_documents d
       JOIN literature_pages p
         ON p.document_id = d.id
       LEFT JOIN active_literature_ocr_pages ocr
         ON ocr.document_id = p.document_id AND ocr.page_number = p.page_number
       JOIN project_literature_links link
         ON link.program_id = d.program_id
        AND link.project_id = $1
        AND link.document_id = d.id
       WHERE d.program_id = $2 AND d.id = $3 AND p.page_number = $4`,
      [projectId, project.program_id, documentId, input.pageNumber]
    );
    if (!result.rowCount) {
      const programDocument = await client.query(
        "SELECT 1 FROM literature_documents WHERE program_id = $1 AND id = $2",
        [project.program_id, documentId]
      );
      if (programDocument.rowCount) {
        throw new Error("Link this Program document to the Project before creating Evidence");
      }
      throw new Error("Literature page not found");
    }
    const source = result.rows[0];
    if (source.lifecycle_status !== "active") {
      throw new Error("Archived literature documents are read-only. Restore the document before creating Evidence.");
    }
    if (!(source.status === "ready" && source.extraction_source === "pdfjs-text-layer")
        && !(source.status === "ocr-required" && source.extraction_source === "paddleocr-approved" && source.ocr_decision_id)) throw new Error("Literature document is not ready for evidence creation");
    if (!normalizeWhitespace(source.text_content).includes(normalizeWhitespace(input.quote))) {
      throw new Error("The quoted text must come from the selected PDF page");
    }
    const locatorLabel = input.locatorLabel
      || `${source.doi ? `DOI ${source.doi} | ` : ""}PDF p.${input.pageNumber}`;
    const recordedAt = new Date();
    await client.query(
      `INSERT INTO evidence_records (
        id, project_id, cycle, type, title, summary, source_type, source_title,
        source_locator, evidence_basis, provenance, confidence, observed_at,
        recorded_at, available_to_system_at, created_by, immutable
      ) VALUES (
        $1, $2, $3, 'literature', $4, $5, 'literature', $6,
        $7, $8, $9::jsonb, $10, $11, $12, $13, 'researcher', TRUE
      )`,
      [
        evidenceId,
        projectId,
        project.cycle,
        input.title,
        input.summary,
        source.title,
        locatorLabel,
        input.evidenceBasis,
        JSON.stringify({
          programId: project.program_id,
          documentId,
          documentSha256: source.sha256,
          pageNumber: input.pageNumber,
          quote: input.quote,
          parserVersion: source.extraction_source === "paddleocr-approved" ? "paddle-ocr-document-worker-v1" : source.parser_version,
          extractionSource: source.extraction_source,
          ocrRunId: source.ocr_run_id || null,
          ocrVerificationId: source.ocr_verification_id || null,
          ocrDecisionId: source.ocr_decision_id || null,
          ocrProfileHash: source.ocr_profile_hash || null,
          ocrModelDigest: source.ocr_model_digest || null,
          ocrRuntimeHash: source.ocr_runtime_hash || null,
          ocrResultHash: source.ocr_result_hash || null
        }),
        input.confidence,
        input.observedAt,
        recordedAt,
        input.availableToSystemAt
      ]
    );
    await client.query(
      `INSERT INTO literature_evidence_spans (
        id, program_id, project_id, document_id, page_number, evidence_id, quoted_text,
        context_text, locator_label, bounding_boxes, created_by
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, 'researcher')`,
      [
        makeId("LSP"),
        project.program_id,
        projectId,
        documentId,
        input.pageNumber,
        evidenceId,
        input.quote,
        input.contextText,
        locatorLabel,
        JSON.stringify(source.extraction_source === "paddleocr-approved"
          ? (source.text_items || []).filter((item) => normalizeWhitespace(input.quote).includes(normalizeWhitespace(item.text))).map((item) => ({ text: item.text, confidence: item.confidence, boundingBox: item.boundingBox, coordinateSpace: "paddle-input-pixels", ocrRunId: source.ocr_run_id }))
          : [])
      ]
    );
    await insertAuditEvent(client, projectId, {
      id: makeId("EVT"),
      cycle: project.cycle,
      timestamp: recordedAt,
      type: "evidence-added",
      title: "Literature evidence appended",
      detail: `${input.title} was confirmed from ${source.title}, PDF page ${input.pageNumber}.`,
      entityType: "evidence",
      entityId: evidenceId,
      payload: {
        programId: project.program_id,
        documentId,
        pageNumber: input.pageNumber,
        evidenceBasis: input.evidenceBasis,
        extractionSource: source.extraction_source,
        ocrRunId: source.ocr_run_id || null,
        immutable: true
      }
    });
    await client.query("UPDATE projects SET updated_at = NOW() WHERE id = $1", [projectId]);
  });
  return evidenceId;
}

export async function literatureStoragePaths(projectId) {
  const result = await query(
    `SELECT document.storage_path
     FROM project_literature_links link
     JOIN literature_documents document ON document.id = link.document_id
     WHERE link.project_id = $1`,
    [projectId]
  );
  return result.rows.map((row) => row.storage_path);
}

export async function allLiteratureStoragePaths() {
  const result = await query(
    "SELECT storage_path FROM literature_documents ORDER BY storage_path"
  );
  return result.rows.map((row) => row.storage_path);
}

async function changeLiteratureLifecycle(projectId, documentId, nextStatus) {
  await withTransaction(async (client) => {
    const project = await lockWritableProject(client, projectId);
    const result = await client.query(
      "SELECT * FROM literature_documents WHERE program_id = $1 AND id = $2 FOR UPDATE",
      [project.program_id, documentId]
    );
    if (!result.rowCount) throw new Error("Literature document not found");
    const document = result.rows[0];
    if (document.lifecycle_status === nextStatus) {
      throw new Error(`Literature document is already ${nextStatus}`);
    }

    const archived = nextStatus === "archived";
    const timestamp = new Date();
    await client.query(
      `UPDATE literature_documents
       SET lifecycle_status = $3, archived_at = $4, archived_by = $5
       WHERE program_id = $1 AND id = $2`,
      [project.program_id, documentId, nextStatus, archived ? timestamp : null, archived ? "researcher" : null]
    );
    await insertAuditEvent(client, projectId, {
      id: makeId("EVT"),
      cycle: project.cycle,
      timestamp,
      type: archived ? "literature-archived" : "literature-restored",
      title: archived ? "Literature document archived" : "Literature document restored",
      detail: archived
        ? `${document.title} was archived without removing its source file or Evidence provenance.`
        : `${document.title} returned to the active literature library.`,
      entityType: "literature-document",
      entityId: documentId,
      payload: {
        programId: project.program_id,
        previousStatus: document.lifecycle_status,
        lifecycleStatus: nextStatus
      }
    });
    await client.query("UPDATE projects SET updated_at = NOW() WHERE id = $1", [projectId]);
  });
  return getLiteratureDocument(projectId, documentId);
}

export async function archiveLiteratureDocument(projectId, documentId) {
  return changeLiteratureLifecycle(projectId, documentId, "archived");
}

export async function restoreLiteratureDocument(projectId, documentId) {
  return changeLiteratureLifecycle(projectId, documentId, "active");
}

export async function linkLiteratureDocument(projectId, documentId) {
  await withTransaction(async (client) => {
    const project = await lockWritableProject(client, projectId);
    const documentResult = await client.query(
      "SELECT * FROM literature_documents WHERE program_id = $1 AND id = $2 FOR UPDATE",
      [project.program_id, documentId]
    );
    if (!documentResult.rowCount) throw new Error("Literature document not found");
    const document = documentResult.rows[0];
    if (document.lifecycle_status !== "active") {
      throw new Error("Restore the Program document before linking it to a Project");
    }
    const linked = await client.query(
      `INSERT INTO project_literature_links (
        program_id, project_id, document_id, linked_by, is_origin
      ) VALUES ($1, $2, $3, 'researcher', FALSE)
      ON CONFLICT (project_id, document_id) DO NOTHING
      RETURNING document_id`,
      [project.program_id, projectId, documentId]
    );
    if (!linked.rowCount) throw new Error("This Program document is already linked to the Project");
    await insertAuditEvent(client, projectId, {
      id: makeId("EVT"),
      cycle: project.cycle,
      timestamp: new Date(),
      type: "literature-linked",
      title: "Program literature linked to project",
      detail: `${document.title} can now be used to create Evidence in this Project.`,
      entityType: "literature-document",
      entityId: documentId,
      payload: { programId: project.program_id }
    });
    await client.query("UPDATE projects SET updated_at = NOW() WHERE id = $1", [projectId]);
  });
  return getLiteratureDocument(projectId, documentId);
}

export async function unlinkLiteratureDocument(projectId, documentId) {
  await withTransaction(async (client) => {
    const project = await lockWritableProject(client, projectId);
    const result = await client.query(
      `SELECT document.*,
        (SELECT COUNT(*)::integer
         FROM literature_evidence_spans span
         WHERE span.project_id = $1 AND span.document_id = document.id) AS project_evidence_reference_count
       FROM literature_documents document
       JOIN project_literature_links link
         ON link.project_id = $1 AND link.document_id = document.id
       WHERE document.program_id = $2 AND document.id = $3
       FOR UPDATE OF document`,
      [projectId, project.program_id, documentId]
    );
    if (!result.rowCount) throw new Error("This Program document is not linked to the Project");
    const document = result.rows[0];
    if (Number(document.project_evidence_reference_count) > 0) {
      throw new Error("This Project has Evidence that depends on the PDF. Keep the Project link so its source remains traceable.");
    }
    await client.query(
      "DELETE FROM project_literature_links WHERE project_id = $1 AND document_id = $2",
      [projectId, documentId]
    );
    await insertAuditEvent(client, projectId, {
      id: makeId("EVT"),
      cycle: project.cycle,
      timestamp: new Date(),
      type: "literature-unlinked",
      title: "Program literature removed from project",
      detail: `${document.title} remains in the Program library but is no longer a source for this Project.`,
      entityType: "literature-document",
      entityId: documentId,
      payload: { programId: project.program_id }
    });
    await client.query("UPDATE projects SET updated_at = NOW() WHERE id = $1", [projectId]);
  });
  return getLiteratureDocument(projectId, documentId);
}

export async function deleteLiteratureDocument(projectId, documentId, confirmationTitle) {
  return withTransaction(async (client) => {
    const project = await lockWritableProject(client, projectId);
    const result = await client.query(
      `SELECT d.*,
        (SELECT COUNT(*)::integer FROM literature_pages page
         WHERE page.document_id = d.id) AS page_count_to_delete,
        (SELECT COUNT(*)::integer FROM literature_evidence_spans span
         WHERE span.document_id = d.id) AS evidence_reference_count,
        (SELECT COUNT(*)::integer FROM project_literature_links link
         WHERE link.document_id = d.id) AS linked_project_count
       FROM literature_documents d
       WHERE d.program_id = $1 AND d.id = $2
       FOR UPDATE OF d`,
      [project.program_id, documentId]
    );
    if (!result.rowCount) throw new Error("Literature document not found");
    const document = result.rows[0];
    if (confirmationTitle !== document.title) {
      throw new Error("Literature title confirmation does not match");
    }
    if (Number(document.evidence_reference_count) > 0) {
      throw new Error("This literature document is referenced by Evidence and cannot be permanently deleted. Archive it instead.");
    }
    if (Number(document.linked_project_count) > 0) {
      throw new Error("This Program document is still linked to one or more Projects. Remove every Project link before permanently deleting it.");
    }

    await client.query("SELECT set_config('auto_r.allow_ledger_reset', 'on', TRUE)");
    await client.query(
      "DELETE FROM literature_documents WHERE program_id = $1 AND id = $2",
      [project.program_id, documentId]
    );
    const timestamp = new Date();
    await insertAuditEvent(client, projectId, {
      id: makeId("EVT"),
      cycle: project.cycle,
      timestamp,
      type: "literature-deleted",
      title: "Unreferenced literature document deleted",
      detail: `${document.title} and its extracted pages were permanently removed because no Evidence referenced the source.`,
      entityType: "literature-document",
      entityId: documentId,
      payload: {
        programId: project.program_id,
        title: document.title,
        originalFilename: document.original_filename,
        sha256: document.sha256,
        deletedPageCount: Number(document.page_count_to_delete)
      }
    });
    await client.query("UPDATE projects SET updated_at = NOW() WHERE id = $1", [projectId]);
    return {
      deleted: true,
      documentId,
      title: document.title,
      originalFilename: document.original_filename,
      storagePath: document.storage_path,
      deletedPageCount: Number(document.page_count_to_delete)
    };
  });
}
