# Stage 1: Understand

## Problem Statement
Developers deploying Node.js / Next.js apps to VPS environments (Nginx, Apache, PM2, aaPanel, Docker) repeatedly hit avoidable runtime failures:
1. Missing or empty environment variables (`process.env.*` used in code but absent in `.env`).
2. Reverse proxy port mismatches (Nginx/Apache `proxy_pass` pointing to a different port than the app's `PORT`).
3. Risky or destructive SQL migrations (`DROP TABLE`, `TRUNCATE`, `DELETE` without `WHERE`) slipping into deployments.
4. Build/config oversights (missing `build`/`start` scripts, wrong Node version, or missing required directories).

## Target Users
- Solo full-stack developers and indie hackers deploying to Linux VPS.
- Small teams running CI/CD pipelines before production pushes.

## Success Criteria
- Zero false-negative misses on missing `.env` keys, port mismatches, and destructive SQL statements.
- Never reads, stores, or logs actual secret values—only key names.
- Usable both via CLI (`preflight-check`) and a clean Next.js web dashboard.
- Easily pluggable into GitHub Actions to block failing PRs.
