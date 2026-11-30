import {open, mkdir, unlink} from 'node:fs/promises';
import path from 'node:path';
import {validateRows} from './validation.mjs';

export const MAX_INPUT_BYTES = 8_000_000;

export async function readInput(filename) {
  const handle = await open(filename, 'r');
  try {
    const stats = await handle.stat();
    if (!stats.isFile() || stats.size > MAX_INPUT_BYTES) throw new Error('Input must be a regular file of at most 8 MB.');
    // Read at most one byte beyond the limit, even if a file grows after stat.
    const bytes = Buffer.alloc(MAX_INPUT_BYTES + 1);
    let total = 0;
    while (total < bytes.length) {
      const {bytesRead} = await handle.read(bytes, total, bytes.length - total, null);
      if (!bytesRead) break;
      total += bytesRead;
    }
    if (total > MAX_INPUT_BYTES) throw new Error('Input exceeds 8 MB.');
    return new TextDecoder('utf-8', {fatal: true}).decode(bytes.subarray(0, total)).replace(/^\uFEFF/, '');
  } finally {
    await handle.close();
  }
}

// RFC 4180-style parsing: quoted commas/newlines and escaped quotes are retained.
// Malformed fields and duplicate headers fail explicitly rather than dropping data.
export function parseCsv(text) {
  const records = [];
  let row = [], cell = '', state = 'start';
  const pushCell = () => { row.push(cell); cell = ''; state = 'start'; };
  const pushRow = () => {
    pushCell();
    records.push(row);
    row = [];
    if (records.length > 20001) throw new Error('CSV exceeds 20000 data rows.');
  };
  text = text.replace(/^\uFEFF/, '');
  for (let index = 0; index < text.length; index++) {
    const character = text[index];
    if (state === 'quoted') {
      if (character === '"') {
        if (text[index + 1] === '"') { cell += '"'; index++; }
        else state = 'closed';
      } else cell += character;
    } else if (character === ',') pushCell();
    else if (character === '\n' || character === '\r') {
      pushRow();
      if (character === '\r' && text[index + 1] === '\n') index++;
    } else if (character === '"' && state === 'start') state = 'quoted';
    else if (character === '"' || state === 'closed') throw new Error(`Malformed CSV near character ${index + 1}.`);
    else { cell += character; state = 'plain'; }
  }
  if (state === 'quoted') throw new Error('CSV contains an unterminated quoted field.');
  if (state !== 'start' || row.length || cell.length) pushRow();
  if (records.length < 2) throw new Error('CSV requires a header and at least one data row.');
  const headers = records.shift().map(header => header.trim());
  if (headers.some(header => !header || header.length > 160) || headers.length > 100 || new Set(headers).size !== headers.length) throw new Error('CSV headers must be non-empty, unique and at most 160 characters (maximum 100 columns).');
  return records.map((values, index) => {
    if (values.length !== headers.length) throw new Error(`CSV data row ${index + 1} has ${values.length} fields; expected ${headers.length}.`);
    return Object.fromEntries(headers.map((header, column) => [header, values[column]]));
  });
}

export async function readRows(filename, format, language = 'en') {
  format ??= path.extname(filename).slice(1).toLowerCase();
  if (!['json', 'csv'].includes(format)) throw new Error('Specify a .json/.csv input file or --format json|csv.');
  const text = await readInput(filename);
  return validateRows(format === 'csv' ? parseCsv(text) : JSON.parse(text), language);
}

export async function writeArtifacts(directory, files) {
  await mkdir(directory, {recursive: true});
  const opened = [];
  try {
    // Reserve all names before writing; wx also rejects existing symlinks.
    for (const file of files) {
      if (path.basename(file.name) !== file.name) throw new Error('Artifact names must be basenames.');
      const filename = path.resolve(directory, file.name);
      const handle = await open(filename, 'wx', 0o600);
      opened.push({filename, handle, text: file.text});
    }
    for (const file of opened) await file.handle.writeFile(file.text, 'utf8');
    return opened.map(file => file.filename);
  } catch (error) {
    await Promise.all(opened.map(file => file.handle.close()));
    await Promise.all(opened.map(file => unlink(file.filename)));
    opened.length = 0;
    if (error.code === 'EEXIST') throw new Error('An output file already exists. Choose a new output directory; files are never overwritten.');
    throw error;
  } finally {
    await Promise.all(opened.map(file => file.handle.close()));
  }
}
