"use client";

import { useMemo, useRef, useState } from "react";
import {
  Check, ChevronDown, CircleCheck, CircleX, Clipboard,
  CodeXml, Download, Eraser, FileCode2, FileJson, FlaskConical, LockKeyhole,
  ArrowLeft, Upload, TriangleAlert, Gauge, ListChecks, Github, History
} from "lucide-react";
import { jsonReport, locationOf, markdownReport, type CheckResult, type Severity } from "../../core/types";
import { dashboardReport, sample, sanitizeExample, tabs, type Filter, type Tab } from "../dashboard";
import { readiness } from "../score";
import { accept, readLocal } from "./files";
import { RepoForm } from "./repo-form";
import { SaveHistory } from "./save-history";
import { AiAssistant } from "./ai-assistant";
import { Navbar } from "../navbar";
import type { RepoReport } from "../../core/githubScan";
import TiltCard from "../../components/TiltCard";

const states = {
  pass: { name: "Pass", label: "Ready", icon: CircleCheck },
  warn: { name: "Warn", label: "Needs review", icon: TriangleAlert },
  fail: { name: "Fail", label: "Blocked", icon: CircleX }
};
const order: Severity[] = ["fail", "warn", "pass"];
const keys = Object.keys(tabs) as Tab[];
const hints = {
  example: "Key names only. Values are stripped automatically.",
  code: "Paste a JavaScript or TypeScript snippet without secrets.",
  proxy: "Paste nginx.conf or Apache ProxyPass directives.",
  sql: "Paste SQL statements separated by semicolons.",
  manifest: "Paste a sanitized package.json object."
};

function Finding({ item }: { item: CheckResult }) {
  const Icon = states[item.severity].icon;
  return <details className="finding">
    <summary className="flex cursor-pointer items-center gap-3 py-4">
      <Icon size={19} data-tone={item.severity} className="shrink-0" />
      <span className="min-w-0 grow">
        <span className="block text-sm font-semibold [overflow-wrap:anywhere]">{item.message}</span>
        <span className="muted mt-1 block font-mono text-xs [overflow-wrap:anywhere]">{locationOf(item)}</span>
      </span>
      <span data-tone={item.severity} className="tag">{states[item.severity].name}</span>
      <ChevronDown className="chevron muted shrink-0" size={16}/>
    </summary>
    <div className="muted pb-4 pl-8 text-sm"><strong>{item.severity === "pass" ? "Tip" : "Suggested fix"}</strong>
      <p className="my-1 [overflow-wrap:anywhere]">{item.suggestion}</p>
      <code className="text-xs">{item.id}</code>
    </div>
  </details>;
}

export default function Dashboard() {
  const [input, setInput] = useState(() => sample("clear"));
  const [tab, setTab] = useState<Tab>("example");
  const [filter, setFilter] = useState<Filter>("all");
  const [notice, setNotice] = useState("");
  const [view, setView] = useState<"input" | "results">("input");
  const [error, setError] = useState("");
  const upload = useRef<HTMLInputElement>(null);
  const revision = useRef(0);
  const gutter = useRef<HTMLDivElement>(null);
  const [github, setGithub] = useState(false);
  const [remote, setRemote] = useState<RepoReport | null>(null);
  const manual = useMemo(() => dashboardReport(input), [input]);
  const report = github ? remote : manual;
  const empty = !report?.results.length;
  const coverage = new Set(report?.results.map(item => item.category)).size;
  const showEditor = !github && view === "input";
  const visible = report ? order.flatMap(s => report.results.filter(r => r.severity === s && (filter === "all" || s === filter))) : [];
  const lines = input[tab].split("\n").length;

  function switchMode(next: boolean) {
    if (next === github) return;
    revision.current++;
    setGithub(next);
    setRemote(null);
    setFilter("all");
    setNotice("");
  }

  function load(mode: Parameters<typeof sample>[0]) {
    revision.current++;
    setError("");
    setInput(sample(mode));
    setTab("example");
    setFilter("all");
    setNotice("");
    if (gutter.current) gutter.current.scrollTop = 0;
  }

  function download() {
    if (!report || empty) return;
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([jsonReport(report)], { type: "application/json" }));
    link.download = "preflight-report.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  async function copy() {
    if (!report || empty) return;
    try {
      const source = remote ? `\n\nRepo \`${remote.repo}\` · branch \`${remote.branch}\` · ${remote.filesScanned} files inspected · ${remote.skippedFiles} skipped` : "";
      await navigator.clipboard.writeText(markdownReport(report) + source);
      setNotice("Markdown copied");
    } catch {
      setNotice("Clipboard unavailable. Check browser permissions.");
    }
    setTimeout(() => setNotice(""), 3000);
  }

  function selectTab(next: Tab) {
    revision.current++;
    setError("");
    setTab(next);
  }

  function edit(text: string) {
    revision.current++;
    setError("");
    setInput(current => ({ ...current, [tab]: text }));
  }

  async function importFile(file: File) {
    const request = ++revision.current;
    setError("");
    try {
      const text = await readLocal(tab, file);
      if (request === revision.current) edit(text);
    } catch {
      if (request === revision.current) setError("Choose a sanitized " + tabs[tab] + " file up to 1 MiB. Live .env files are blocked.");
    }
  }

  return <><Navbar/>
    <main className="workspace frame py-7 md:py-10">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Dashboard navigation" className="flex items-center gap-5">
          <a href="/" className="back"><ArrowLeft size={16}/>Back to Home</a>
          <a href="/history" className="back"><History size={16}/>History</a>
        </nav>
        {github ? <span className="privacy"><Github size={15}/>Public GitHub · Server scan</span> :
          <details className="text-right">
            <summary className="privacy ml-auto size-8 cursor-pointer justify-center rounded-md hover:bg-violet-500/10"
              aria-label="Scan privacy" title="Scan privacy"><LockKeyhole size={15}/></summary>
            <p className="muted text-xs">Scans run locally · Optional AI requests use OpenRouter</p>
          </details>}
      </div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-bold tracking-tight">Deployment readiness</h1>
        <div className="flex flex-wrap gap-2">
          <button disabled={empty} className="action" onClick={copy}><Clipboard size={16}/>Copy Markdown Summary</button>
          <button disabled={empty} className="action primary" onClick={download}><Download size={16}/>Export JSON Report</button>
        </div>
      </div>
      <div className="modes sources mb-5" role="group" aria-label="Scan source">
        <button aria-pressed={!github} onClick={() => switchMode(false)}><Clipboard size={16}/>Paste Configs</button>
        <button aria-pressed={github} onClick={() => switchMode(true)}><Github size={16}/>Scan GitHub Repo</button>
      </div>
      {github && <RepoForm report={remote} onReport={value => {
        setRemote(value);
        setFilter("all");
      }}/>}
      {report && <>
      <div className="metrics mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:gap-5" aria-live="polite">
        <TiltCard className="card metric" maxTilt={4}>
          <div><p className="muted text-sm">Overall Score</p>
            <strong className="mt-1 block text-3xl">{empty ? "—" : readiness(report)}<small className="muted text-sm"> / 100</small></strong>
            <span className="text-xs font-semibold" data-tone={empty ? undefined : report.status}>
              {empty ? "No inputs" : coverage < 4 && report.status === "pass" ? "Inputs passed" : states[report.status].label}
            </span>
            {!empty && <small className="muted block text-xs">{coverage}/4 categories checked</small>}
          </div>
          <span className="metricIcon accent"><Gauge size={22}/></span>
        </TiltCard>
        {(["pass", "warn", "fail"] as const).map(s => {
          const Icon = states[s].icon;
          return <TiltCard key={s} className="card metric" data-tone={s} maxTilt={4}>
            <div><p className="muted text-sm">{states[s].name}</p>
              <strong className="mt-1 block text-3xl">{empty ? 0 : report.counts[s]}</strong></div>
            <span className="metricIcon"><Icon size={22}/></span>
          </TiltCard>;
        })}
      </div>
      {!github && <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="modes" role="tablist" aria-label="Workspace">
          {(["input", "results"] as const).map(mode =>
            <button key={mode} id={"mode-" + mode} role="tab" aria-selected={view === mode} aria-controls="workspace"
              tabIndex={view === mode ? 0 : -1} onClick={() => setView(mode)}
              onKeyDown={e => {
                if (!["ArrowRight", "ArrowLeft", "Home", "End"].includes(e.key)) return;
                e.preventDefault();
                const next = e.key === "Home" ? "input" : e.key === "End" ? "results" : view === "input" ? "results" : "input";
                setView(next);
                document.getElementById("mode-" + next)?.focus();
              }}>
              {mode === "input" ? <><CodeXml size={16}/>Input Mode</> : <><ListChecks size={16}/>Results View</>}
            </button>)}
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="action small" onClick={() => load("passing")}><Check size={15} data-tone="pass"/>Load Passing Preset</button>
          <button className="action small" onClick={() => load("broken")}><FlaskConical size={15} data-tone="warn"/>Load Broken Preset</button>
          <button className="action small" onClick={() => load("clear")}><Eraser size={14}/>Clear</button>
        </div>
      </div>}
      <div role={github ? "region" : "tabpanel"} id="workspace" aria-labelledby={github ? undefined : "mode-" + view}
        aria-label={github ? "Results View" : undefined}
        className={showEditor ? "grid items-start gap-5 lg:grid-cols-[1.12fr_1fr]" : "results"}>
        {showEditor && <section className="card min-w-0">
          <div className="panelHead flex flex-wrap items-center justify-between gap-3">
            <h2><FileCode2 size={19}/>Inputs</h2>
            <input hidden type="file" ref={upload} accept={accept[tab]} aria-label="Choose local file"
              onChange={e => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) void importFile(file);
              }}/>
            <button className="action small ml-auto" onClick={() => upload.current?.click()}><Upload size={15}/>Upload file</button>
            <label className="muted flex items-center gap-2 text-xs font-medium">App port
              <input type="number" min="1" max="65535" className="port" value={input.port}
                onChange={e => setInput({ ...input, port: e.target.value })}/>
            </label>
          </div>
          {error && <p className="px-5 pb-3 text-sm" role="alert" data-tone="fail">{error}</p>}
          <div role="tablist" aria-label="Configuration files" className="tabs">
            {keys.map((key, i) => <button role="tab" key={key} id={"tab-" + key} aria-selected={tab === key}
              tabIndex={tab === key ? 0 : -1} aria-controls="editor" onClick={() => selectTab(key)}
              onKeyDown={e => {
                if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
                e.preventDefault();
                const index = e.key === "Home" ? 0 : e.key === "End" ? keys.length - 1 :
                  (i + (e.key === "ArrowRight" ? 1 : -1) + keys.length) % keys.length;
                selectTab(keys[index]);
                document.getElementById("tab-" + keys[index])?.focus();
              }}>{tabs[key]}</button>)}
          </div>
          <div role="tabpanel" id="editor" aria-labelledby={"tab-" + tab}>
            <div className="editor flex" key={tab}>
              <div className="gutter" ref={gutter} aria-hidden="true">{Array.from({ length: lines }, (_, i) => i + 1).join("\n")}</div>
              <textarea aria-label={tabs[tab]} value={input[tab]} placeholder={hints[tab]} spellCheck={false}
                autoComplete="off" autoCapitalize="off" wrap="off"
                onScroll={e => { if (gutter.current) gutter.current.scrollTop = e.currentTarget.scrollTop; }}
                onPaste={e => {
                  if (tab !== "example") return;
                  e.preventDefault();
                  const editor = e.currentTarget;
                  const before = editor.value.slice(0, editor.selectionStart);
                  const after = editor.value.slice(editor.selectionEnd);
                  const clean = sanitizeExample(before + e.clipboardData.getData("text/plain") + after);
                  editor.value = clean;
                  const caret = Math.max(0, clean.length - after.length);
                  editor.setSelectionRange(caret, caret);
                  edit(clean);
                }}
                onChange={e => edit(tab === "example" ? sanitizeExample(e.target.value) : e.target.value)}/>
            </div>
            <div className="muted flex flex-wrap items-center gap-2 px-5 py-4 text-xs">
              {tab === "example" ? <LockKeyhole size={14}/> : <CodeXml size={14}/>}{hints[tab]}
              {tab === "manifest" && <label className="flex items-center gap-2">
                <input type="checkbox" checked={input.lockfile} onChange={e => setInput({ ...input, lockfile: e.target.checked })}/>Lockfile present
              </label>}
            </div>
          </div>
          <AiAssistant tab={tab} content={input[tab]} findings={manual.results}/>
        </section>}
        <section className="card min-w-0">
          <div className="panelHead flex flex-wrap items-center justify-between gap-3">
            <h2><FileJson size={19}/>Findings</h2><span className="live" data-active={!github}><i/>{github ? "Complete" : "Live"}</span>
          </div>
          {!showEditor && <SaveHistory report={report}/>}
          <div className="pills flex flex-wrap gap-2 px-5 pb-4" aria-label="Filter findings">
            {(["all", ...order] as const).map(s => <button key={s} aria-pressed={filter === s} onClick={() => setFilter(s)}>
              {s === "all" ? "All" : states[s].name} <span>{empty ? 0 : s === "all" ? report.results.length : report.counts[s]}</span>
            </button>)}
          </div>
          <div className="findings px-5">
            {visible.map((r, i) => <Finding key={[r.id, r.line, r.message, i].join("/")} item={r}/>)}
            {!visible.length && <p className="muted py-14 text-center text-sm">{empty ? "Add inputs or load a preset to start." : "No matching findings."}</p>}
          </div>
        </section>
      </div>
      <div className="muted mt-4 text-xs">{!github && "Only supplied inputs are scored. "}Checked categories count equally.<br/>
        The worst finding in each earns full credit for pass, half for warn or zero for fail.</div>
      </>}
      <div role="status">{notice && <p className="toast">{notice}</p>}</div>
    </main>
  </>;
}
