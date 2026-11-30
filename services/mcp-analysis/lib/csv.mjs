// Numeric results must remain numeric when read back by spreadsheets or scripts.
// Only text cells need formula-prefix protection; preserve blank/null cells.
export function csvCell(value) {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error('Cannot export a non-finite numeric CSV cell.');
    return String(value);
  }
  const text = String(value ?? '');
  const safe = /^[\s\u0000-\u001f]*[=+@\-]/u.test(text) ? "'" + text : text;
  return `"${safe.replaceAll('"', '""')}"`;
}
