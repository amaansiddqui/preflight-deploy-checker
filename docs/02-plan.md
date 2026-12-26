# Stage 2: Plan

## Architecture
- **Monorepo / Single Repo Structure** (TypeScript):
  - `src/core/` — Pure, testable scanner modules (no UI dependencies).
  - `src/cli/` — Lightweight CLI runner printing Green/Yellow/Red reports and returning exit code `0` or `1`.
  - `src/app/` — Next.js App Router web dashboard where users paste/upload configs and view visual checklists.
  - `tests/` — Vitest unit & integration tests with fixture files.

## Core Scanners (MVP)
1. `envGuard.ts` — Compares `.env.example` / code references (`process.env.KEY`) against target env keys.
2. `proxyPortCheck.ts` — Parses Nginx/Apache `proxy_pass` and compares with app `PORT` config.
3. `migrationLint.ts` — Flags destructive SQL statements (`DROP`, `TRUNCATE`, `DELETE` without `WHERE`).
4. `packageCheck.ts` — Validates `package.json` scripts (`build`, `start`), `engines.node`, and required folders.

## Unified Report Schema
```json
{
  "status": "pass | warn | fail",
  "summary": { "pass": 0, "warn": 0, "fail": 0 },
  "checks": [
    {
      "id": "env-missing-key",
      "category": "env | proxy | migration | build",
      "severity": "pass | warn | fail",
      "message": "STRIPE_SECRET_KEY is referenced in code but missing in .env.example",
      "suggestion": "Add STRIPE_SECRET_KEY= to .env.example and server environment."
    }
  ]
}
