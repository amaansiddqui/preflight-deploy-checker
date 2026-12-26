"use client";

import { useState } from "react";
import { envGuard, exampleKeys } from "../core/envGuard";
import { migrationLint } from "../core/migrationLint";
import { proxyPortCheck } from "../core/proxyPortCheck";
import { packageCheck } from "../core/packageCheck";
import { report } from "../core/types";

const sample = {
  ".env.example": "PORT=\nDATABASE_URL=",
  "Application source": "const port = process.env.PORT;\nconst db = process.env.DATABASE_URL;",
  "Nginx or Apache": "location / {\n  proxy_pass http://localhost:8080;\n}",
  "SQL migration": "DELETE FROM sessions WHERE expired = true;",
  "package.json": JSON.stringify({ name: "api", version: "1.0.0", scripts: {
    build: "tsc", start: "node dist/index.js" }, engines: { node: ">=20" } }, null, 2)
};

export default function Dashboard() {
  const [inputs, setInputs] = useState<Record<string, string>>(sample);
  const [port, setPort] = useState("3000");
  const { results, counts } = report([
    ...envGuard(inputs["Application source"], exampleKeys(inputs[".env.example"])),
    ...proxyPortCheck(inputs["Nginx or Apache"], Number(port)),
    ...migrationLint(inputs["SQL migration"]),
    ...packageCheck(inputs["package.json"])
  ]);
  return <main className="mx-auto max-w-6xl px-5 py-10">
    <header className="mb-8">
      <p className="text-sm font-bold tracking-widest text-teal-700">PREFLIGHT / DEPLOY CHECKER</p>
      <h1 className="mt-3 text-4xl font-bold tracking-tight">Deployment checks</h1>
      <p className="mt-2 text-slate-600">Edit the sample to check your configuration locally. Use blank values and remove secrets before pasting.</p>
    </header>
    <div className="grid items-start gap-6 lg:grid-cols-[3fr_2fr]">
      <section className="space-y-5 rounded-2xl bg-white p-6 shadow-sm">
        <div className="flex items-center justify-between">
          <label className="font-semibold">App PORT <input className="ml-2 w-24" type="number" value={port} onChange={e => setPort(e.target.value)} /></label>
          <button className="cursor-pointer text-sm font-bold text-teal-700" onClick={() => { setInputs(sample); setPort("3000"); }}>Reset sample</button>
        </div>
        {Object.entries(inputs).map(([name, value]) =>
          <label key={name} className="block text-sm font-semibold">{name}
            <textarea spellCheck={false} value={value} onChange={e => {
              const text = e.target.value;
              setInputs({ ...inputs, [name]: name === ".env.example"
                ? text.replace(/=.*/g, "=") : text });
            }} />
          </label>)}
      </section>
      <aside aria-live="polite" className="order-first rounded-2xl bg-white p-6 shadow-sm lg:sticky lg:top-6 lg:order-last">
        <h2 className="text-xl font-bold">Live report</h2>
        <div className="my-5 flex gap-5 font-semibold">
          {Object.entries(counts).map(([status, count]) => <span key={status} data-status={status}>{count} {status}</span>)}
        </div>
        {results.map((row, i) => <div key={i} className="border-t border-slate-200 py-4">
          <div className="flex justify-between text-xs font-bold uppercase tracking-wider">{row.category}
            <span data-status={row.severity}>{row.severity}</span></div>
          <p className="mt-1 break-words text-sm text-slate-600">{row.message}</p>
        </div>)}
      </aside>
    </div>
  </main>;
}
