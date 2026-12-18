export function csv(rows: unknown[][]) {
  return rows.map((row) => row.map((value) => {
    const text = String(value ?? "");
    const safe = typeof value === "string" && /^[\t\r\n ]*[=+@\-]/.test(text) ? "'" + text : text;
    return '"' + safe.replaceAll('"', '""') + '"';
  }).join(",")).join("\r\n");
}
