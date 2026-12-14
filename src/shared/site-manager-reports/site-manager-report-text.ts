/** New reports are scalar strings. Legacy JSON block arrays remain readable without rewriting history. */
export function siteManagerReportText(value: unknown): string {
  if (typeof value === "string") return value;
  if (!Array.isArray(value)) return "";
  return value.map((entry: unknown) => {
    if (!entry || typeof entry !== "object" || !("text" in entry) || typeof entry.text !== "string") return "";
    return "type" in entry && entry.type === "bullet" ? `- ${entry.text}` : entry.text;
  }).join("\n\n");
}

export function siteManagerReportBlocks(value: unknown): { type: "paragraph" | "bullet"; text: string }[] {
  if (typeof value === "string") return [{ type: "paragraph", text: value }];
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry: unknown) => {
    if (!entry || typeof entry !== "object" || !("text" in entry) || typeof entry.text !== "string") return [];
    return [{ type: "type" in entry && entry.type === "bullet" ? "bullet" as const : "paragraph" as const, text: entry.text }];
  });
}
