import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { build, createServer, preview, type InlineConfig } from "vite";
import { privacyDocument, privacyHtml, releasePaperwork, supportHtml } from "../../../scripts/notices.ts";
import { PUBLIC_OWNER } from "./privacy-fixture.ts";

test("support needs the complete, validated public owner and keeps the mailbox separate from mail headers", () => {
  for (const field of Object.keys(PUBLIC_OWNER)) assert.equal(supportHtml({ ...PUBLIC_OWNER, [field]: " " }), null, field);
  assert.throws(() => supportHtml({ ...PUBLIC_OWNER, FLIES_MARKETING_URL: "http://example.test" }), /HTTPS/);
  assert.throws(() => supportHtml({ ...PUBLIC_OWNER, FLIES_CONTACT_EMAIL: "not an email" }), /email address/);
  const html = supportHtml({ ...PUBLIC_OWNER, FLIES_CONTACT_EMAIL: '  a+b&"?#%@example.test  ' })!;
  assert.ok(html.includes('href="mailto:a%2Bb%26%22%3F%23%25@example.test">a+b&amp;&quot;?#%@example.test</a>'));
  assert.match(html, /<h1>Flies support<\/h1>/);
  assert.doesNotMatch(html, /<script|<iframe|<img|<link|<canvas|@import|url\(/i);
});

test("native bundles keep the embedded reader and policy without the web support page", async t => {
  const root = mkdtempSync(path.join(tmpdir(), "flies-native-policy-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  writeFileSync(path.join(root, "index.html"), "<title>Flies</title>");
  const policy = privacyDocument(PUBLIC_OWNER)!;
  const result = await build({
    root, configFile: false, logLevel: "silent", build: { write: false },
    plugins: [releasePaperwork({ env: PUBLIC_OWNER }), {
      name: "check-reader",
      configResolved(config) { assert.equal(config.define?.__FLY_PRIVACY__, JSON.stringify(policy.pages)); },
    }],
  });
  assert.ok("output" in result);
  assert.ok(result.output.some(file => file.fileName === "privacy/index.html" && file.type === "asset" && file.source === policy.html));
  assert.ok(!result.output.some(file => file.fileName === "support/index.html"));
});

for (const published of [true, false]) {
  test(`Vite dev, build and preview ${published ? "publish" : "withhold"} support and privacy together`, async t => {
    const root = mkdtempSync(path.join(tmpdir(), "flies-support-"));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    writeFileSync(path.join(root, "index.html"), "<title>Simulation</title>");
    const env = published ? PUBLIC_OWNER : {};
    const listen = { host: "127.0.0.1", port: 0 };
    const config: InlineConfig = {
      root, configFile: false, base: "/lab/flies/", logLevel: "silent",
      server: { ...listen, hmr: false, watch: null }, preview: listen, optimizeDeps: { noDiscovery: true },
    };
    await build({ ...config, plugins: [releasePaperwork({ web: true, env })] });
    for (const [name, html] of [["support", supportHtml(env)], ["privacy", privacyHtml(env)]] as const) {
      const file = path.join(root, "dist", name, "index.html");
      assert.equal(existsSync(file) ? readFileSync(file, "utf8") : null, html, name);
    }
    // Preview follows the built files even if the shell's owner settings have changed.
    const previewEnv = published ? {} : PUBLIC_OWNER;
    for (const built of [false, true]) {
      const plugins = [releasePaperwork({ web: true, env: built ? previewEnv : env })];
      const server = built ? await preview({ ...config, plugins }) : await createServer({ ...config, plugins });
      try {
        if ("listen" in server) await server.listen();
        const base = server.resolvedUrls!.local[0];
        const get = (route: string, method = "GET") => fetch(new URL(route, base), { method, redirect: "manual" });
        for (const route of ["support/missing", "support/other/index.html", "privacy/missing"]) {
          assert.equal((await get(route)).status, 404, route);
        }
        const redirect = await get("support?from=app");
        assert.equal(redirect.status, published ? 308 : 404);
        if (published) assert.equal(redirect.headers.get("location"), "/lab/flies/support/?from=app");
        for (const route of ["support/", "support/index.html"]) {
          const response = await get(route);
          assert.equal(response.status, published ? 200 : 404, route);
          if (!published) continue;
          assert.match(response.headers.get("content-type")!, /text\/html/);
          assert.equal(response.headers.get("cache-control"), "no-cache");
          const html = await response.text();
          assert.equal(html, supportHtml(PUBLIC_OWNER));
          assert.match(html, /href="mailto:privacy@example\.test">privacy@example\.test<\/a>/);
          const link = html.match(/href="([^"]+)">Privacy policy<\/a>/)![1];
          assert.equal(new URL(link, response.url).href, new URL("privacy/", base).href);
          const head = await get(route, "HEAD");
          assert.equal(head.status, 200);
          assert.equal(await head.text(), "");
        }
        const policy = await get("privacy/");
        assert.equal(policy.status, published ? 200 : 404);
        if (published) assert.equal(await policy.text(), privacyHtml(PUBLIC_OWNER));
      } finally { await server.close(); }
    }
  });
}
