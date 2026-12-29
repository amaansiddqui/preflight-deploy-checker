# Preflight Deploy Checker

Catch deployment mistakes before a release. A build can pass even when the proxy points to the wrong port, an environment key is missing, or a migration updates every row. Preflight checks for these problems without running the target application's scripts or executing its SQL.

Run the **CLI** against a checkout, try the **dashboard** with pasted files, or inspect a **public GitHub repository**. All three paths use the same TypeScript scanners. Each finding explains what to review and where to look.

[Quick start](#quick-start) · [Demo Account](#demo-account) · [Dashboard](#dashboard) · [CLI](#cli) · [Supabase setup](#supabase-postgresql) · [Security](#security-and-privacy) · [CI](#verification-and-ci)

## Live demo and screenshots

- **Live demo URL** — _Add the deployed dashboard URL here._
- **Screenshots** — _Add a manual scan, an expanded repository finding and a saved history summary. Use the presets and remove personal data._

## Quick start

Use Node.js 20.19+ or a compatible newer release (22.12+ on the Node 22 line) and npm. From the repository root, run

```sh
npm ci
npm run check -- --dir tests/fixtures --port 3000
npm run dev
```

The bundled fixture should report `4 pass | 0 warn | 0 fail`. Open [the dashboard](http://localhost:3000/dashboard). Guest scanning works without an account, database or API key.

**Try a failure.** Select **Paste Configs → Load Broken Preset**. Open **Results View** and expand the SQL finding. The sample updates every user. In **Input Mode**, add `WHERE status IS NULL` before the final semicolon and check the report again. The SQL finding should clear while the unrelated port and environment findings remain.

## What Preflight checks

| Check | What it catches | What still needs review |
| --- | --- | --- |
| Env Guard | Missing or unused declarations in `.env.example` compared with static `process.env` and `import.meta.env` references, including literal brackets | Dynamic keys and whether production has the right values. `NODE_ENV`, `PORT`, `HOME` and `PWD` are treated as runtime defaults. |
| Proxy & Port | Nginx and Apache targets, named upstreams, port mismatches, missing forwarded headers and health checks | Runtime variables, external monitoring and the actual listening process |
| Migration Lint | `DROP TABLE`, `DROP DATABASE`, `TRUNCATE`, `ALTER TABLE … DROP COLUMN`, and `UPDATE` or `DELETE` without a same-level `WHERE` | Dialect-specific SQL, generated queries and whether a filter is selective enough |
| Package & Build | Missing name, version or build/start/test scripts, incompatible Node ranges, placeholder scripts, missing dependencies or lockfiles | Whether the actual build succeeds and the lockfile is current |

## Dashboard

- **Paste Configs** accepts environment templates, JS/TS snippets, proxy config, SQL and `package.json`. Paste sanitized text or choose a file up to 1 MiB. Set the expected port and indicate lockfile presence. Checks update as you edit. Presets replace the current inputs.
- **Scan GitHub Repo** accepts a public `https://github.com/owner/repo` URL, optional branch and expected port. A blank branch selects the default. The server fetches the public tree anonymously and inspects selected files in memory. It checks lockfile presence from the tree.
- **Results View** filters findings by severity and expands each fix. **Export JSON Report** downloads details. **Copy Markdown Summary** uses the clipboard on localhost or HTTPS.

**Read the score with the coverage.** Each checked category contributes its worst result (100 for pass, 50 for warn, 0 for fail). The dashboard rounds their average. A clean SQL snippet alone can score 100 with only one category checked. CLI and repository scans also check for missing inputs.

GitHub scans allow 40 files, including up to 15 source files, with a 100 KiB limit per file and a 20-second network timeout. The report includes `repo`, `branch`, `filesScanned` and `skippedFiles`. A partial scan can miss a reference or declaration. Use the CLI on a checkout for broader coverage or when GitHub rate-limits public requests.

### Demo Account

You can try both scan modes as a guest. To explore saved history on a local installation, [register a test account](http://localhost:3000/register), select **Load Broken Preset**, then choose **Results View → Save to History**.

### Accounts and history

After signing in, choose **Save to History** on a manual or GitHub report. Open [History](http://localhost:3000/history) to expand, download or delete your saved summaries. Guests can scan and export. Saving requires an explicit action and an authenticated session.

By default, the server stores account details, bcrypt password hashes and per-user summaries in the ignored `.data/` directory. This demo mode requires one process and a writable, persistent filesystem. Without a configured signing secret, a restart invalidates local sessions. Switching storage backends does not migrate existing records.

### AI Junior Assistant

In **Paste Configs**, expand **Ask AI Assistant**. A shortcut or **Ask AI** sends the active snippet, your question and up to 20 relevant rule IDs with severities and line numbers through the server to OpenRouter. Input limits are 12,000 characters for the tab and 1,000 for the question. Review the answer before applying changes.

The environment tab sends only key names. Remove confidential details from other snippets and questions before asking. The assistant is optional and available to guests. Set request limits and a provider spending cap before enabling it on a public deployment.

## CLI

```sh
npm run check -- --dir ../my-service --port 8080
npm run --silent check -- --dir ../my-service --format json --fail-on warn > report.json
```

Use `--silent` to keep npm's banner out of JSON. Save reports outside the target. The positional form `npm run check -- ../my-service 8080` also works.

| Flag | Default | Purpose |
| --- | --- | --- |
| `--dir` | `.` | Target directory |
| `--port` | `3000` | Expected app port from 1 to 65535 |
| `--format` | `text` | Human-readable `text` or machine-readable `json` |
| `--fail-on` | `fail` | Use `warn` to block warnings as well as failures |
| `--help` | | Print usage |

| Exit code | Meaning |
| --- | --- |
| `0` | No finding reached the selected threshold. Warnings are allowed by default. |
| `1` | A check failed, or a warning crossed the `--fail-on warn` threshold. |
| `2` | Invalid arguments, invalid configuration or a filesystem error. Diagnostics go to stderr. |

The JSON report has `status`, `counts` and `results`. Each finding has a rule ID, category, severity, message, suggestion and relative file. Locations use one-based lines when available. SQL findings also identify the statement.

### Project settings

Add an optional `.preflightrc.json` to the target root. Use exact rule IDs, root-relative path globs and key names. Suppressions apply before counts and exit status are calculated. Ignoring a manifest or template can itself cause missing-input findings.

```json
{
  "ignoreRules": ["proxy-health"],
  "ignorePaths": ["generated", "src/legacy/**", "**/*.generated.ts"],
  "ignoreEnvKeys": ["CI_JOB_ID"]
}
```

The CLI skips symlinks, live environment files, test/spec sources, declaration files and directories named `node_modules`, `.git`, `.next`, `dist`, `build`, `coverage`, `tests`, `__tests__` or `out`.

## Architecture

| Location | Responsibility |
| --- | --- |
| [`src/core/`](src/core/) | Pure TypeScript scanners and report aggregation. Takes strings and metadata, with no filesystem, network or browser access. |
| [`src/cli/`](src/cli/) | Walks the target, applies ignore settings, sends inputs to the core and formats output and exit codes. |
| [`src/app/`](src/app/) | Next.js App Router and Tailwind CSS dashboard. Manual scans run in the browser. Route handlers handle public GitHub fetches, AI requests, authentication and history. |
| [`src/lib/`](src/lib/) | Validates requests, limits AI and history data, and implements JSON and PostgreSQL storage. |
| [`tests/`](tests/) | Vitest coverage for rules, CLI behavior, API boundaries and dashboard interactions. |

## Server configuration

[`.env.example`](.env.example) lists blank assignments. Configure only the features you need through server-side deployment settings or an ignored `.env.local` for development. Restart the server after changes. Never prefix a secret with `NEXT_PUBLIC_`.

| Setting | When to set it |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection string for persistent accounts and history. Leave unset for the local JSON store. |
| `AUTH_SECRET` | Strong random signing secret shared by all instances. Required for production registration. `NEXTAUTH_SECRET` is the legacy fallback. |
| `AUTH_URL` | Public HTTPS origin in production. The app uses it to enable secure cookies. Validate host and forwarding headers at the trusted proxy. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Set both to enable Google sign-in. Register `/api/auth/callback/google` on the app origin. Google and password identities have separate histories. |
| `OPENROUTER_API_KEY`, `OPENROUTER_MODEL` | The key enables AI requests. The optional model defaults to `openai/gpt-4.1-mini`. |

## Supabase PostgreSQL

Preflight uses Auth.js for identity and a server-side PostgreSQL connection for persistence. It does not require Supabase Auth or browser access to database tables.

1. In Supabase, open **Connect** and select a [PostgreSQL connection method](https://supabase.com/docs/guides/database/connecting-to-postgres). Use direct for a persistent IPv6-capable server, session pooling for IPv4-only hosts, or transaction pooling for serverless workloads. Percent-encode reserved characters in the password. The driver requires TLS and disables prepared statements.
2. Before connecting the app, disable automatic Data API exposure for these tables. Run [`sql/001_preflight_storage.sql`](sql/001_preflight_storage.sql) in the SQL Editor. The server also issues idempotent table and index creation statements on first use. Ensure its role has the necessary schema and ownership permissions.
3. Keep both tables server-only. The schema script creates tables and an index but does not configure row-level security. Follow [Supabase's Data API guide](https://supabase.com/docs/guides/api/securing-your-api) to restrict grants. For a server connection running as the table owner, apply the following in the SQL Editor. A different runtime role needs its own scoped access.

```sql
BEGIN;
REVOKE ALL ON TABLE public.preflight_accounts, public.preflight_history
  FROM PUBLIC, anon, authenticated;
ALTER TABLE public.preflight_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.preflight_history ENABLE ROW LEVEL SECURITY;
COMMIT;
```

4. Set `DATABASE_URL` on the server. Run `npm run check:db` in a configured environment to test `SELECT 1` over TLS. This checks connectivity only. Restart the app, register a test account and save, reopen and delete a scan to verify table access.

| Table | Schema |
| --- | --- |
| `public.preflight_accounts` | `email text PRIMARY KEY`, `id uuid UNIQUE NOT NULL`, `name text NOT NULL`, `password_hash text NOT NULL` |
| `public.preflight_history` | `owner_id text NOT NULL`, `id uuid PRIMARY KEY`, `summary jsonb NOT NULL` |

The history index sorts each owner's summaries by descending `summary->>'timestamp'`. The owner is a text identity because Google IDs and local UUIDs share this table. If connectivity succeeds but registration fails, check the signing secret, role permissions and table ownership.

## Security and privacy

- **Environment checks** compare key names only. The CLI reads the root `.env.example` and skips live environment files. The dashboard and GitHub scanner accept only `.env.example`, `.env.sample` and `.env.template` as environment files. Template values are stripped before analysis and excluded from reports and logs.
- **Manual scans** run in browser memory. Ordinary edits and file selection do not upload inputs. GitHub scans send the repository options to the server. AI requests and history saves are separate actions.
- **History** accepts up to 2,000 allowlisted findings. The server validates the source, recomputes counts and score, and adds a record ID and timestamp. It saves rule IDs, categories, severities and source metadata, including the public repo and branch when applicable. It excludes code, environment keys and values, paths, free-form messages and AI conversations.
- **Logs and exports** have different audiences. The app suppresses database parameters and credential values in diagnostics. Detailed JSON and Markdown reports can contain paths and missing key names. Review them before sharing. Never submit live credentials as input.
- **Git** ignores `.env*` except `.env.example`, local `.data/` storage and `.vscode/settings.json`. Keep every tracked template blank. Ignore rules cannot remove secrets from older commits.

## Verification and CI

```sh
npm test
npm run build
npm start
```

[GitHub Actions](.github/workflows/ci.yml) runs `npm ci`, `npm test` and `npm run build` on Ubuntu with Node.js 22 for every push and pull request, including those targeting `main`. The suite uses fixtures and mocked external services. A green build does not verify a deployed database, OAuth callback or OpenRouter account.

For the Build with Codex challenge, see the [problem statement](docs/01-understand.md), [implementation plan](docs/02-plan.md) and [lifecycle evidence template](docs/codex-evidence-pack.md).
