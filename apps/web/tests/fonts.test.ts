import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { basename } from "node:path";
import test from "node:test";
import { HitMap, instrumentFont, uiPreferences } from "@fly/ui";
import type { Native } from "../../tvos/runtime/native.ts";
import { noticeText } from "../../../scripts/notices.ts";
import { contentType } from "../../../scripts/serve.ts";
import { TV_FRAME } from "../src/display.ts";
import { loadingLayout } from "../src/ui/layout.ts";
import { drawFailure } from "../src/ui/loading.ts";
import { blankCanvas, writtenOn } from "./canvas.ts";
import { frames } from "./shapes.ts";

test("the shipped Plex subsets register at their real weights and replace cached fallback measurements on TV", async (t) => {
  // Stand in for Vite's ?url imports and the native host. Use the real loader,
  // bundled files, TV fetch and FontFace shims, and canvas measurement cache.
  const hooks = registerHooks({
    load(url, context, next) {
      if (!url.endsWith(".woff2?url")) return next(url, context);
      const path = `/assets/${basename(new URL(url).pathname)}`;
      return { format: "module", shortCircuit: true, source: `export default ${JSON.stringify(path)}` };
    },
  });
  t.after(() => {
    hooks.deregister();
    for (const key of ["__native", "document", "FontFace"]) Reflect.deleteProperty(globalThis, key);
  });
  const registered: [string, number, boolean, string][] = [];
  const host: Partial<Native> = {
    mode: 1, buffers: [new ArrayBuffer(4096)], fences: new ArrayBuffer(4),
    now: () => 0, wake() {},
    readFile(path) {
      assert.equal(contentType(path), "font/woff2");
      return Uint8Array.from(readFileSync(new URL(`../src/ui/fonts/${basename(path)}`, import.meta.url))).buffer;
    },
    registerFont(bytes, family, weight, italic) {
      const data = new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      registered.push([family, weight, italic, createHash("sha256").update(data).digest("hex")]);
      return true;
    },
    font: () => 1,
    measureText(_font, _text, _spacing, metrics) { metrics[0] = registered.length ? 42 : 33; },
  };
  Object.assign(globalThis, { __native: host });
  const { documentShim, FontFaceShim } = await import("../../tvos/runtime/dom.ts");
  const { CanvasRenderingContext2D } = await import("../../tvos/runtime/canvas2d.ts");
  const { runTimers } = await import("../../tvos/runtime/web.ts");
  const { loadFonts } = await import("../src/ui/fonts.ts");
  Object.assign(globalThis, { document: documentShim, FontFace: FontFaceShim });
  const g = new CanvasRenderingContext2D({ _sourceId: 1, width: 1, height: 1 });
  g.font = instrumentFont(18);
  assert.equal(g.measureText("Feather").width, 33);
  const loaded = loadFonts(() => assert.fail("a synchronous bundle should never time out"));
  runTimers();
  await loaded;
  assert.equal(g.measureText("Feather").width, 42);
  // Checksums of IBM's original Latin 1 files. See docs/licenses.md for the releases.
  assert.deepEqual(registered, [
    ["IBM Plex Sans", 500, false, "668a0d9eabbfac0925f431988f56222b8b989ad66a0a78e91bc5889f73fe274a"],
    ["IBM Plex Sans", 600, false, "8251b7fc61b580c2f52550fa69b3c49fb94fc333815ad301ca6b1f6d15420f85"],
    ["IBM Plex Mono", 500, false, "41201b658a328b9d00368215c2f1102770f80b15952ab82631e4006255e6365d"],
  ]);
});

test("the IBM Plex copyright and full OFL travel with the fonts", () => {
  const licence = readFileSync(new URL("../../../docs/licenses/ibm-plex.txt", import.meta.url), "utf8").trim();
  assert.match(licence, /Reserved Font Name "Plex"/);
  assert.ok(noticeText().includes(licence));
});

test("the failure panel wraps large type above the focused retry key", (t) => {
  const scale = uiPreferences.textScale;
  t.after(() => { uiPreferences.textScale = scale; });
  uiPreferences.textScale = 1.2;
  for (const frame of [TV_FRAME, ...frames().map(([, frame]) => frame)]) {
    const layout = loadingLayout(frame);
    const g = blankCanvas();
    drawFailure(g, "webgl", "", null, layout, new HitMap());
    const text = writtenOn(g);
    assert.equal(text.pop()?.text, "Try again");
    let bottom = layout.failure.y;
    for (const row of text) {
      assert.ok(row.size >= 14 * uiPreferences.textScale);
      assert.ok(row.width <= layout.failure.w - 32);
      assert.ok(row.y - row.size / 2 >= bottom, row.text);
      bottom = row.y + row.size / 2;
    }
    assert.ok(bottom <= layout.retry.y - 5);
  }
});
