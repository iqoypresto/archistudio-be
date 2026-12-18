/** RFC 5987 filename plus an ASCII fallback; no raw user text in HTTP headers. */
export function attachmentDisposition(name: string): string {
  const encoded = encodeURIComponent(name).replace(/['()*]/g, c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  const fallback = name.replace(/[^a-zA-Z0-9 ._-]/g, "_");
  return `attachment; filename="${fallback}"; filename*=UTF-8''${encoded}`;
}
