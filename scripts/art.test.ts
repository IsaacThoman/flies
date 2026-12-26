import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { artShots } from "./art.ts";
import { writeIosAssetCatalog } from "./iosAssets.ts";
import { writeAssetCatalog } from "./tvosAssets.ts";

const assets = path.join(import.meta.dirname, "..", "assets");

test("the shipped PNGs match the print camera, with alpha only on the floating fly and the tab icon", () => {
  const jobs = artShots().filter(job => job.file.endsWith(".png"));
  assert.equal(new Set(jobs.map(job => job.file)).size, 21);
  for (const { file, shot } of jobs) {
    const png = readFileSync(path.join(assets, file));
    const alpha = file.endsWith("/2-fly.png") || file === "web/favicon.png";
    assert.equal(png.toString("ascii", 12, 16), "IHDR", file);
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20), png[25]], [shot.width, shot.height, alpha ? 6 : 2], file);
  }
});

test("the web opening is one small RGB JPEG at the print camera's size", () => {
  const [job] = artShots("web/launch.jpg");
  const jpeg = readFileSync(path.join(assets, job.file));
  assert.ok(jpeg.length < 20_000, `opening print is ${jpeg.length} bytes`);
  const frame = jpeg.indexOf(Buffer.from([0xff, 0xc0])); // Baseline JPEG frame header.
  assert.ok(frame > 0);
  assert.deepEqual([jpeg.readUInt16BE(frame + 7), jpeg.readUInt16BE(frame + 5), jpeg[frame + 9]], [job.shot.width, job.shot.height, 3]);
});

test("selecting one layer or size preserves the composition of the full set", () => {
  const shots = artShots();
  for (const prefix of ["ios/", "web/", "top-shelf/wide/", "tv-icon/400x240/2-fly.png"]) {
    assert.deepEqual(artShots(prefix), shots.filter(job => job.file.startsWith(prefix)));
  }
  assert.throws(() => artShots("web/missing"), /No app art matches/);
  for (const prefix of ["tv-icon/", "top-shelf/", "splash/", "ios/icon"]) {
    const group = artShots(prefix);
    for (const { shot } of group) assert.deepEqual(shot.camera, group[0].shot.camera);
  }
});

test("both Apple catalogs assemble with exactly two aligned tvOS layers, front first", t => {
  const out = mkdtempSync(path.join(tmpdir(), "flies-catalog-"));
  t.after(() => rmSync(out, { recursive: true, force: true }));
  writeIosAssetCatalog(path.join(assets, "ios"), path.join(out, "iOS"));
  writeAssetCatalog(assets, path.join(out, "tvOS"));
  for (const size of ["400x240", "800x480", "1280x768"]) {
    const layers = readdirSync(path.join(assets, "tv-icon", size)).filter(file => file.endsWith(".png")).sort();
    assert.deepEqual(layers, ["1-ground.png", "2-fly.png"]);
  }
  for (const name of ["App Icon", "App Icon - App Store"]) {
    const stack = path.join(out, "tvOS", "App Icon & Top Shelf Image.brandassets", name + ".imagestack");
    const contents = JSON.parse(readFileSync(path.join(stack, "Contents.json"), "utf8"));
    assert.deepEqual(contents.layers, [{ filename: "2-fly.imagestacklayer" }, { filename: "1-ground.imagestacklayer" }]);
  }
});
