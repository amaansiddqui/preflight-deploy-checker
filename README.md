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

Choose **Paste Configs** for local checks. Start with **Load Passing Preset**, **Load Broken Preset** or **Clear**. In **Input Mode**, paste sanitized text or select a local file up to 1 MiB for each tab. Set the application port and indicate lockfile presence under package.json. Never supply real credentials. The environment tab accepts only .env.example files and strips assignment values. Files are read locally without network uploads or persistent storage. Reports use standard file labels for each tab.

Switch to **Results View** to focus on the findings. Each category contributes 25 points for a pass, 12.5 for a warning or 0 for a failure, using its highest severity. The displayed total is rounded. Any failure blocks readiness regardless of score.

Select a severity to filter the report. Expand any finding for a suggestion and rule ID. **Export JSON Report** downloads the full report. **Copy Markdown Summary** copies the full result for a pull request and requires clipboard access on localhost or HTTPS.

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
