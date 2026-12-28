"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { ChevronDown, Clipboard, Download, Github, History, Trash2 } from "lucide-react";
import { checks, type HistoryRecord } from "../../lib/history";
import { historyLogin, sessionOwner } from "../../lib/account";

function download(record: HistoryRecord) {
  const anchor = document.createElement("a");
  anchor.href = URL.createObjectURL(new Blob([JSON.stringify(record, null, 2)], { type: "application/json" }));
  anchor.download = "preflight-" + record.id + ".json";
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(anchor.href), 1000);
}

export function HistoryList({ owner }: { owner: string }) {
  const session = useSession();
  const [records, setRecords] = useState<HistoryRecord[]>();
  const [error, setError] = useState("");
  const [deleting, setDeleting] = useState("");
  const [confirm, setConfirm] = useState("");
  const active = session.status === "authenticated" && sessionOwner(session.data) === owner;

  useEffect(() => {
    if (session.status === "loading") return;
    if (!active) { window.location.replace(historyLogin); return; }
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch("/api/history", { cache: "no-store", signal: controller.signal });
        if (response.status === 401) return window.location.replace(historyLogin);
        if (!response.ok) throw new Error();
        setRecords(await response.json());
      } catch {
        if (!controller.signal.aborted) setError("Unable to load history. Refresh to try again.");
      }
    }
    void load();
    return () => controller.abort();
  }, [active, session.status]);

  async function remove(id: string) {
    setDeleting(id);
    setError("");
    try {
      const response = await fetch("/api/history?id=" + encodeURIComponent(id), { method: "DELETE" });
      if (response.status === 401) return window.location.replace(historyLogin);
      if (!response.ok && response.status !== 404) throw new Error();
      setRecords(current => current?.filter(record => record.id !== id));
      setConfirm("");
    } catch {
      setError("Unable to delete this scan. Please retry.");
    } finally {
      setDeleting("");
    }
  }

  if (!active || (!records && !error)) return <p role="status" className="muted">Loading history…</p>;
  return <div className="grid gap-4">
    {error && <p role="alert" data-tone="fail">{error}</p>}
    {records?.length === 0 && <div className="card py-14 px-5 text-center">
      <History size={30} className="accent mx-auto mb-4"/>
      <h2 className="font-semibold text-xl">No saved scans yet</h2>
      <p className="muted mt-2 text-sm">Run a scan, then choose Save to History in Results View.</p>
      <a href="/dashboard" className="action mt-5">Open scanner</a>
    </div>}
    {records?.map(record => {
      const Source = record.repo ? Github : Clipboard;
      const tone = record.counts.fail ? "fail" : record.counts.warn ? "warn" : "pass";
      return <article key={record.id} className="card historyCard">
        <details>
          <summary>
            <Source className="accent" size={20}/>
            <div className="min-w-0">
              <strong className="block break-all">{record.repo || record.source}</strong>
              {record.branch && <code className="muted text-xs break-all block">{record.branch}</code>}
              <time className="text-xs muted" dateTime={record.timestamp}>{new Date(record.timestamp).toLocaleString()}</time>
            </div>
            <span className="historyScore tag" data-tone={tone}>{record.score} / 100</span>
            <div className="historyCounts">
              {(["pass", "warn", "fail"] as const).map(key =>
                <span key={key} data-tone={key}>{record.counts[key]} {key}</span>)}
            </div>
            <span className="flex items-center gap-1 text-sm">View <ChevronDown size={16} className="chevron"/></span>
          </summary>
          <ul>{record.results.map(({ id, severity }, index) =>
            <li key={index}><span className="tag capitalize" data-tone={severity}>{severity}</span>
              <span>{checks[id]}</span><code className="ml-auto muted text-xs">{id}</code>
            </li>)}</ul>
        </details>
        <div className="historyActions">
          <button className="action small" onClick={() => download(record)}><Download size={14}/>Download JSON</button>
          {confirm === record.id ? <>
            <button className="action small" disabled={!!deleting} onClick={() => setConfirm("")}>Cancel</button>
            <button className="action small" data-tone="fail" disabled={!!deleting} onClick={() => remove(record.id)}>Confirm delete</button>
          </> : <button className="action small" disabled={!!deleting} onClick={() => setConfirm(record.id)}><Trash2 size={14}/>Delete</button>}
        </div>
      </article>;
    })}
  </div>;
}
