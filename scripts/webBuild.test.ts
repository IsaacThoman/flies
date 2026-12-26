import assert from "node:assert/strict";
import { hash } from "node:crypto";
import fs from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test, type TestContext } from "node:test";
import { contentType } from "./serve.ts";
import { dataFile, PART_BYTES, SITE_ASSOCIATION, siteAssociation } from "./webBuild.ts";

function scratch(t: TestContext) {
  const cache = fs.mkdtempSync(path.join(tmpdir(), "flies-data-"));
  t.after(() => fs.rmSync(cache, { recursive: true, force: true }));
  return cache;
}

test("only gzip cache entries depend on the zlib version", t => {
  const cache = scratch(t);
  const raw = { cache, gzip: false, extension: "wasm" };
  const make = () => Buffer.from("data");
  const hit = () => assert.fail("expected a cache hit");
  const original = dataFile("connectome", "key", make, { cache });
  const wasm = dataFile("fly-brain", "key", make, raw);
  const version = process.versions.zlib;
  t.after(() => { Object.defineProperty(process.versions, "zlib", { value: version }); });
  Object.defineProperty(process.versions, "zlib", { value: "another-version" });
  const next = dataFile("connectome", "key", make, { cache });
  assert.notEqual(next.dir, original.dir);
  assert.deepEqual(dataFile("connectome", "key", hit, { cache }), next);
  assert.deepEqual(dataFile("fly-brain", "key", hit, raw), wasm);
});

test("an interrupted legacy build cannot block publication or change the module URL", t => {
  const cache = scratch(t);
  const legacy = path.join(cache, `fly-brain-${hash("sha256", "key" + PART_BYTES + false + "wasm")}`);
  fs.mkdirSync(legacy);
  fs.writeFileSync(path.join(legacy, "partial.wasm"), "partial");
  const bytes = Buffer.from("module");
  const wasm = dataFile("fly-brain", "key", () => bytes, { cache, gzip: false, extension: "wasm" });
  assert.notEqual(wasm.dir, legacy);
  assert.equal(wasm.parts[0].url, `brain/fly-brain.0.${hash("sha256", bytes).slice(0, 16)}.wasm`);
});

test("competing cold builds keep the first complete entry and discard the other copy", t => {
  const options = { cache: scratch(t), gzip: false };
  let first: ReturnType<typeof dataFile> | undefined;
  const write = fs.writeFileSync;
  // Let the other builder finish between the first part and its manifest.
  t.mock.method(fs, "writeFileSync", (file: string, bytes: Uint8Array) => {
    write(file, bytes);
    first = dataFile("sample", "key", () => Buffer.from("first"), options);
    assert.notEqual(path.dirname(file), first.dir);
  }, { times: 1 });
  const last = dataFile("sample", "key", () => Buffer.from("last"), options);
  assert.deepEqual(last, first);
  assert.equal(fs.readFileSync(path.join(last.dir, path.basename(last.parts[0].url)), "utf8"), "first");
  assert.deepEqual(fs.readdirSync(options.cache), [path.basename(last.dir)]);
});

test("a failed write leaves no partial cache entry", t => {
  const cache = scratch(t);
  t.mock.method(fs, "writeFileSync", () => { throw new Error("disk full"); });
  assert.throws(() => dataFile("sample", "key", () => Buffer.from("data"), { cache }), /disk full/);
  assert.deepEqual(fs.readdirSync(cache), []);
});

test("the solo edition leaves legacy room links and shared passwords unclaimed by default", () => {
  for (const team of [undefined, "", "0"]) assert.equal(siteAssociation(team), null);
  assert.throws(() => siteAssociation("invalid"), /APPLE_TEAM_ID/);
  const links = JSON.parse(siteAssociation("ABCDE12345")!);
  const app = "ABCDE12345.com.isaacthoman.flies";
  assert.deepEqual(links.applinks.details[0].appIDs, [app]);
  assert.deepEqual(links.webcredentials.apps, [app]);
  assert.match(contentType(SITE_ASSOCIATION), /^application\/json/);
});

test("generated postcards have the same content type on the preview server and static host", () => {
  for (const suffix of [".jpg", ".jpeg"]) assert.equal(contentType("assets/lab-10" + suffix), "image/jpeg");
});
