export function xml(value: string) {
  const clean = Array.from(value).filter(character => { const code = character.codePointAt(0)!; return (code >= 32 || [9, 10, 13].includes(code)) && code !== 65534 && code !== 65535 && !(code >= 55296 && code <= 57343); }).join("");
  return clean.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}
export function cell(ref: string, value: string | number, style = 20, formula?: string) {
  if (formula) return `<c r="${ref}" s="${style}"${typeof value === "string" ? ' t="str"' : ""}><f>${xml(formula)}</f><v>${typeof value === "string" ? xml(value) : value}</v></c>`;
  if (typeof value === "number") return `<c r="${ref}" s="${style}"><v>${value}</v></c>`;
  return `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${xml(value)}</t></is></c>`;
}
export function row(index: number, cells: string[], height = 28) { return `<row r="${index}" ht="${height}" customHeight="1">${cells.join("")}</row>`; }
export function dateSerial(iso: string) { return Math.floor((Date.parse(iso.slice(0, 10) + "T00:00:00Z") - Date.UTC(1899, 11, 30)) / 86_400_000); }
export function sheetXml(template: string, rows: string[], last: number, merges: string[], extra: string) {
  const prefix = template.slice(0, template.indexOf("<sheetData>"));
  return `${prefix.replace(/<dimension[^>]*\/>/, `<dimension ref="B2:K${last}"/>`)}<sheetData>${rows.join("")}</sheetData>` +
    (merges.length ? `<mergeCells count="${merges.length}">${merges.map(ref => `<mergeCell ref="${ref}"/>`).join("")}</mergeCells>` : "") +
    extra + `<pageMargins left="0.25" right="0.25" top="0.35" bottom="0.35" header="0.15" footer="0.15"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/>` +
    (template.match(/<drawing\b[^>]*\/>/)?.[0] ?? "") + (template.match(/<tableParts[\s\S]*?<\/tableParts>/)?.[0] ?? "") + `</worksheet>`;
}
