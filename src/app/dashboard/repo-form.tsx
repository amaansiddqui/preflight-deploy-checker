"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { GitBranch, Github, LoaderCircle, ScanLine, TriangleAlert } from "lucide-react";
import { isRepoReport, parseScanRequest, type RepoReport } from "../../core/githubScan";

interface Props {
  report: RepoReport | null;
  onReport: (value: RepoReport | null) => void;
}

export function RepoForm({ report, onReport }: Props) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading) return;
    const fields = new FormData(event.currentTarget);
    const body = {
      repoUrl: String(fields.get("repoUrl")).trim(),
      branch: String(fields.get("branch")).trim() || undefined,
      port: Number(fields.get("port"))
    };
    onReport(null);
    const request = parseScanRequest(body);
    if (!request) {
      setError("Enter a public https://github.com/owner/repo URL, a valid branch and a port from 1 to 65535.");
      return;
    }
    const controller = new AbortController();
    active.current = controller;
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/scan-repo", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body), signal: controller.signal, credentials: "omit", redirect: "error"
      });
      const data = await response.json().catch(() => null);
      if (controller.signal.aborted) return;
      if (!response.ok) setError(typeof data?.error === "string" && data.error.trim()
        ? data.error : "GitHub scan failed (HTTP " + response.status + "). Please retry.");
      else if (isRepoReport(data, request)) onReport(data);
      else setError("The scan returned an incomplete report. Please retry.");
    } catch {
      if (!controller.signal.aborted) setError("Could not reach the scanner. Check your connection and retry.");
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }

  return <section aria-label="GitHub repository scan" className="card repoPanel mb-6">
    <form onSubmit={submit} autoComplete="off" aria-busy={loading} noValidate onChange={() => {
      setError("");
      if (report) onReport(null);
    }}>
      <fieldset disabled={loading} className="repoFields">
        <label><span><Github size={15}/>GitHub Repo URL</span>
          <input name="repoUrl" type="url" required placeholder="https://github.com/owner/repo" spellCheck={false} maxLength={180}/>
        </label>
        <label><span><GitBranch size={15}/>Branch <small>Optional</small></span>
          <input name="branch" placeholder="Default branch" spellCheck={false} maxLength={255}/>
        </label>
        <label><span>Expected Port</span>
          <input name="port" type="number" defaultValue="3000" min="1" max="65535" required/>
        </label>
        <button type="submit" className="action primary">
          {loading ? <><LoaderCircle className="animate-spin" size={17}/>Scanning…</> : <><ScanLine size={17}/>Scan Repo</>}
        </button>
      </fieldset>
    </form>
    <p className="muted mt-4 text-xs">Public repositories only. The server reads up to 40 files from GitHub, including up to 15 source files. Pasted inputs stay in your browser.</p>
    {error && <div role="alert" className="repoError" data-tone="fail"><TriangleAlert size={17}/>{error}</div>}
    {report && <div className="repoBadge" role="status">
      <span><Github size={15}/>{report.repo}</span><span><GitBranch size={15}/>{report.branch}</span>
      <span>{report.filesScanned} files inspected</span>
      {report.skippedFiles > 0 && <span data-tone="warn">Partial scan · {report.skippedFiles} eligible files skipped</span>}
    </div>}
  </section>;
}
