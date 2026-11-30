/**
 * Minimal RFC 4180 CSV reader: quoted fields, escaped quotes (""), embedded
 * newlines, CRLF/LF, UTF-8 BOM. Detects `,` / `;` / tab from the header line
 * (Excel in PL/DE locales exports with `;`). No dependencies.
 */
export type CsvDelimiter = "," | ";" | "\t";

export function detectDelimiter(text: string): CsvDelimiter {
  const header = stripBom(text).split(/\r?\n/, 1)[0] ?? "";
  const counts: Record<CsvDelimiter, number> = { ",": 0, ";": 0, "\t": 0 };
  let quoted = false;
  for (const ch of header) {
    if (ch === '"') quoted = !quoted;
    else if (!quoted && ch in counts) counts[ch as CsvDelimiter]++;
  }
  return (Object.keys(counts) as CsvDelimiter[]).reduce((best, d) =>
    counts[d] > counts[best] ? d : best,
  );
}

export function parseCsv(text: string, delimiter = detectDelimiter(text)): string[][] {
  const src = stripBom(text);
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;

  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          quoted = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"' && field === "") {
      quoted = true;
    } else if (ch === delimiter) {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  // Drop fully empty lines (trailing newline, blank rows from Excel)
  return rows.filter((r) => r.some((f) => f.trim() !== ""));
}

function stripBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}
