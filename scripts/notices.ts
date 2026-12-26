// The registry is deliberately explicit: a dependency added to a shipping bundle needs an audit.
import fs from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import type { Connect, Plugin } from "vite";
import { instrumentTheme } from "../packages/ui/src/instrument.ts";

const ROOT = path.resolve(import.meta.dirname, "..");
export const NPM_NOTICES: Readonly<Record<string, string>> = { three: "LICENSE", vite: "LICENSE.md", ws: "LICENSE" };
export type Notice = { heading: string; body: string };

export function requireNotices(names: Iterable<string>, registry = NPM_NOTICES) {
  for (const name of names) if (!Object.hasOwn(registry, name) || !registry[name]) throw new Error(`Shipped dependency has no notice: ${name}`);
}

/** Installed production dependencies, including transitive dependencies. Workspaces are our own code. */
export function runtimeDependencies(root = ROOT): string[] {
  const names = new Set<string>();
  const visited = new Set<string>();
  const workspaces = new Map<string, string>();
  for (const group of ["apps", "packages"]) {
    const dir = path.join(root, group);
    if (!fs.existsSync(dir)) continue;
    for (const entry of fs.readdirSync(dir)) {
      const file = path.join(dir, entry, "package.json");
      if (fs.existsSync(file)) {
        const pkg = JSON.parse(fs.readFileSync(file, "utf8")) as { name?: string };
        if (pkg.name) workspaces.set(pkg.name, file);
      }
    }
  }
  const visit = (file: string) => {
    if (visited.has(file)) return;
    visited.add(file);
    const pkg = JSON.parse(fs.readFileSync(file, "utf8")) as {
      dependencies?: Record<string, string>; optionalDependencies?: Record<string, string>;
      peerDependencies?: Record<string, string>; peerDependenciesMeta?: Record<string, { optional?: boolean }>;
    };
    const dependencies = { ...pkg.dependencies, ...pkg.optionalDependencies, ...pkg.peerDependencies };
    for (const name of Object.keys(dependencies)) {
      const own = workspaces.get(name);
      if (own) { visit(own); continue; }
      const installed = path.join(root, "node_modules", name, "package.json");
      // Nested versions need a deliberate multi-version notice audit rather than the wrong root licence.
      const nested = path.join(path.dirname(file), "node_modules", name, "package.json");
      const optional = Object.hasOwn(pkg.optionalDependencies ?? {}, name) || pkg.peerDependenciesMeta?.[name]?.optional;
      if (optional && !fs.existsSync(installed) && !fs.existsSync(nested)) continue;
      names.add(name);
      if (nested !== installed && fs.existsSync(nested)) throw new Error(`Nested shipped dependency needs a notice audit: ${name}`);
      visit(installed);
    }
  };
  visit(path.join(root, "package.json"));
  visit(path.join(root, "apps/server/package.json"));
  return [...names].sort();
}

export type EmbeddedNotice = {
  heading: string; package: string; version: string;
  sources: { path: string; sha256: string }[];
  notices: { file: string; url: string }[];
};

/** A package's top-level licence cannot substitute for its embedded code's notices. */
export function embeddedNotices(root = ROOT, entries: readonly EmbeddedNotice[] = JSON.parse(fs.readFileSync(path.join(root, "docs/licenses/embedded.json"), "utf8"))): Notice[] {
  return entries.map((entry) => {
    const dir = path.join(root, "node_modules", entry.package);
    const pkg = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8")) as { version: string };
    if (pkg.version !== entry.version) throw new Error(`Embedded code needs a licence audit: ${entry.package} ${pkg.version}`);
    for (const source of entry.sources) {
      const hash = createHash("sha256").update(fs.readFileSync(path.join(dir, source.path))).digest("hex");
      if (hash !== source.sha256) throw new Error(`Embedded code changed: ${entry.heading} (${source.path})`);
    }
    if (!entry.notices.length) throw new Error(`Embedded code has no notice: ${entry.heading}`);
    const body = entry.notices.map(({ file, url }) => {
      const text = fs.readFileSync(path.join(root, file), "utf8").trim();
      if (!text) throw new Error(`Embedded code has an empty notice: ${entry.heading}`);
      return `Source: ${url}\n\n${text}`;
    }).join("\n\n");
    return { heading: entry.heading, body };
  });
}

export function notices(): Notice[] {
  const read = (p: string) => fs.readFileSync(path.join(ROOT, p), "utf8").trim();
  requireNotices(runtimeDependencies());
  const result: Notice[] = JSON.parse(read("docs/licenses/credits.json"));
  for (const name of [...runtimeDependencies(), "vite"]) {
    const pkg = JSON.parse(read(`node_modules/${name}/package.json`)) as { version: string };
    const body = read(`node_modules/${name}/${NPM_NOTICES[name]}`);
    result.push({ heading: `${name} ${pkg.version}`, body: name === "vite" ? body.split("# Licenses of bundled dependencies")[0].trim() : body });
  }
  result.push(...embeddedNotices());
  const fdlibm = read("packages/brain-native/src/fdlibm.cpp");
  result.push({ heading: "fdlibm / V8", body: fdlibm.slice(fdlibm.indexOf("// The following is adapted"), fdlibm.indexOf("\n#include")).replace(/^\/\/ ?/gm, "").trim() });
  const sources: Record<string, string> = JSON.parse(read("docs/licenses/sources.json"));
  const headings: Record<string, string> = {
    "cc-by-4.0.txt": "CC BY 4.0 — legal terms",
    "v8.txt": "V8 — BSD licence",
    "ibm-plex.txt": "IBM Plex — SIL Open Font License 1.1",
  };
  for (const [file, url] of Object.entries(sources)) {
    const heading = headings[file] ?? `WebAssembly runtime: ${file.replace(/\.txt$/, "")}`;
    result.push({ heading, body: `Source: ${url}\n\n${read(`docs/licenses/${file}`)}` });
  }
  return result;
}

export function noticeText(sections = notices()): string {
  return "THIRD-PARTY NOTICES — flies\nGenerated by npm run notices; do not edit.\n\n" + sections.map((s) => `${s.heading}\n${"=".repeat(s.heading.length)}\n\n${s.body}\n`).join("\n");
}

const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
/** The policy and support page share one publication decision. */
function publicOwner(env: NodeJS.ProcessEnv) {
  const fields = ["FLIES_OPERATOR_NAME", "FLIES_CONTACT_EMAIL", "FLIES_SUPPORT_URL", "FLIES_MARKETING_URL"] as const;
  const values = fields.map((field) => env[field]?.trim() ?? "");
  if (values.some((value) => !value)) return null;
  const [operator, email, support, marketing] = values;
  for (let i = 0; i < values.length; i++) {
    if (/[<>]/.test(values[i]) || [...values[i]].some((char) => char.charCodeAt(0) < 32)) throw new Error(`${fields[i]} must be a completed public value, without placeholders`);
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("FLIES_CONTACT_EMAIL must be an email address");
  for (const [field, value] of [["FLIES_SUPPORT_URL", support], ["FLIES_MARKETING_URL", marketing]]) {
    let url: URL;
    try { url = new URL(value); } catch { throw new Error(`${field} must be an HTTPS URL`); }
    if (url.protocol !== "https:" || url.username || url.password) throw new Error(`${field} must be an HTTPS URL without credentials`);
  }
  return { operator, email, support, marketing };
}

function publicPage(title: string, content: string): string {
  const colours = (night: boolean) => {
    const theme = instrumentTheme(night);
    return `--paper:${theme.cap};--ink:${theme.ink};--soft:${theme.soft};--blue:${theme.input};--red:${theme.output}`;
  };
  return `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title>
<style>
  :root{color-scheme:light dark;${colours(false)}}
  @media(prefers-color-scheme:dark){:root{${colours(true)}}}
  body{margin:0 auto;padding:clamp(1.5rem,6vw,4rem) 6%;max-width:38rem;background:var(--paper);color:var(--ink);font:1.125rem/1.5 "IBM Plex Sans",system-ui,sans-serif;overflow-wrap:anywhere}
  header{container-type:inline-size;display:flex;align-items:center;justify-content:space-between;gap:1rem}
  svg{width:clamp(3rem,16vw,6rem);flex:none}
  @container (width < 16rem){svg{display:none}}
  h1,h2,h3,strong{font-weight:600}
  h1{margin:0;line-height:1.2;font-size:clamp(1.75rem,6vw,2.5rem);letter-spacing:-.035em}
  h2,h3{margin:1.5rem 0 0;line-height:1.3;font-size:1.25rem}
  h3{font-size:1.125rem}
  p{margin:.4rem 0 0}
  p+p{margin-top:1rem}
  a{color:var(--blue);text-underline-offset:.18em}
  a:focus-visible{outline:3px solid var(--ink);outline-offset:3px}
  footer{margin-top:1.5rem;padding-top:1rem;border-top:1px solid var(--soft)}
</style>
${content}
</html>\n`;
}

export function privacyDocument(env: NodeJS.ProcessEnv = process.env) {
  const owner = publicOwner(env);
  if (!owner) return null;
  const { operator, email, support, marketing } = owner;
  const markdown = fs.readFileSync(path.join(ROOT, "docs/privacy.md"), "utf8").replace(/<!--[\s\S]*?-->/g, "");
  const blocks = markdown.trim().split(/\n\s*\n/);
  const body = blocks.map((block) => {
    const heading = /^(#{1,3}) (.*)$/.exec(block);
    const inline = (s: string) => escape(s).replace(/\[([^\]]+)\]\((https:\/\/[^)]+)\)/g, '<a href="$2">$1</a>');
    return heading ? `<h${heading[1].length}>${inline(heading[2])}</h${heading[1].length}>` : `<p>${inline(block.replace(/\n/g, " "))}</p>`;
  }).join("\n");
  const published = body.replaceAll("&lt;operator name&gt;", () => escape(operator)).replaceAll("&lt;contact email&gt;", () => escape(email));
  const html = publicPage("Flies privacy policy", `<main>${published}<p><a href="${escape(support)}">Support</a> · <a href="${escape(marketing)}">Website</a></p></main>`);
  // A TV cannot hand the reader to a browser. Give the same text and link
  // destinations to the in-app reader, with no HTML or network dependency.
  const pages: { heading?: string; body: string }[] = [];
  let heading: string | undefined;
  for (const block of blocks) {
    if (block.startsWith("# ")) continue;
    const section = /^#{2,3} (.*)$/.exec(block);
    if (section) {
      heading = section[1];
      continue;
    }
    const text = block.replace(/\n/g, " ").replace(/\[([^\]]+)\]\((https:\/\/[^)]+)\)/g, "$1 ($2)")
      .replaceAll("<operator name>", () => operator).replaceAll("<contact email>", () => email);
    pages.push({ heading, body: text });
    heading = undefined;
  }
  pages.push({ heading: "Support", body: support }, { heading: "Website", body: marketing });
  return { html, pages };
}

export function privacyHtml(env: NodeJS.ProcessEnv = process.env): string | null {
  return privacyDocument(env)?.html ?? null;
}

export function supportHtml(env: NodeJS.ProcessEnv = process.env): string | null {
  const owner = publicOwner(env);
  if (!owner) return null;
  // A literal ? or # in a mailbox must not turn into mail headers or a fragment.
  const mailbox = encodeURIComponent(owner.email).replace("%40", "@");
  return publicPage("Flies support", `<main>
  <header>
    <h1>Flies support</h1>
    <svg viewBox="0 0 96 24" aria-hidden="true">
      <path d="M0 12H92" stroke="currentColor" stroke-width="2" opacity=".42"/>
      <rect x="12" y="1" width="16" height="8" rx="2" fill="var(--blue)"/>
      <rect x="39" y="15" width="35" height="8" rx="2" fill="var(--red)"/>
      <circle cx="92" cy="12" r="4" fill="currentColor"/>
    </svg>
  </header>
  <p>Email <a href="mailto:${mailbox}">${escape(owner.email)}</a> for help. Include your device model and what happened. Keep passwords and transfer codes private.</p>
  <h2>Offer sugar</h2>
  <p>You start with <strong>Sugar</strong>. Tap or click near the fly’s mouth, press <strong>Enter</strong> or press the centre of the Apple TV remote. On the Trace, a blue mark above the line shows your drop. If the fly feeds, a red mark appears below.</p>
  <h2>Wake the controls</h2>
  <p>They fade after eight seconds. Tap or move the pointer to bring them back. On Apple TV, press the centre once to wake them and again to use the tool.</p>
  <h2>Download paused</h2>
  <p>In a browser, check your connection and choose <strong>Try again</strong> to finish loading the fly’s brain.</p>
  <h2>Not saved</h2>
  <p>Open <strong>Not saved</strong> on the Shelf, then <strong>Transfer fly</strong> if shown. Where available, choose <strong>Export fly</strong>, then <strong>Export file</strong> or <strong>Copy code</strong>. Keep a copy before closing.</p>
</main>
<footer><a href="../privacy/">Privacy policy</a></footer>`);
}

export function bundledPackageNames(ids: Iterable<string>): Set<string> {
  const names = new Set<string>();
  for (const id of ids) {
    const matches = [...id.replace(/\\/g, "/").matchAll(/(?:^|\/)node_modules\/(@[^/]+\/[^/]+|[^/.][^/]*)/g)];
    if (matches.length) names.add(matches[matches.length - 1][1]);
  }
  return names;
}

export function shippedDependencyGuard(): Plugin {
  return {
    name: "fly-shipped-dependency-notices",
    generateBundle() { requireNotices(bundledPackageNames(this.getModuleIds())); },
  };
}

/** Also inspect the actual bundle: this catches imports from devDependencies and nested packages. */
export function releasePaperwork({ web = false, env = process.env }: { web?: boolean; env?: NodeJS.ProcessEnv } = {}): Plugin {
  const publication = privacyDocument(env);
  const documents = { privacy: publication?.html ?? null, support: web ? supportHtml(env) : null };
  let base = "/";
  const serve = (read: (page: keyof typeof documents) => string | null): Connect.NextHandleFunction => (req, res, next) => {
    const url = req.url ?? "";
    const pathname = url.split("?")[0];
    const relative = pathname.startsWith(base) ? pathname.slice(base.length) : "";
    const page = relative.split("/")[0];
    if (page !== "privacy" && page !== "support") return next();
    const html = relative === page || relative === `${page}/` || relative === `${page}/index.html` ? read(page) : null;
    res.setHeader("Cache-Control", "no-cache");
    if (html === null) { res.writeHead(404).end(); return; }
    if (relative === "support") {
      res.writeHead(308, { Location: `${base}support/${url.slice(pathname.length)}` }).end();
      return;
    }
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.end(req.method === "HEAD" ? undefined : html);
  };
  return {
    name: "fly-release-paperwork",
    config: () => ({ define: { __FLY_PRIVACY__: JSON.stringify(publication?.pages ?? null) } }),
    configResolved(config) { base = config.base.startsWith("/") ? config.base : "/"; },
    configureServer(server) { server.middlewares.use(serve(page => documents[page])); },
    configurePreviewServer(server) {
      server.middlewares.use(serve(page => {
        const file = path.resolve(server.config.root, server.config.build.outDir, page, "index.html");
        return fs.existsSync(file) ? fs.readFileSync(file, "utf8") : null;
      }));
    },
    buildStart() { checkGenerated(); },
    generateBundle() {
      requireNotices(bundledPackageNames(this.getModuleIds()));
      this.emitFile({ type: "asset", fileName: "THIRD_PARTY_NOTICES", source: noticeText() });
      for (const [page, source] of Object.entries(documents)) {
        if (source !== null) this.emitFile({ type: "asset", fileName: `${page}/index.html`, source });
      }
    },
  };
}

export function checkGenerated(write = false, root = ROOT) {
  const sections = notices();
  for (const [file, content] of Object.entries({
    THIRD_PARTY_NOTICES: noticeText(sections),
    "apps/web/src/ui/notices.json": `${JSON.stringify(sections, null, 2)}\n`,
  })) {
    const full = path.join(root, file);
    if (write) fs.writeFileSync(full, content);
    else if (!fs.existsSync(full) || fs.readFileSync(full, "utf8") !== content) throw new Error(`${file} is stale: run npm run notices`);
  }
}

if (import.meta.main) checkGenerated(!process.argv.includes("--check"));
