# Preflight deploy checker

Check environment declarations, reverse proxy ports, SQL migrations and Node package metadata before a deployment.

## Setup

Use Node.js 20.19+ (22.12+ on Node 22) and npm. From the project root run

```sh
npm ci
npm test
npm run check -- tests/fixtures 3000
```

## CLI

Run `npm run check -- ../my-service 8080` with the application's configured PORT. The directory defaults to the current directory and the port defaults to 3000. A failure or unreadable target exits 1. Warnings alone exit 0.

- Declare keys as blank assignments in the target root .env.example. The CLI compares literal process.env.KEY references in JS and TS with declared names. It skips live .env files and never reads runtime variable values. Core callers can pass target key names directly to envGuard.
- Use static HTTP(S) proxy_pass or ProxyPass directives in .conf or .htaccess files. Every upstream is compared to one application port.
- All .sql files are checked for DROP TABLE, TRUNCATE and DELETE FROM without a top-level WHERE.
- The root package.json needs nonempty strings for name, version, scripts.build, scripts.start and engines.node.

The CLI skips symlinks, node_modules, .git, .next, dist, coverage, tests, __tests__, out and test/spec source files. Missing source references, proxy directives or SQL produce warnings. These text checks can miss dynamic references, variable upstreams and dialect-specific SQL. They do not execute scripts, validate version ranges or prove a migration safe.

## Dashboard

Run `npm run dev` and open [localhost:3000](http://localhost:3000). The sample deliberately shows a port mismatch. Set App PORT to 8080 to resolve it. Replace the example, source, proxy, SQL and package inputs with sanitized text. Reports update in browser memory as you type. Never paste secrets. Reset sample restores the demo.

For production use `npm run build` followed by `npm start`.
