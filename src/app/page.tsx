import { ArrowRight, Braces, ChevronDown, CircleCheck, Clock3, Database, FileBox, Globe2,
  LockKeyhole, ScanLine, Terminal, TriangleAlert } from "lucide-react";
import { Flight } from "./flight";
import { SampleReport } from "./sample-report";
import { dashboardReport, sample } from "./dashboard";
import { readiness } from "./score";

const checks = [
  { name: "Env Guard", icon: Braces, text: "Compare environment keys in your app with .env.example. Find missing declarations and unused keys." },
  { name: "Proxy & Port", icon: Globe2, text: "Match Nginx and Apache targets to your app port. Check upstream servers, headers and health routes." },
  { name: "Migration Lint", icon: Database, text: "Spot destructive SQL, including dropped tables and updates or deletes without a WHERE clause." },
  { name: "Build Config", icon: FileBox, text: "Check package scripts, Node.js compatibility, production dependencies and lockfile presence." }
];

const steps = [
  ["Paste or Scan", "Scan a public GitHub repository, paste sanitized snippets in the dashboard or run the CLI on a local project."],
  ["Run Static Heuristics", "Preflight checks your inputs as you edit. Each finding includes a severity and a suggested fix."],
  ["Resolve & Deploy", "Review warnings, resolve failures and rerun the checks before your usual deployment tests."]
];

const questions = [
  ["Can I run Preflight in CI?", "Yes. Install dependencies with npm ci, then run the CLI with --format json. It exits with code 1 on failures. Use --fail-on warn to block warnings too."],
  ["How is the readiness score calculated?", "Each of the four categories contributes up to 25 points. Its worst finding determines the credit. A pass earns 25, a warning earns 12.5 and a failure earns 0. The total rounds to the nearest integer. A single failure always blocks readiness."],
  ["Do I need to share my .env file?", "No. Use .env.example with blank assignments. Preflight compares names only and never needs your production secrets."],
  ["Can I ignore project-specific checks?", "The CLI reads .preflightrc.json from the target directory. Use ignoreRules for rule IDs, ignorePaths for path patterns and ignoreEnvKeys for specific key names."]
];

function Preview({ score }: { score: number }) {
  return <figure className="preview" aria-label="Example deployment check">
    <figcaption className="previewTop">
      <span className="flex items-center gap-3"><i className="dot"/>HEURISTICS COMPLETE</span>
      <span className="flex items-center gap-2"><Clock3 size={14}/>0.02s</span>
    </figcaption>
    <div className="previewBody">
      <div className="checkRows">
        {checks.map(({ name, icon: Icon }, index) => <div key={name} className="checkRow">
          <Icon size={20} className="accent"/>{name}
          {index === 2 ? <span data-tone="warn"><TriangleAlert size={16}/>1 Warn</span>
            : <span data-tone="pass"><CircleCheck size={16}/>Pass</span>}
        </div>)}
      </div>
      <div className="gauge">
        <svg viewBox="0 0 160 160" aria-hidden="true">
          <circle cx="80" cy="80" r="78" stroke="#554379" strokeDasharray="1 5"/>
          <circle cx="80" cy="80" r="68" stroke="#2b263e" strokeWidth="9"/>
          <circle cx="80" cy="80" r="68" pathLength="100" stroke="#9466ff" strokeWidth="9"
            strokeDasharray={score + " 100"} strokeLinecap="round" transform="rotate(-90 80 80)"/>
        </svg>
        <strong>{score}<small> / 100</small></strong>
        <span>Readiness</span>
      </div>
    </div>
  </figure>;
}

export default function Home() {
  const preset = sample("passing");
  const incomplete = dashboardReport({ ...preset, sql: "" });
  return <main className="frame home">
    <section className="hero">
      <Flight/>
      <div className="heroCopy">
        <h1>Find what breaks<br/> your deploy before<br/> <span>your deploy does.</span></h1>
        <p>Static deployment readiness heuristics for modern web applications. Inspect environment variables, reverse proxy ports, missing lockfiles, and database migration risks before shipping to production.</p>
        <div className="flex flex-wrap gap-3">
          <a className="action primary" href="/dashboard">Open Interactive Dashboard <ArrowRight size={18}/></a>
          <a className="action" href="#cli"><Terminal size={18}/>View CLI Usage</a>
        </div>
      </div>
    </section>
    <Preview score={readiness(incomplete)}/>
    <section id="checks" className="section">
      <h2>What Preflight checks</h2>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {checks.map(({ name, icon: Icon, text }) => <article key={name} className="card feature">
          <Icon size={25} className="accent"/><h3>{name}</h3><p>{text}</p>
        </article>)}
      </div>
    </section>
    <section id="how-it-works" className="section">
      <h2>How it works</h2>
      <ol className="grid gap-7 md:grid-cols-3">
        {steps.map(([name, description], i) => <li key={name}>
          <span className="accent font-mono text-sm">0{i+1}</span><h3>{name}</h3><p>{description}</p>
          {i === 0 && <a className="accent mt-3 inline-flex items-center gap-2 text-sm font-semibold hover:underline" href="/dashboard">Open the dashboard <ArrowRight size={15}/></a>}
        </li>)}
      </ol>
      <div className="card terminal" id="cli">
        <h3><Terminal size={18}/>CLI usage</h3>
        <p>Run from the Preflight directory. Replace the path and port with your app’s settings.</p>
        <pre><code>npm ci{"\n"}npm run check -- --dir ../my-app --port 3000{"\n"}npm run --silent check -- --dir ../my-app --format json --fail-on warn</code></pre>
      </div>
    </section>
    <section id="sample-report" className="section">
      <h2>Sample report</h2>
      <SampleReport before={incomplete} after={dashboardReport(preset)}/>
    </section>
    <section id="limits" className="section">
      <h2>Limits</h2>
      <div className="grid gap-8 md:grid-cols-2">
        <div><h3><ScanLine size={20}/>Static analysis</h3>
          <p>Preflight never runs migrations, opens ports or starts your app. Dynamic keys, generated configs and SQL dialects can escape detection. Test in staging before shipping.</p></div>
        <div><h3><LockKeyhole size={20}/>Where checks run</h3>
          <p>Pasted text and local files stay in your browser. For GitHub scans, the server reads up to 40 public files in memory. Use the CLI for a full local scan.</p></div>
      </div>
    </section>
    <section id="faq" className="section">
      <h2>FAQ</h2>
      {questions.map(([question, answer]) => <details key={question} className="question">
        <summary>{question}<ChevronDown className="chevron" size={19}/></summary><p>{answer}</p>
      </details>)}
    </section>
    <footer>Preflight <a href="/dashboard">Open Dashboard <ArrowRight size={16}/></a></footer>
  </main>;
}
