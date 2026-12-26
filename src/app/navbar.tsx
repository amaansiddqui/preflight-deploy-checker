"use client";

import { useState } from "react";
import { ArrowUpRight, Menu, X } from "lucide-react";

const links = [
  ["checks", "Checks"], ["how-it-works", "How it works"], ["sample-report", "Sample report"],
  ["limits", "Limits"], ["faq", "FAQ"]
];

export function Navbar() {
  const [open, setOpen] = useState(false);
  return <header className="topbar" onKeyDown={e => { if (e.key === "Escape") setOpen(false); }}>
    <div className="frame navbar">
      <a href="/" className="brand" aria-label="Preflight home">
        <svg width="32" height="32" viewBox="0 0 36 36" aria-hidden="true">
          <path d="M1 14 34 2 13 19Z" fill="#b69aff"/>
          <path d="M13 19 34 2 16 21 12 31Z" fill="#7540ed"/>
          <path d="M16 21 34 2 26 34Z" fill="#986fff"/>
          <path d="M12 31 16 21 19 25Z" fill="#5030bf"/>
        </svg>
        Preflight <span>v0.1</span>
      </a>
      <nav id="sections" aria-label="Main navigation" data-open={open}>
        {links.map(([hash, label]) => <a key={hash} onClick={() => setOpen(false)} href={"/#" + hash}>{label}</a>)}
      </nav>
      <div className="flex items-center gap-2">
        <a className="action primary" href="/dashboard" onClick={e => {
          if (window.location.pathname === "/dashboard" && !e.ctrlKey && !e.metaKey) {
            e.preventDefault();
            setOpen(false);
            window.scrollTo({ top: 0 });
          }
        }}>Open Dashboard <ArrowUpRight size={16}/></a>
        <button className="menu" aria-label="Toggle navigation" aria-controls="sections"
          aria-expanded={open} onClick={() => setOpen(!open)}>{open ? <X/> : <Menu/>}</button>
      </div>
    </div>
  </header>;
}
