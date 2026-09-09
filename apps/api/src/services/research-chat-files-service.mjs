import crypto from "node:crypto";
import {importMatchingAcquisition} from './literature-acquisition-service.mjs';
import path from "node:path";
import { mkdir, readFile, writeFile, realpath } from "node:fs/promises";
import sharp from "sharp";
import { scanForSensitiveData } from "@auto-r/agent";
import {
  assertChatProject,
  getChatFile,
  insertChatFile,
} from "../repositories/research-chat-repository.mjs";
import {
  getLiteratureStorageRoot,
  getProjectLiteratureFile,
  ingestLiteratureDocument,
} from "./literature-service.mjs";

const root = () => path.join(path.dirname(getLiteratureStorageRoot()), "chat");
export const CHAT_FILE_MAX_BYTES = 25 * 1024 * 1024;

export async function validateChatFile(filename, mediaType, bytes) {
  if (!bytes.length || bytes.length > CHAT_FILE_MAX_BYTES)
    throw new Error("Files must be between 1 byte and 25 MB");
  const ext = path.extname(filename).toLowerCase();
  if (
    ext === ".pdf" &&
    mediaType === "application/pdf" &&
    bytes.subarray(0, 1024).includes(Buffer.from("%PDF-"))
  ) {
    return { kind: "literature", mediaType: "application/pdf" };
  }
  if (
    [".png", ".jpg", ".jpeg", ".webp"].includes(ext) &&
    ["image/png", "image/jpeg", "image/webp"].includes(mediaType)
  ) {
    const parsed = sharp(bytes, {
      limitInputPixels: 40_000_000,
      failOn: "warning",
    });
    const metadata = await parsed.metadata();
    if (
      !["png", "jpeg", "webp"].includes(metadata.format) ||
      metadata.pages > 1
    )
      throw new Error("Upload a single PNG, JPEG or WebP image");
    const preview = await parsed
      .rotate()
      .resize({
        width: 2048,
        height: 2048,
        fit: "inside",
        withoutEnlargement: true,
      })
      .png()
      .toBuffer();
    return { kind: "image", mediaType: `image/${metadata.format}`, preview };
  }
  if (
    [".txt", ".md", ".csv", ".tsv"].includes(ext) &&
    bytes.length <= 1024 * 1024
  ) {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    if (text.includes("\0") || !scanForSensitiveData({ text }).safe)
      throw new Error("Upload a UTF-8 document without credentials");
    return {
      kind: "data",
      mediaType: ext === ".csv" ? "text/csv" : "text/plain",
    };
  }
  throw new Error(
    "Supported files: PDF, PNG, JPEG, WebP, TXT, Markdown, CSV and TSV",
  );
}

export async function uploadChatFile(projectId, filename, mediaType, bytes) {
  await assertChatProject(projectId, undefined, true);
  const safeName = path
    .basename(String(filename || "").replaceAll("\\", "/"))
    .replace(/[\u0000-\u001f]/g, "")
    .slice(0, 240);
  if (!safeName) throw new Error("A filename is required");
  const validated = await validateChatFile(safeName, mediaType, bytes);
  const input = {
    id: `FILE-${crypto.randomUUID()}`,
    projectId,
    filename: safeName,
    mediaType: validated.mediaType,
    kind: validated.kind,
    bytes: bytes.length,
    hash: crypto.createHash("sha256").update(bytes).digest("hex"),
    searchText: validated.kind==='data'?bytes.toString('utf8').slice(0,24000):'',
  };
  if (validated.kind === "literature") {
    const document = await importMatchingAcquisition(projectId,safeName,bytes) || await ingestLiteratureDocument(
      projectId,
      {
        originalFilename: safeName,
        title: safeName.replace(/\.pdf$/i, ""),
        doi: "",
      },
      bytes,
    );
    return insertChatFile({
      ...input,
      documentId: document.id,
      status: document.status,
    });
  }
  const directory = crypto
    .createHash("sha256")
    .update(projectId)
    .digest("hex")
    .slice(0, 24);
  await mkdir(path.join(root(), directory), { recursive: true, mode: 0o700 });
  input.storagePath = `${directory}/${input.hash}.original`;
  await writeFile(path.join(root(), input.storagePath), bytes, { mode: 0o600 });
  if (validated.preview) {
    input.previewPath = `${directory}/${input.hash}.png`;
    await writeFile(path.join(root(), input.previewPath), validated.preview, {
      mode: 0o600,
    });
  }
  return insertChatFile(input);
}

async function readManagedFile(relative) {
  if (!/^[a-f0-9]{24}\/[a-f0-9]{64}\.(original|png)$/.test(relative || ""))
    throw new Error("Invalid stored attachment path");
  const base = await realpath(root());
  const resolved = await realpath(path.join(base, relative));
  if (!resolved.startsWith(`${base}${path.sep}`))
    throw new Error("Attachment path is outside project storage");
  return readFile(resolved);
}

export async function readChatFile(projectId, id, preview = false) {
  const file = await getChatFile(projectId, id);
  if (file.kind === "literature") {
    if (!file.document_id)
      throw new Error("The original document is no longer available");
    const result = await getProjectLiteratureFile(projectId, file.document_id);
    return {
      contents: result.contents,
      mediaType: "application/pdf",
      filename: file.filename,
    };
  }
  return {
    contents: await readManagedFile(
      preview && file.preview_path ? file.preview_path : file.storage_path,
    ),
    mediaType: preview && file.preview_path ? "image/png" : file.media_type,
    filename: file.filename,
  };
}

export async function chatFileModelInputs(projectId, files) {
  const images = [];
  const documents = [];
  for (const file of files) {
    if (file.kind === "image" && images.length < 4) {
      const { contents } = await readChatFile(projectId, file.id, true);
      images.push({
        id: file.id,
        mediaType: "image/png",
        data: contents.toString("base64"),
      });
    } else if (file.kind === "data") {
      const { contents } = await readChatFile(projectId, file.id);
      documents.push({
        id: file.id,
        filename: file.filename,
        text: contents.toString("utf8").slice(0, 24000),
        truncated: contents.length > 24000,
      });
    }
  }
  return { images, documents };
}
