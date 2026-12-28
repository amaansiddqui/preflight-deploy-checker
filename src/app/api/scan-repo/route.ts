import { blankExample } from "../../../core/envGuard";
import { maxBytes, parseScanRequest, selectFiles, validBranch, type RepoReport } from "../../../core/githubScan";
import { preflight, type ScanInput } from "../../../core/preflight";

class ScanError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

function json(body: RepoReport | { error: string }, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

// Enforce limits even when the server omits Content-Length or the branch changes.
async function boundedText(message: Request | Response, limit: number) {
  const reader = message.body?.getReader();
  if (!reader) return "";
  const decoder = new TextDecoder();
  let bytes = 0, text = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    bytes += value.byteLength;
    if (bytes > limit) {
      await reader.cancel();
      return null;
    }
    text += decoder.decode(value, { stream: true });
  }
}

async function github(url: string, signal: AbortSignal, raw = false) {
  const response = await fetch(url, {
    cache: "no-store", credentials: "omit", redirect: "error", signal,
    headers: { "User-Agent": "preflight-deploy-checker", Accept: raw ? "text/plain" : "application/vnd.github+json" }
  });
  if (response.ok) return response;
  await response.body?.cancel();
  if (response.status === 403 || response.status === 429)
    throw new ScanError(response.status, "GitHub rate limit reached or access denied. Try again later.");
  if (response.status === 404)
    throw new ScanError(404, raw ? "A selected file is no longer available. Retry the scan."
      : "Repository or branch not found. Check the URL and branch, and make sure the repository is public.");
  throw new ScanError(502, "GitHub could not complete the request. Try again later.");
}

async function githubJson(url: string, signal: AbortSignal) {
  const text = await boundedText(await github(url, signal), 12 * 1024 * 1024);
  if (text === null) throw new ScanError(422, "This repository tree is too large. Scan a local checkout with the CLI.");
  return JSON.parse(text);
}

const encodePath = (path: string) => path.split("/").map(encodeURIComponent).join("/");

async function scan({ repo, branch, port }: NonNullable<ReturnType<typeof parseScanRequest>>, signal: AbortSignal): Promise<RepoReport> {
  const base = "https://api.github.com/repos/" + repo;
  if (branch === undefined) {
    const metadata = await githubJson(base, signal);
    if (metadata.private || (metadata.visibility && metadata.visibility !== "public"))
      throw new ScanError(400, "Only public GitHub repositories are supported.");
    branch = metadata.default_branch;
  }
  if (!validBranch(branch)) throw new ScanError(400, "Provide a valid GitHub branch name.");
  const tree = await githubJson(base + "/git/trees/" + encodeURIComponent(branch) + "?recursive=1", signal);
  if (tree.truncated) throw new ScanError(422, "GitHub returned an incomplete tree. Scan a local checkout with the CLI.");
  if (!Array.isArray(tree.tree)) throw new ScanError(502, "GitHub returned an invalid repository tree.");

  const selection = selectFiles(tree.tree);
  const input: ScanInput = {
    port, hasLockfile: selection.hasLockfile, code: [], migrations: [], configs: [], manifest: "", example: ""
  };
  const templates: { file: string; lines: number }[] = [];
  let filesScanned = 0;
  const raw = "https://raw.githubusercontent.com/" + repo + "/refs/heads/" + encodePath(branch) + "/";
  // Limit fan-out and keep scan order stable regardless of network timing.
  for (let i = 0; i < selection.files.length; i += 4) {
    const batch = await Promise.all(selection.files.slice(i, i + 4).map(async ({ path, kind }) => {
      const response = await github(raw + encodePath(path), signal, true);
      const content = await boundedText(response, maxBytes);
      if (content === null || content.includes("\0")) return null;
      return { file: path, kind, text: kind === "example" ? blankExample(content) : content };
    }));
    for (const item of batch) {
      if (!item) continue;
      const { file, kind, text } = item;
      filesScanned++;
      if (kind === "manifest") input.manifest = text;
      else if (kind === "example") {
        if (templates.length) input.example += "\n";
        input.example += text;
        templates.push({ file, lines: text.split("\n").length });
      } else input[kind].push({ file, text });
    }
  }

  if (!filesScanned) {
    throw new ScanError(422, "No supported text files could be scanned on this branch. Check the branch or scan a local checkout with the CLI.");
  }
  const report = preflight(input);
  // Translate combined template offsets back to the original paths and lines.
  for (const result of report.results) {
    if (result.category !== "env" || result.file !== ".env.example") continue;
    let line = result.line ?? 1;
    for (const template of templates) {
      if (line <= template.lines) {
        result.file = template.file;
        if (result.line) result.line = line;
        break;
      }
      line -= template.lines;
    }
  }
  const skippedFiles = selection.skippedFiles + selection.files.length - filesScanned;
  return { ...report, repo, branch, filesScanned, skippedFiles };
}

export async function POST(request: Request) {
  let input;
  try {
    const body = await boundedText(request, 4096);
    input = body && parseScanRequest(JSON.parse(body));
  } catch {
    return json({ error: "Expected a JSON request body." }, 400);
  }
  if (!input) return json({ error: "Use https://github.com/owner/repo, an optional branch and a port from 1 to 65535." }, 400);
  const controller = new AbortController();
  const signal = AbortSignal.any([controller.signal, request.signal, AbortSignal.timeout(20_000)]);
  try {
    return json(await scan(input, signal));
  } catch (error) {
    if (error instanceof ScanError) return json({ error: error.message }, error.status);
    if (signal.aborted) return json({ error: "Repository scan timed out. Try again or use the CLI." }, 504);
    return json({ error: "Could not read this repository from GitHub. Try again later." }, 502);
  } finally {
    controller.abort();
  }
}
