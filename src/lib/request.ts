// Require JSON and reject browser mutations originating outside this site.
export async function readJson(request: Request, limit: number) {
  const origin = request.headers.get("origin");
  if ((origin && new URL(origin).host !== (request.headers.get("host") ?? new URL(request.url).host)) ||
      !/^application\/json(?:;|$)/i.test(request.headers.get("content-type") ?? "")) return null;
  const reader = request.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder();
  let text = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    limit -= value.byteLength;
    if (limit < 0) { await reader.cancel(); return null; }
    text += decoder.decode(value, { stream: true });
  }
  const body = JSON.parse(text + decoder.decode());
  return body && typeof body === "object" && !Array.isArray(body) ? body : null;
}
