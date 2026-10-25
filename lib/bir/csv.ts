/**
 * CSV primitives shared by every BIR file that leaves the building.
 *
 * One implementation on purpose: the Sales Book in the yearly archive and the
 * Sales Book in the quarterly report are the same document to an examiner, and
 * two escapers would eventually disagree about a comma in a customer name.
 */

/**
 * Quote a cell when it contains a delimiter, a quote or a newline; double any
 * embedded quotes (RFC 4180). Everything else is written as-is.
 */
export function csvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function csvRow(cells: unknown[]): string {
  return cells.map(csvCell).join(",");
}

/**
 * Join header + rows into a CSV document. CRLF line endings: Excel on Windows
 * treats a bare LF inside a quoted field as a line break in some locales, and
 * BIR staff open these in Excel.
 */
export function toCsv(header: string[], rows: unknown[][]): string {
  return [csvRow(header), ...rows.map(csvRow)].join("\r\n") + "\r\n";
}
