import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test, type TestContext } from "node:test";
import { build } from "vite";
import { availablePlaces } from "../apps/web/src/instrument.ts";
import { cafe } from "../apps/web/src/places/cafe/index.ts";
import { sceneFor } from "../apps/web/src/places/edition.ts";
import { SCENES } from "../apps/web/src/places/index.ts";
import { placeBundle } from "./webBuild.ts";

const root = path.join(import.meta.dirname, "..");
const web = path.join(root, "apps/web");
const full = ["lab", "picnic", "windowsill", "cafe"];

function scratch(t: TestContext) {
  const dir = mkdtempSync(path.join(tmpdir(), "flies-places-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test("the harness keeps the original room floors alongside the solo Café", () => {
  for (const id of availablePlaces("rooms")) assert.equal(sceneFor(id, "rooms"), SCENES[id]);
  for (const id of availablePlaces("full")) assert.equal(sceneFor(id, "full"), id === "restaurant" ? cafe : SCENES[id]);
  assert.notEqual(cafe, SCENES.restaurant);
  assert.deepEqual(availablePlaces("tv"), ["lab", "picnic", "windowsill"]);
});

for (const [target, mode, expected, extra] of [
  ["web", "production", ["lab"]],
  ["iOS", "ios", full],
  ["tvOS", "production", full],
  ["store capture", "ios", full, "store.html"],
  ["instrument and artwork", "instrument-test", [...full, "restaurant", "greenhouse", "kitchen"], "art.html"],
] as const) {
  test(`the ${target} build includes only its renderers, postcards and data`, async t => {
    const tv = target === "tvOS";
    if (!tv && !existsSync(path.join(root, "packages/brain/data/connectome.bin"))) return t.skip("npm run brain:fetch before building");
    const entry = process.env.TVOS_ENTRY;
    if (tv && entry !== undefined) {
      delete process.env.TVOS_ENTRY;
      t.after(() => { process.env.TVOS_ENTRY = entry; });
    }
    const outDir = scratch(t);
    const result = await build({
      configFile: path.join(root, tv ? "apps/tvos/vite.config.ts" : "vite.config.ts"),
      mode, logLevel: "error",
      build: {
        outDir, write: !tv,
        ...(extra && { rollupOptions: { input: [path.join(web, "index.html"), path.join(web, extra)] } }),
      },
    });
    assert.ok("output" in result);
    if (extra) assert.ok(result.output.some(file => file.fileName === extra));
    if (!tv) {
      const parts = readdirSync(path.join(outDir, "brain"));
      assert.ok(parts.some(name => name.startsWith("connectome.")));
      assert.ok(parts.some(name => name.endsWith(".wasm")));
      const sidecar = mode === "instrument-test" && existsSync(path.join(root, "packages/brain/data/anatomy.bin"));
      assert.equal(parts.some(name => name.startsWith("anatomy.")), sidecar);
    }
    const scenes = new Set<string>(), prints = new Set<string>();
    const rooms = new Set<string>();
    for (const file of result.output) {
      if (file.type === "chunk") {
        for (const id in file.modules) {
          const scene = /\/apps\/web\/src\/places\/([^/]+)\/index\.ts$/.exec(id)?.[1];
          if (file.modules[id].renderedLength === 0) continue;
          if (scene) scenes.add(scene);
          if (id.endsWith("/ui/screens/visit.ts") || id.endsWith("/online/lobby.ts") || id.endsWith("/online/online.ts")) rooms.add(path.basename(id));
        }
      } else {
        for (const name of file.originalFileNames) if (name.includes("/ui/postcards/")) prints.add(path.basename(name));
      }
    }
    assert.deepEqual(scenes, new Set(expected));
    assert.deepEqual(rooms, new Set(mode === "instrument-test" ? ["visit.ts", "lobby.ts", "online.ts"] : []));
    assert.deepEqual(prints, new Set(expected.map(id => (id === "cafe" ? "restaurant" : id) + ".jpg")));
  });
}

test("a direct import of an excluded renderer fails the build", async t => {
  await assert.rejects(build({
    configFile: false, logLevel: "silent", plugins: [placeBundle("web")],
    build: { outDir: scratch(t), write: false, lib: { entry: path.join(web, "src/places/cafe/index.ts"), formats: ["es"] } },
  }), /outside the web edition: .*\/places\/cafe\//);
});

for (const source of ["packages/world/src/restaurant.ts", "apps/web/src/ui/screens/visit.ts", "apps/web/src/online/lobby.ts"]) {
  test(`a direct import of ${source} fails a public build`, async t => {
    await assert.rejects(build({
      configFile: false, logLevel: "silent", plugins: [placeBundle("full")],
      build: { outDir: scratch(t), write: false, lib: { entry: path.join(root, source), formats: ["es"] } },
    }), /outside the full edition/);
  });
}
