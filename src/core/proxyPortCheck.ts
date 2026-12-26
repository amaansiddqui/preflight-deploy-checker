import type { CheckResult, Severity, SourceFile } from "./types";

interface Block {
  parent?: Block;
  headers: Set<string>;
  health: boolean;
  upstream?: string;
  server?: boolean;
  nginxHeaders?: boolean;
}
interface Target { file: string; line: number; block: Block; host: string; port?: number; fallback: number }

const headers = ["Host", "X-Forwarded-For", "X-Forwarded-Proto"];
const blockOf = (parent?: Block): Block => ({ parent, headers: new Set(), health: false });

export function proxyPortCheck(config: string | SourceFile[], port: number): CheckResult[] {
  const files = typeof config === "string" ? [{ file: "nginx.conf", text: config }] : config;
  const results: CheckResult[] = [];
  const proxies: Target[] = [];
  const upstreams = new Map<string, Target[]>();
  const root = blockOf();
  const fallback = { file: files[0]?.file ?? "nginx.conf" };
  function add(at: { file: string; line?: number }, id: string, severity: Severity, message: string, suggestion: string) {
    results.push({ category: "proxy", id: "proxy-" + id, severity, message, suggestion, file: at.file, line: at.line });
  }
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    add(fallback, "port", "fail", "Invalid application port", "Use an integer from 1 to 65535.");
    return results;
  }

  for (const { file, text } of files) {
    let block = blockOf(root);
    let line = 1;
    // Split compact Nginx blocks as well as line-oriented Apache sections.
    for (const [part] of text.matchAll(/#[^\n]*|\n|[{}]|[^#{};\n]+/g)) {
      if (part === "\n") { line++; continue; }
      const s = part.trim();
      if (!s || s.startsWith("#") || s === "{") continue;
      if (s === "}" || /^<\//.test(s)) { block = block.parent ?? block; continue; }
      const at = { file, line };
      if (/^(?:health_check|check)\b|\b(?:hc(?:method|uri)|ping)=|\/(?:healthz?|readyz?|status)(?:\b|\/)/i.test(s)) {
        let scope = block;
        while (!scope.server && !scope.upstream && scope.parent && scope.parent !== root) scope = scope.parent;
        scope.health = true;
      }
      const opening = /^(?:http$|server$|location\b|upstream\b|if\b|map\b|<\w+)/i.test(s);
      if (opening) {
        block = blockOf(block);
        block.server = /^(?:server$|<VirtualHost\b)/i.test(s);
        const group = /^upstream\s+([\w.-]+)/i.exec(s)?.[1]?.toLowerCase();
        if (group) { block.upstream = group; upstreams.set(group, []); }
        continue;
      }
      const header = /^(?:proxy_set_header|RequestHeader\s+(?:set|add|append))\s+["']?([\w-]+)/i.exec(s);
      if (/^proxy_set_header\b/i.test(s)) block.nginxHeaders = true;
      if (header && !/["']{2}\s*$/.test(s)) block.headers.add(header[1].toLowerCase());
      if (/^ProxyPreserveHost\s+On/i.test(s)) block.headers.add("host");
      if (/^ProxyAddHeaders\s+On/i.test(s)) block.headers.add("x-forwarded-for");
      if (block.upstream && /^server\s/i.test(s)) {
        const address = /^server\s+(?:\[[^\]]+\]|[\w.-]+)(?::(\d+))?(?:\s|$)/i.exec(s);
        if (address && !/\sdown\b/i.test(s)) upstreams.get(block.upstream)!.push({
          ...at, block, host: block.upstream, port: Number(address[1] ?? 80), fallback: 80
        });
      }
      if (!/^(?:proxy_pass|ProxyPass)\s/i.test(s) || /\s!$/.test(s)) continue;
      const url = /["']?(https?):\/\/(\[[^\]]+\]|[\w.-]+)(?::(\d+))?(?=[/"'\s]|$)/i.exec(s);
      if (!url) {
        add(at, "unresolved", "warn", "Cannot resolve proxy destination", "Verify dynamic targets and ports manually.");
        continue;
      }
      proxies.push({ ...at, block, host: url[2].toLowerCase(), port: url[3] ? Number(url[3]) : undefined,
        fallback: url[1].toLowerCase() === "https" ? 443 : 80 });
    }
  }

  for (const proxy of proxies) {
    const members = proxy.port === undefined ? upstreams.get(proxy.host) : undefined;
    if (members && !members.length)
      add(proxy, "unresolved", "warn", "No active upstream servers", "Configure a static server in the upstream block.");
    for (const target of members ?? [proxy]) {
      const actual = target.port ?? target.fallback;
      add(target, "port", actual === port ? "pass" : "fail",
        actual === port ? "Proxy matches port " + port : "Proxy port " + actual + " differs from PORT " + port,
        "Align the upstream and application listener on port " + port + ".");
    }
    let health = false;
    let inheritHeaders = true;
    const configured = new Set<string>();
    for (let b: Block | undefined = proxy.block; b; b = b.parent) {
      health ||= b.health;
      if (inheritHeaders) for (const name of b.headers) configured.add(name);
      // Nginx inherits parent proxy_set_header directives only when none are set locally.
      if (b.nginxHeaders) inheritHeaders = false;
    }
    const missing = headers.filter(name => !configured.has(name.toLowerCase()));
    if (missing.length) add(proxy, "headers", "warn", "Missing headers: " + missing.join(", "),
      "Set the missing headers with proxy_set_header or Apache RequestHeader directives.");
    if (!health && !members?.some(t => t.block.health))
      add(proxy, "health", "warn", "No health check found", "Add a /health endpoint or configure an active health check.");
  }
  if (!results.length) add(fallback, "missing", "warn", "No static HTTP proxy found", "Provide an Nginx or Apache configuration.");
  return results;
}
