# Contributor rules

Use Node.js 20.19+, TypeScript in strict mode, Next.js App Router, Tailwind CSS and Vitest. Install with npm ci.

- `npm run dev` starts the dashboard.
- `npm test` runs Vitest once.
- `npm run build` creates the production dashboard.
- `npm run check -- <directory> [port]` checks a deployment target.

Never log or store secret values. Use sanitized inputs, blank example assignments and names only for environment comparisons. Never load live .env files.
Keep src/core pure and deterministic. Put filesystem access and exit handling in src/cli and browser state in src/app.
Require unit tests for every rule, including passing and failing examples. Run tests and build before submission.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
