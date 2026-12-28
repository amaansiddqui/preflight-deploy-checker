"use client";

import { useContext, useEffect, useRef, useState } from "react";
import { SessionContext, signOut } from "next-auth/react";
import { ArrowUpRight, History, LogOut, Menu, Moon, Sun, X } from "lucide-react";
import { historyLogin, sessionOwner } from "../lib/account";

const links = [
  ["checks", "Checks"], ["how-it-works", "How it works"], ["sample-report", "Sample report"],
  ["limits", "Limits"], ["faq", "FAQ"]
];

function ThemeToggle() {
  const [light, setLight] = useState(false);
  useEffect(() => {
    function syncTheme() {
      try {
        document.documentElement.dataset.theme = localStorage.getItem("preflight-theme") === "light" ? "light" : "dark";
      } catch { /* Keep the in-page theme if storage is disabled. */ }
      setLight(document.documentElement.dataset.theme === "light");
    }
    syncTheme();
    window.addEventListener("pageshow", syncTheme);
    return () => window.removeEventListener("pageshow", syncTheme);
  }, []);

  function toggle() {
    const next = light ? "dark" : "light";
    document.documentElement.dataset.theme = next;
    setLight(!light);
    try { localStorage.setItem("preflight-theme", next); } catch { /* In-page only. */ }
  }

  return <button type="button" className="themeToggle" onClick={toggle}
    aria-label={light ? "Switch to dark mode" : "Switch to light mode"}>
    {light ? <Moon size={18}/> : <Sun size={18}/>}
  </button>;
}

export function Navbar({ home = false, returnToHistory = false }: { home?: boolean; returnToHistory?: boolean }) {
  const [open, setOpen] = useState(false);
  const account = useRef<HTMLDetailsElement>(null);
  const session = useContext(SessionContext);
  const user = session?.status === "authenticated" && sessionOwner(session.data) ? session.data.user : undefined;
  const name = user?.name || user?.email || "Account";
  return <header className="topbar" onKeyDown={e => {
    if (e.key !== "Escape") return;
    setOpen(false);
    if (account.current) account.current.open = false;
  }}>
    <div className="frame navbar">
      <a href="/" className="brand" aria-label="Preflight home">
        <svg width="32" height="32" viewBox="0 0 36 36" aria-hidden="true">
          <path d="M1 14 34 2 13 19Z" fill="#b69aff"/>
          <path d="M13 19 34 2 16 21 12 31Z" fill="#7540ed"/>
          <path d="M16 21 34 2 26 34Z" fill="#986fff"/>
          <path d="M12 31 16 21 19 25Z" fill="#5030bf"/>
        </svg>
        Preflight <span>v1.0</span>
      </a>
      <nav id="sections" aria-label="Main navigation" data-open={open}>
        {links.map(([hash, label]) => <a key={hash} onClick={() => setOpen(false)} href={(home ? "#" : "/#") + hash}>{label}</a>)}
      </nav>
      <div className="navActions">
        {user ? <details className="account" ref={account} onBlur={e => {
          if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false;
        }}>
          <summary aria-label={"Account for " + name} onClick={() => setOpen(false)}>{name[0].toUpperCase()}</summary>
          <div className="accountMenu card">
            <strong className="block truncate">{name}</strong>
            <a href="/history"><History size={16}/>History</a>
            <button onClick={() => void signOut({ redirectTo: "/" })}><LogOut size={16}/>Sign Out</button>
          </div>
        </details> : <a href={returnToHistory ? historyLogin : "/login"} className="signInLink">Sign In</a>}
        <ThemeToggle/>
        <a className="action primary" aria-label="Open Dashboard" href="/dashboard" onClick={e => {
          if (window.location.pathname === "/dashboard" && !e.ctrlKey && !e.metaKey) {
            e.preventDefault();
            setOpen(false);
            window.scrollTo({ top: 0 });
          }
        }}><span>Open Dashboard</span><ArrowUpRight size={16}/></a>
        <button className="menu" aria-label={home ? "Toggle section links" : "Toggle navigation"} aria-controls="sections"
          aria-expanded={open} onClick={() => setOpen(!open)}>{open ? <X/> : <Menu/>}</button>
      </div>
    </div>
  </header>;
}
