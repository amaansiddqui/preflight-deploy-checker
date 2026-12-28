# preflight-deploy-checker

Run deployment checks from a terminal, CI or a browser. The dashboard supports pasted configs and public GitHub repositories. The four scanners share the same report format and never execute the target project's code.

## Setup

Use Node.js 20.19+ (22.12+ on Node 22) and npm. From this directory run

```sh
npm ci
npm test
npm run check -- --dir tests/fixtures --port 3000
npm run build
```

## Accounts and scan history

Run `npm run dev`, visit [Register](http://localhost:3000/register) and create a local account. Guest scans remain available. In **Results View**, select **Save to History** to save the current scan. Guests can sign in in another tab and return to their inputs. Open the initial in the header and choose **History** to review, download or delete a summary.

For history saves, the browser sends only the source type, public repository and branch when applicable, score, counts and allowlisted check IDs, categories and severities. The server revalidates the summary, recomputes the score and counts and supplies the timestamp and record ID. History excludes source text, environment names and values, paths and free-form messages. Up to 2,000 findings can be saved per report. The dashboard's direct export still provides the detailed report locally.

The default single-process demo stores accounts with bcrypt password hashes and per-user summaries in the ignored `.data/` directory. It needs a writable, persistent filesystem. Without configuration, a random in-memory Auth.js key changes on restart, so sign in again after restarting. Configure these server-side settings through your deployment environment. `.env.example` contains names only; keep real values in an ignored root `.env` file or deployment secrets. Next.js loads `.env` from the project root automatically; restart the server after changing settings. `AUTH_SECRET` is trimmed before use, and the legacy `NEXTAUTH_SECRET` name is accepted as a fallback.

- Set `AUTH_SECRET` to a strong random secret shared by all instances for persistent sessions. Serve the app behind a trusted host or reverse proxy that validates the incoming host and forwarding headers.
- Set both `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` to enable Google sign-in. Register `http://localhost:3000/api/auth/callback/google` for local development or the equivalent HTTPS URL for your deployment. Google and password accounts have separate histories even if the email matches.
- Set `DATABASE_URL` to a PostgreSQL connection URL to use PostgreSQL instead of JSON. Keep it server-side; never use a `NEXT_PUBLIC_` prefix or commit its value. In Supabase, use the project Connect dialog to choose a connection string: use Direct where the runtime supports IPv6, or the Shared Pooler session mode from IPv4-only networks. For serverless deployments use the pooler's transaction mode and ensure the deployed server location/network can reach it. Reserved characters in the password must be percent-encoded. This app requires TLS and disables prepared statements for transaction-pooler compatibility. The database role needs permission to create the `preflight_accounts` and `preflight_history` tables and index on first use; alternatively, run [`sql/001_preflight_storage.sql`](sql/001_preflight_storage.sql) with an appropriately privileged role. Switching backends does not migrate existing records.

To verify connectivity locally without printing the URL or password, put `DATABASE_URL` in the ignored root `.env` file and run `npm run check:db`. The check executes `SELECT 1` over TLS, prints only success/failure and safe next steps, and never logs the caught driver error. Restart the Next.js server after changing the value: Next loads environment files at the project root, and this server-side connection setting is captured when storage initializes.

The API routes use the PostgreSQL backend automatically whenever `DATABASE_URL` is present: registration and Credentials sign-in use `preflight_accounts`, and `/api/history` uses `preflight_history`. When unset, they use the local JSON-file fallback. Database-related API failures return generic retryable errors and do not include driver messages or connection details. Schema creation is idempotent and happens on the first storage request.

Troubleshooting: first verify `npm run check:db`. A successful connection with API failures usually means the configured role lacks table/index creation permissions; run the SQL script or grant those permissions. If it fails, check that the URL is the database connection string (not the Supabase project/API URL), the host/port and selected pooler mode match the deployment network, the password is current and percent-encoded, and outbound connectivity is allowed.

## CLI

```sh
npm run check -- --dir ../my-service --port 8080
npm run --silent check -- --dir ../my-service --format json --fail-on warn > report.json
```

Use npm's `--silent` for JSON so the npm command banner stays out of stdout. Save the report outside the scanned source files. The legacy `npm run check -- ../my-service 8080` form still works.

| Flag | Default | Purpose |
| --- | --- | --- |
| `--dir` | `.` | Target directory |
| `--port` | `3000` | Expected application listener, 1–65535 |
| `--format` | `text` | Terminal text with color when supported, or `json` |
| `--fail-on` | `fail` | Exit 1 on failures, or on warnings too with `warn` |
| `--help` | | Print usage |

Exit 0 means the selected threshold was not reached. Exit 2 indicates a command, configuration or read error. Diagnostics go to stderr. The report contains `status`, `counts` and `results`. Each result includes a stable rule ID, category, severity, message, suggestion and relative file. Line numbers start at 1 when a location is available. SQL findings also include the statement type.

### Project settings

Optionally create `.preflightrc.json` in the target root. All three settings are optional arrays of strings.

```json
{
  "ignoreRules": ["proxy-health"],
  "ignorePaths": ["generated", "src/legacy/**", "**/*.generated.ts"],
  "ignoreEnvKeys": ["CI_JOB_ID"]
}
```

Use exact rule IDs from the report. Suppression removes matching findings before counts and exit status are calculated. Path patterns are relative to the root and support globs. Ignored files are excluded from the scanner inputs, so ignoring a manifest or declaration file can trigger missing-input checks.

The CLI skips symlinks, live environment files, test/spec sources, declaration files and directories named `node_modules`, `.git`, `.next`, `dist`, `build`, `coverage`, `tests`, `__tests__` or `out`.

## What gets checked

- **Environment** — Use blank assignments in the root `.env.example`. Only names and declaration locations are used. The scanner understands quotes, multiline assignments, inline comments, dot and literal bracket references on `process.env` and `import.meta.env`. Missing keys fail and unused declarations warn. NODE_ENV, PORT, HOME and PWD are ignored. Dynamic keys cannot be resolved.
- **Proxy** — Nginx and Apache HTTP(S) directives in `.conf` and `.htaccess` files are compared with one expected port. Named Nginx upstreams are resolved across files. Missing Host, X-Forwarded-For or X-Forwarded-Proto headers and missing health checks warn. These are static hints. External checks, includes and runtime variables can require manual review.
- **Migrations** — SQL files are checked for DROP TABLE, DROP DATABASE, TRUNCATE, ALTER TABLE DROP COLUMN and DELETE FROM or UPDATE without a same-level WHERE. Comments and quoted text are skipped. Review dialect-specific syntax, generated SQL and the selectivity of filters manually.
- **Package** — The root package.json needs a name, version, build/start/test scripts and a Node semver range that overlaps Node 20.19.0 or newer. This tests compatibility with the supported range, not a particular deployment host. Empty or placeholder scripts, missing production dependencies and missing npm, Yarn, pnpm or Bun lockfiles warn. Only lockfile presence is checked.

## Dashboard

Run `npm run dev` and open the [landing page](http://localhost:3000) or [interactive dashboard](http://localhost:3000/dashboard). Use `npm start` after a production build.

Choose **Paste Configs** for local checks. The workspace starts empty. Paste sanitized text or select a local file up to 1 MiB in any tab. Checks run as you edit. Set the application port and indicate lockfile presence under package.json. Never supply real credentials. The environment tab accepts only `.env.example`, `.env.sample` and `.env.template` files and strips assignment values. Files are read locally without network uploads or persistent storage. Reports use standard file labels for each tab. The optional presets replace all inputs with editable examples. **Clear** removes all inputs.

Switch to **Results View** to focus on the findings. Manual checks cover only supplied categories. App Code and the environment template share one category. The score averages the worst outcome per checked category (100% for pass, 50% for warn, 0% for fail) and rounds to the nearest integer. Check the coverage count before interpreting a partial score. CLI and repository scans check the whole project for missing inputs. GitHub scans return an error if no supported text files could be inspected.

Select a severity to filter the report. Expand any finding for a suggestion and rule ID. **Export JSON Report** downloads the full report. **Copy Markdown Summary** copies the full result for a pull request and requires clipboard access on localhost or HTTPS.

### AI Junior Assistant

Set `OPENROUTER_API_KEY` in the server environment or in the ignored root `.env` for local development, then restart the server. Optionally set `OPENROUTER_MODEL` to override the default [GPT-4.1 Mini](https://openrouter.ai/openai/gpt-4.1-mini) model. Keep `.env.example` blank. Without an API key, scanning still works and AI requests return a configuration hint.

In **Paste Configs → Input Mode**, expand **Ask AI Assistant** below the active editor. Select a shortcut or type a question and press **Ask AI**. Only these actions send a request. The server forwards the active snippet, up to 20 relevant rule IDs with severities and line numbers, and the question to [OpenRouter Chat Completions](https://openrouter.ai/docs/api/api-reference/chat/send-chat-completion-request). For environment templates, only key names are included. Remove credentials and private information from other snippets and questions before asking. The assistant accepts 12,000 characters of input and a 1,000-character question.

Review suggestions before applying them. **Copy Suggestion** copies the answer without editing the input. AI requests and replies are excluded from scan history. The endpoint is also available to guests, so configure request limits at your reverse proxy and a spending limit on your OpenRouter key before exposing it publicly.

### Scan GitHub Repo

Enter a public GitHub repository URL in the dashboard, optionally specify the branch and expected port, then select **Scan Repo**. Leaving the branch blank selects the repository's default branch. The port defaults to 3000.

The dashboard sends only those options to `POST /api/scan-repo`. Example request body

```json
{
  "repoUrl": "https://github.com/amaansiddqui/preflight-deploy-checker",
  "branch": "main",
  "port": 3000
}
```

The server reads the public GitHub tree anonymously and checks selected files in memory. It does not send pasted inputs, forward credentials, follow redirects or download lockfile contents. Only `.env.example`, `.env.sample` and `.env.template` are eligible environment files. Assignment values are stripped before scanning.

The report adds `repo`, `branch`, `filesScanned` and `skippedFiles`. Limits are 40 files total, up to 15 JavaScript or TypeScript sources, 100 KiB per file and a 20-second network timeout. The scan uses the root package and lockfiles, merges template declarations, checks proxy configs and inspects SQL under migrations, db and sql directories. Files excluded by the allowlist and lockfile metadata are outside both counts.

The badge marks a partial scan when eligible files were skipped due to limits or binary content. Missing or unused keys may reflect incomplete coverage. Use the CLI on a local checkout for broader coverage or when GitHub rate limits anonymous requests.
