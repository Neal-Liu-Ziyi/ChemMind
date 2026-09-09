import crypto from "node:crypto";
import {queueDocumentStructure} from '../repositories/literature-structure-repository.mjs';
import { access, mkdir, readdir, readFile, rmdir, stat, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getDocument, version as pdfjsVersion } from "pdfjs-dist/legacy/build/pdf.mjs";
import {
  allLiteratureStoragePaths,
  appendLiteratureEvidence,
  archiveLiteratureDocument,
  completeLiteratureParsing,
  deleteLiteratureDocument,
  getLiteratureDocument,
  getLiteraturePage,
  getLiteratureSourceSpan,
  linkLiteratureDocument,
  listLiteratureDocuments,
  literatureStoragePaths,
  reserveLiteratureDocument,
  prepareLiteratureReprocessing,
  restoreLiteratureDocument,
  searchLiteraturePages,
  searchProjectLiteraturePages,
  unlinkLiteratureDocument
} from "../repositories/literature-repository.mjs";
import { loadState } from "../repositories/research-state-repository.mjs";
import { publicState } from "../../../../packages/research-core/src/research-engine.mjs";
import {
  validateLiteratureDeletionInput,
  validateLiteratureEvidenceInput,
  validateLiteratureMetadata
} from "../../../../packages/contracts/src/research-contracts.mjs";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const uploadsRoot = process.env.AUTO_R_UPLOADS_ROOT
  ? path.resolve(process.env.AUTO_R_UPLOADS_ROOT)
  : path.join(projectRoot, "runtime", "uploads");
const MAX_PDF_SIZE = 25 * 1024 * 1024;
const shardPattern = /^[a-f0-9]{2}$/;
const managedPdfPattern = /^LIT-[a-f0-9-]+\.pdf$/i;

export class LiteratureSourceMissingError extends Error {
  constructor() {
    super("The original PDF file is missing from local storage. Delete this unreferenced record and re-upload the PDF, or restore it from a backup.");
    this.name = "LiteratureSourceMissingError";
    this.code = "LITERATURE_SOURCE_MISSING";
  }
}

let latestStorageMaintenance = {
  status: "not-run",
  trigger: "startup",
  checkedAt: null,
  referencedFileCount: 0,
  missingReferencedFileCount: 0,
  orphanFileCount: 0,
  orphanBytes: 0,
  filesDeleted: 0,
  bytesReclaimed: 0,
  emptyDirectoriesRemoved: 0,
  unmanagedEntryCount: 0,
  errorMessage: ""
};

export function getLiteratureStorageRoot() {
  return path.join(uploadsRoot, "literature");
}

export function getLatestLiteratureStorageMaintenance() {
  return { ...latestStorageMaintenance };
}

function safeStoragePath(relativePath) {
  const resolved = path.resolve(uploadsRoot, relativePath);
  if (!resolved.startsWith(`${uploadsRoot}${path.sep}`)) {
    throw new Error("Literature storage path is invalid");
  }
  return resolved;
}

function safeManagedStoragePath(storagePath) {
  const normalized = path.normalize(storagePath);
  const parts = normalized.split(path.sep);
  if (
    parts.length !== 3
    || parts[0] !== "literature"
    || !shardPattern.test(parts[1])
    || !managedPdfPattern.test(parts[2])
  ) {
    throw new Error("Literature storage path does not match the managed file layout");
  }
  return safeStoragePath(normalized);
}

async function withFileAvailability(document) {
  try {
    await access(safeStoragePath(document.storagePath));
    return {
      ...document,
      fileAvailable: true,
      fileAvailabilityMessage: ""
    };
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    return {
      ...document,
      fileAvailable: false,
      fileAvailabilityMessage: "The original PDF file is missing from local storage. Search results are retained from extracted text, but opening the source and creating new Evidence are unavailable until the PDF is restored."
    };
  }
}

async function removeEmptyShardForStoragePath(storagePath) {
  const normalized = path.normalize(storagePath);
  const shard = normalized.split(path.sep)[1];
  if (!shardPattern.test(shard || "")) return 0;
  const shardPath = path.join(getLiteratureStorageRoot(), shard);
  try {
    await rmdir(shardPath);
    return 1;
  } catch (error) {
    if (error.code === "ENOENT" || error.code === "ENOTEMPTY") return 0;
    throw error;
  }
}

export async function reconcileLiteratureStorage(options = {}) {
  const trigger = options.trigger || "manual";
  const carriedCleanup = options.carriedCleanup || {};
  const deleteOrphans = options.deleteOrphans === true;
  const report = {
    status: "ok",
    trigger,
    checkedAt: new Date().toISOString(),
    referencedFileCount: 0,
    missingReferencedFileCount: 0,
    orphanFileCount: 0,
    orphanBytes: 0,
    filesDeleted: Number(carriedCleanup.filesDeleted || 0),
    bytesReclaimed: Number(carriedCleanup.bytesReclaimed || 0),
    emptyDirectoriesRemoved: Number(carriedCleanup.emptyDirectoriesRemoved || 0),
    unmanagedEntryCount: 0,
    errorMessage: ""
  };

  try {
    // The database snapshot must succeed before any filesystem deletion is allowed.
    const referencedPaths = (await allLiteratureStoragePaths()).map((item) => path.normalize(item));
    const referenced = new Set(referencedPaths);
    report.referencedFileCount = referenced.size;
    await mkdir(getLiteratureStorageRoot(), { recursive: true });

    for (const storagePath of referenced) {
      try {
        await access(safeManagedStoragePath(storagePath));
      } catch (error) {
        if (error.code === "ENOENT") report.missingReferencedFileCount += 1;
        else throw error;
      }
    }

    // A missing referenced source means the database and filesystem are already
    // inconsistent. Stop before removing any other file; a manual recovery
    // decision is safer than guessing which data is disposable.
    if (report.missingReferencedFileCount > 0) {
      report.status = "failed";
      report.errorMessage = "A database-referenced literature file is missing; no cleanup was performed.";
      latestStorageMaintenance = report;
      return getLatestLiteratureStorageMaintenance();
    }

    const rootEntries = await readdir(getLiteratureStorageRoot(), { withFileTypes: true });
    for (const rootEntry of rootEntries) {
      if (!rootEntry.isDirectory() || !shardPattern.test(rootEntry.name)) {
        report.unmanagedEntryCount += 1;
        continue;
      }
      const shardPath = path.join(getLiteratureStorageRoot(), rootEntry.name);
      const shardEntries = await readdir(shardPath, { withFileTypes: true });
      for (const shardEntry of shardEntries) {
        if (!shardEntry.isFile() || !managedPdfPattern.test(shardEntry.name)) {
          report.unmanagedEntryCount += 1;
          continue;
        }
        const storagePath = path.join("literature", rootEntry.name, shardEntry.name);
        if (referenced.has(path.normalize(storagePath))) continue;
        const absolutePath = safeManagedStoragePath(storagePath);
        const details = await stat(absolutePath);
        report.orphanFileCount += 1;
        report.orphanBytes += details.size;
        if (deleteOrphans) {
          await unlink(absolutePath);
          report.filesDeleted += 1;
          report.bytesReclaimed += details.size;
        }
      }
      report.emptyDirectoriesRemoved += await removeEmptyShardForStoragePath(
        path.join("literature", rootEntry.name, "placeholder.pdf")
      );
    }
  } catch (error) {
    report.status = "failed";
    report.errorMessage = String(error.message || error).slice(0, 500);
  }

  latestStorageMaintenance = report;
  return getLatestLiteratureStorageMaintenance();
}

function compactTextItem(item) {
  return {
    text: String(item.str || "").replaceAll("\u0000", ""),
    x: Number(item.transform?.[4] || 0),
    y: Number(item.transform?.[5] || 0),
    width: Number(item.width || 0),
    height: Number(item.height || 0)
  };
}

function pageText(items) {
  let output = "";
  for (const item of items) {
    if (!item.str) continue;
    if (output && !output.endsWith("\n") && !output.endsWith("-") && !/^\s/.test(item.str)) {
      output += " ";
    }
    output += item.str;
    if (item.hasEOL) output += "\n";
  }
  // PostgreSQL text fields cannot store U+0000. Some otherwise valid PDFs
  // expose NUL padding through PDF.js text extraction, so remove only that
  // invalid code point while preserving the source wording and whitespace.
  return output.replaceAll("\u0000", "").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

async function extractPdfPages(bytes) {
  const loadingTask = getDocument({
    data: new Uint8Array(bytes),
    useWorkerFetch: false,
    isEvalSupported: false,
    useSystemFonts: true
  });
  const pdf = await loadingTask.promise;
  try {
    const labels = await pdf.getPageLabels().catch(() => null);
    const pages = [];
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent();
      const items = content.items.filter((item) => typeof item.str === "string");
      pages.push({
        pageNumber,
        printedPageLabel: labels?.[pageNumber - 1] || "",
        textContent: pageText(items),
        textItems: items.filter((item) => item.str).map(compactTextItem)
      });
      page.cleanup();
    }
    const totalCharacters = pages.reduce((total, page) => total + page.textContent.length, 0);
    const ocrRequired = totalCharacters < Math.max(100, pdf.numPages * 20);
    return {
      pages,
      pageCount: pdf.numPages,
      status: ocrRequired ? "ocr-required" : "ready",
      parserVersion: `pdfjs-${pdfjsVersion}`,
      errorMessage: ocrRequired
        ? "The PDF contains insufficient extractable text. OCR is not implemented in Literature Ingestion V1."
        : ""
    };
  } finally {
    await loadingTask.destroy();
  }
}

export async function ingestLiteratureDocument(projectId, rawMetadata, rawBytes) {
  const metadata = validateLiteratureMetadata(rawMetadata);
  const bytes = Buffer.isBuffer(rawBytes) ? rawBytes : Buffer.from(rawBytes || []);
  if (!metadata.originalFilename.toLowerCase().endsWith(".pdf")) {
    throw new Error("Literature uploads must use a .pdf filename");
  }
  if (!bytes.length) throw new Error("The uploaded PDF is empty");
  if (bytes.length > MAX_PDF_SIZE) throw new Error("PDF uploads must be 25 MB or smaller");
  if (!bytes.subarray(0, 1024).toString("latin1").includes("%PDF-")) {
    throw new Error("The uploaded file does not have a valid PDF header");
  }

  const id = `LIT-${crypto.randomUUID()}`;
  const sha256 = crypto.createHash("sha256").update(bytes).digest("hex");
  const storagePath = path.join("literature", sha256.slice(0, 2), `${id}.pdf`);
  const absolutePath = safeStoragePath(storagePath);
  const reservation = await reserveLiteratureDocument(projectId, {
    id,
    ...metadata,
    storagePath,
    sha256,
    fileSize: bytes.length
  });
  if (reservation.reused) {
    if(process.env.AUTO_R_ENABLE_DOCUMENT_STRUCTURE==='true'&&reservation.document.status!=='processing')await queueDocumentStructure(projectId,reservation.document.id).catch(error=>console.error('Structure queue:',error.code||error.name));
    return {
      ...reservation.document,
      reusedFromProgram: true,
      newlyLinkedToProject: reservation.linked
    };
  }

  try {
    await mkdir(path.dirname(absolutePath), { recursive: true });
    await writeFile(absolutePath, bytes, { flag: "wx" });
    const parsed = await extractPdfPages(bytes);
    const document=await completeLiteratureParsing(projectId,id,parsed);
    if(process.env.AUTO_R_ENABLE_DOCUMENT_STRUCTURE==='true')await queueDocumentStructure(projectId,id).catch(error=>console.error('Structure queue:',error.code||error.name));
    return document;
  } catch (error) {
    return completeLiteratureParsing(projectId, id, {
      pages: [],
      pageCount: null,
      status: "failed",
      parserVersion: `pdfjs-${pdfjsVersion}`,
      errorMessage: String(error.message || error).slice(0, 2000)
    });
  }
}

export async function reprocessProjectLiteratureDocument(projectId, documentId) {
  const document = await prepareLiteratureReprocessing(projectId, documentId);
  let parsed;
  try {
    const bytes = await readFile(safeManagedStoragePath(document.storagePath));
    if (!bytes.subarray(0, 1024).toString("latin1").includes("%PDF-")) {
      throw new Error("The stored file does not have a valid PDF header");
    }
    parsed = await extractPdfPages(bytes);
  } catch (error) {
    parsed = {
      pages: [],
      pageCount: null,
      status: "failed",
      parserVersion: `pdfjs-${pdfjsVersion}`,
      errorMessage: String(error.message || error).slice(0, 2000)
    };
  }
  return completeLiteratureParsing(projectId, documentId, parsed);
}

export async function getProjectLiterature(projectId) {
  const documents = await listLiteratureDocuments(projectId);
  return { documents: await Promise.all(documents.map(withFileAvailability)) };
}

export async function getProjectLiteratureDocument(projectId, documentId) {
  return { document: await withFileAvailability(await getLiteratureDocument(projectId, documentId)) };
}

export async function getProjectLiteraturePage(projectId, documentId, pageNumber) {
  return { page: await getLiteraturePage(projectId, documentId, pageNumber) };
}

export async function searchProjectLiterature(projectId, documentId, search) {
  return { results: await searchLiteraturePages(projectId, documentId, search) };
}

export async function searchProgramLiterature(projectId, search, limit = 20) {
  return { results: await searchProjectLiteraturePages(projectId, search, limit) };
}

export async function readLiteratureSourceSpan(projectId, documentId, pageNumber) {
  return { sourceSpan: await getLiteratureSourceSpan(projectId, documentId, pageNumber) };
}

export async function getProjectLiteratureFile(projectId, documentId) {
  const document = await getLiteratureDocument(projectId, documentId);
  let contents;
  try {
    contents = await readFile(safeStoragePath(document.storagePath));
  } catch (error) {
    if (error.code === "ENOENT") throw new LiteratureSourceMissingError();
    throw error;
  }
  return { document, contents };
}

export async function createProjectLiteratureEvidence(projectId, documentId, payload) {
  const input = validateLiteratureEvidenceInput(payload);
  const document = await getLiteratureDocument(projectId, documentId);
  if (document.lifecycleStatus === "active") {
    const available = await withFileAvailability(document);
    if (!available.fileAvailable) throw new LiteratureSourceMissingError();
  }
  await appendLiteratureEvidence(projectId, documentId, input);
  return publicState(await loadState(projectId));
}

export async function archiveProjectLiteratureDocument(projectId, documentId) {
  return { document: await archiveLiteratureDocument(projectId, documentId) };
}

export async function restoreProjectLiteratureDocument(projectId, documentId) {
  return { document: await restoreLiteratureDocument(projectId, documentId) };
}

export async function linkProgramLiteratureToProject(projectId, documentId) {
  return { document: await linkLiteratureDocument(projectId, documentId) };
}

export async function unlinkProgramLiteratureFromProject(projectId, documentId) {
  return { document: await unlinkLiteratureDocument(projectId, documentId) };
}

export async function permanentlyDeleteProjectLiteratureDocument(projectId, documentId, payload) {
  const { confirmationTitle } = validateLiteratureDeletionInput(payload);
  const result = await deleteLiteratureDocument(projectId, documentId, confirmationTitle);
  const cleanup = await removeLiteratureFiles([result.storagePath]);
  await reconcileLiteratureStorage({ trigger: "document-deletion", carriedCleanup: cleanup });
  const { storagePath, ...response } = result;
  return response;
}

export async function getProjectLiteratureStoragePaths(projectId) {
  return literatureStoragePaths(projectId);
}

export async function removeLiteratureFiles(paths) {
  const cleanup = {
    filesDeleted: 0,
    bytesReclaimed: 0,
    emptyDirectoriesRemoved: 0
  };
  for (const storagePath of paths) {
    try {
      const absolutePath = safeManagedStoragePath(storagePath);
      const details = await stat(absolutePath);
      await unlink(absolutePath);
      cleanup.filesDeleted += 1;
      cleanup.bytesReclaimed += details.size;
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
    cleanup.emptyDirectoriesRemoved += await removeEmptyShardForStoragePath(storagePath);
  }
  return cleanup;
}

export { MAX_PDF_SIZE };
