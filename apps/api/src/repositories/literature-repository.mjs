import crypto from "node:crypto";
import { query, withTransaction } from "./database.mjs";

const PUBLIC_PROJECT_ID = "PRJ-PUBLIC-001";
const makeId = (prefix) => `${prefix}-${crypto.randomUUID()}`;
const iso = (value) => value ? new Date(value).toISOString() : null;

function mapDocument(row) {
  return {
    id: row.id,
    projectId: row.project_id,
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
    lifecycleStatus: row.lifecycle_status,
    archivedAt: iso(row.archived_at),
    archivedBy: row.archived_by,
    evidenceReferenceCount: Number(row.evidence_reference_count || 0),
    uploadedAt: iso(row.uploaded_at),
    parsedAt: iso(row.parsed_at),
    createdBy: row.created_by
  };
}

function mapPage(row) {
  return {
    id: row.id,
    projectId: row.project_id,
    documentId: row.document_id,
    pageNumber: Number(row.page_number),
    printedPageLabel: row.printed_page_label,
    textContent: row.text_content,
    textItems: row.text_items,
    characterCount: Number(row.character_count),
    createdAt: iso(row.created_at)
  };
}

async function lockWritableProject(client, projectId) {
  const result = await client.query("SELECT * FROM projects WHERE id = $1 FOR UPDATE", [projectId]);
  if (!result.rowCount) throw new Error("Research project not found");
  const project = result.rows[0];
  if (project.id === PUBLIC_PROJECT_ID) {
    throw new Error("The public simulation sandbox is read-only. Create a private project to upload literature.");
  }
  if (project.status !== "active") {
    throw new Error("Archived projects are read-only. Restore the project before uploading literature.");
  }
  return project;
}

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
    `SELECT d.*,
       (SELECT COUNT(*)::integer
        FROM literature_evidence_spans span
        WHERE span.project_id = d.project_id AND span.document_id = d.id) AS evidence_reference_count
     FROM literature_documents d
     WHERE d.project_id = $1
     ORDER BY d.uploaded_at DESC, d.id DESC`,
    [projectId]
  );
  return result.rows.map(mapDocument);
}

export async function getLiteratureDocument(projectId, documentId) {
  const result = await query(
    `SELECT d.*,
       (SELECT COUNT(*)::integer
        FROM literature_evidence_spans span
        WHERE span.project_id = d.project_id AND span.document_id = d.id) AS evidence_reference_count
     FROM literature_documents d
     WHERE d.project_id = $1 AND d.id = $2`,
    [projectId, documentId]
  );
  if (!result.rowCount) throw new Error("Literature document not found");
  return mapDocument(result.rows[0]);
}

export async function getLiteraturePage(projectId, documentId, pageNumber) {
  const result = await query(
    `SELECT * FROM literature_pages
     WHERE project_id = $1 AND document_id = $2 AND page_number = $3`,
    [projectId, documentId, pageNumber]
  );
  if (!result.rowCount) throw new Error("Literature page not found");
  return mapPage(result.rows[0]);
}

export async function reserveLiteratureDocument(projectId, input) {
  await withTransaction(async (client) => {
    const project = await lockWritableProject(client, projectId);
    const duplicate = await client.query(
      "SELECT id FROM literature_documents WHERE project_id = $1 AND sha256 = $2",
      [projectId, input.sha256]
    );
    if (duplicate.rowCount) {
      throw new Error(`This PDF is already in the project as ${duplicate.rows[0].id}`);
    }
    await client.query(
      `INSERT INTO literature_documents (
        id, project_id, title, doi, original_filename, storage_path,
        sha256, file_size, mime_type, status, created_by
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'application/pdf', 'processing', 'researcher')`,
      [
        input.id,
        projectId,
        input.title,
        input.doi,
        input.originalFilename,
        input.storagePath,
        input.sha256,
        input.fileSize
      ]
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
        originalFilename: input.originalFilename,
        sha256: input.sha256,
        fileSize: input.fileSize
      }
    });
    await client.query("UPDATE projects SET updated_at = NOW() WHERE id = $1", [projectId]);
  });
  return getLiteratureDocument(projectId, input.id);
}

export async function completeLiteratureParsing(projectId, documentId, input) {
  await withTransaction(async (client) => {
    const documentResult = await client.query(
      `SELECT d.*, project.cycle
       FROM literature_documents d
       JOIN projects project ON project.id = d.project_id
       WHERE d.project_id = $1 AND d.id = $2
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
          id, project_id, document_id, page_number, printed_page_label,
          text_content, text_items, character_count
        ) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8)`,
        [
          makeId("LPG"),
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
       WHERE project_id = $1 AND id = $2`,
      [
        projectId,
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
    )
    SELECT p.*,
      ts_rank_cd(p.search_vector, requested_query.query) AS rank
    FROM literature_pages p
    JOIN literature_documents d
      ON d.project_id = p.project_id AND d.id = p.document_id
    CROSS JOIN requested_query
    WHERE p.project_id = $1
      AND p.document_id = $2
      AND d.status = 'ready'
      AND (
        p.search_vector @@ requested_query.query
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

const normalizeWhitespace = (value) => String(value || "").replace(/\s+/g, " ").trim();

export async function appendLiteratureEvidence(projectId, documentId, input) {
  const evidenceId = makeId("EVD");
  await withTransaction(async (client) => {
    const project = await lockWritableProject(client, projectId);
    const result = await client.query(
      `SELECT d.*, p.text_content, p.text_items
       FROM literature_documents d
       JOIN literature_pages p
         ON p.project_id = d.project_id AND p.document_id = d.id
       WHERE d.project_id = $1 AND d.id = $2 AND p.page_number = $3`,
      [projectId, documentId, input.pageNumber]
    );
    if (!result.rowCount) throw new Error("Literature page not found");
    const source = result.rows[0];
    if (source.lifecycle_status !== "active") {
      throw new Error("Archived literature documents are read-only. Restore the document before creating Evidence.");
    }
    if (source.status !== "ready") throw new Error("Literature document is not ready for evidence creation");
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
          documentId,
          documentSha256: source.sha256,
          pageNumber: input.pageNumber,
          quote: input.quote,
          parserVersion: source.parser_version
        }),
        input.confidence,
        input.observedAt,
        recordedAt,
        input.availableToSystemAt
      ]
    );
    await client.query(
      `INSERT INTO literature_evidence_spans (
        id, project_id, document_id, page_number, evidence_id, quoted_text,
        context_text, locator_label, bounding_boxes, created_by
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, '[]'::jsonb, 'researcher')`,
      [
        makeId("LSP"),
        projectId,
        documentId,
        input.pageNumber,
        evidenceId,
        input.quote,
        input.contextText,
        locatorLabel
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
        documentId,
        pageNumber: input.pageNumber,
        evidenceBasis: input.evidenceBasis,
        immutable: true
      }
    });
    await client.query("UPDATE projects SET updated_at = NOW() WHERE id = $1", [projectId]);
  });
  return evidenceId;
}

export async function literatureStoragePaths(projectId) {
  const result = await query(
    "SELECT storage_path FROM literature_documents WHERE project_id = $1",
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
      "SELECT * FROM literature_documents WHERE project_id = $1 AND id = $2 FOR UPDATE",
      [projectId, documentId]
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
       WHERE project_id = $1 AND id = $2`,
      [projectId, documentId, nextStatus, archived ? timestamp : null, archived ? "researcher" : null]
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
      payload: { previousStatus: document.lifecycle_status, lifecycleStatus: nextStatus }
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

export async function deleteLiteratureDocument(projectId, documentId, confirmationTitle) {
  return withTransaction(async (client) => {
    const project = await lockWritableProject(client, projectId);
    const result = await client.query(
      `SELECT d.*,
        (SELECT COUNT(*)::integer FROM literature_pages page
         WHERE page.project_id = d.project_id AND page.document_id = d.id) AS page_count_to_delete,
        (SELECT COUNT(*)::integer FROM literature_evidence_spans span
         WHERE span.project_id = d.project_id AND span.document_id = d.id) AS evidence_reference_count
       FROM literature_documents d
       WHERE d.project_id = $1 AND d.id = $2
       FOR UPDATE OF d`,
      [projectId, documentId]
    );
    if (!result.rowCount) throw new Error("Literature document not found");
    const document = result.rows[0];
    if (confirmationTitle !== document.title) {
      throw new Error("Literature title confirmation does not match");
    }
    if (Number(document.evidence_reference_count) > 0) {
      throw new Error("This literature document is referenced by Evidence and cannot be permanently deleted. Archive it instead.");
    }

    await client.query("SELECT set_config('auto_r.allow_ledger_reset', 'on', TRUE)");
    await client.query(
      "DELETE FROM literature_documents WHERE project_id = $1 AND id = $2",
      [projectId, documentId]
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
