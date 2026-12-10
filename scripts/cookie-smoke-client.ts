/** Cookie/CSRF client for explicit local smoke scripts. Never prints credentials. */
export class CookieSmokeClient {
  private cookies = new Map<string, string>();
  private csrfToken: string | undefined;
  constructor(private base = process.env.SMOKE_API_URL ?? "http://localhost:4000/api/v1",
    private origin = process.env.SMOKE_ORIGIN ?? "http://localhost:3000") {}
  async requestBytes(path: string, headers: Record<string, string> = {}) {
    const response = await fetch(`${this.base}${path}`, { headers: {
      ...headers,
      Cookie: [...this.cookies].map(([key, value]) => `${key}=${value}`).join("; "), Origin: this.origin,
    } });
    return { status: response.status, contentType: response.headers.get("content-type"), bytes: Buffer.from(await response.arrayBuffer()) };
  }
  async request(path: string, init: RequestInit = {}) {
    const method = init.method ?? "GET";
    if (!["GET", "HEAD", "OPTIONS"].includes(method) && !this.csrfToken) await this.request("/auth/csrf");
    const headers = new Headers(init.headers);
    headers.set("Cookie", [...this.cookies].map(([key, value]) => `${key}=${value}`).join("; "));
    headers.set("Origin", this.origin);
    if (this.csrfToken) headers.set("X-CSRF-Token", this.csrfToken);
    const response = await fetch(`${this.base}${path}`, { ...init, headers });
    for (const value of response.headers.getSetCookie()) {
      const pair = value.split(";")[0]!;
      const pos = pair.indexOf("=");
      this.cookies.set(pair.slice(0, pos), pair.slice(pos + 1));
    }
    const body = await response.json();
    if (typeof body.data?.csrfToken === "string") this.csrfToken = body.data.csrfToken;
    if (path === "/auth/logout") this.csrfToken = undefined;
    return { status: response.status, retryAfter: response.headers.get("retry-after"), body };
  }
}
