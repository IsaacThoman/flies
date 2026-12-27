import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { STOPS, availablePlaces } from "../apps/web/src/instrument.ts";
import { TRAY_TOOLS } from "../apps/web/src/tools/hands.ts";
import { storeShots } from "./storeShots.ts";

test("the store set covers the shipping layouts, depths, tools and worlds", () => {
  const all = storeShots();
  const formats = [
    ["iphone-6.9", "full", 1320, 2868, 3],
    ["ipad-13", "full", 2752, 2064, 2],
    ["tv-1080", "tv", 1920, 1080, 1],
    ["tv-4k", "tv", 3840, 2160, 1],
  ] as const;
  assert.deepEqual(new Set(all.map(entry => entry.device.id)), new Set(formats.map(([id]) => id)));
  assert.equal(new Set(all.map(entry => entry.name)).size, all.length);
  for (const [id, edition, width, height, scale] of formats) {
    const set = storeShots(id);
    assert.ok(set.length > 0 && set.length <= 10);
    for (const { device, shot } of set) {
      assert.deepEqual([device.width, device.height, device.scale], [width, height, scale]);
      assert.equal(shot.edition, edition);
      assert.ok(Number.isInteger(shot.hours) && shot.hours >= 0 && shot.hours < 24);
      assert.ok(shot.depth >= 0 && shot.depth <= STOPS.length - 1);
      if (edition === "tv") {
        assert.notEqual(shot.place, "restaurant");
        assert.ok(Number.isInteger(shot.depth));
      }
    }
    const worlds = edition === "tv" ? ["lab", "picnic", "windowsill"] : ["lab", "picnic", "windowsill", "restaurant"];
    assert.deepEqual(availablePlaces(edition).slice(0, worlds.length), worlds);
    assert.deepEqual([...new Set(set.map(({ shot }) => shot.place))], worlds);
    assert.deepEqual(new Set(set.map(({ shot }) => shot.tool).filter(Boolean)), new Set(TRAY_TOOLS.map(key => key.id)));
    assert.deepEqual(new Set(set.map(({ shot }) => Math.floor(shot.depth))), new Set(STOPS.keys()));
    for (const stop of ["Inside", "Focus", "Eyes"]) {
      const story = set.find(({ shot }) => shot.story.endsWith("-" + stop.toLowerCase()));
      assert.ok(story);
      assert.equal(STOPS[story.shot.depth], stop);
    }
    assert.equal(set.find(({ shot }) => shot.story.endsWith("-rewind"))?.shot.tool, "ball");
  }
});

test("each set opens at the same Fly stop and with the same tool as a new session", () => {
  for (const id of ["iphone-6.9", "ipad-13", "tv-1080", "tv-4k", "web"]) {
    const [{ shot }] = storeShots(id);
    assert.deepEqual([shot.place, STOPS[shot.depth], shot.tool], ["lab", "Fly", "sugar"]);
  }
});

test("only an explicit web selection includes the lab-only free edition", () => {
  const web = storeShots("web");
  assert.deepEqual(availablePlaces("web"), ["lab"]);
  assert.ok(web.every(({ shot }) => shot.edition === "web" && shot.place === "lab"));
  assert.deepEqual(storeShots("tv-1080/04").map(entry => entry.name), ["tv-1080/04-rewind"]);
  assert.throws(() => storeShots("ipad-13/99"), /No store captures match/);
});

test("the listing separates paid storefront settings from copy and describes the live instrument", () => {
  const listing = readFileSync(new URL("../docs/store-listing.md", import.meta.url), "utf8");
  const field = (title: string) => listing.split(`## ${title}\n\n`)[1]?.split("\n\n## ")[0].trim();
  const copy = ["Name", "Subtitle", "Promotional text", "Description", "Keywords", "What's new", "App Review notes"].map(field).join("\n");
  assert.doesNotMatch(copy, /\$\d|<[^>]+>|\b(?:online|multiplayer|rooms?|badges?|carousel|swoop|X-ray)\b/i);
  assert.match(field("Price and availability"), /\$0\.99/);
  assert.match(field("Price and availability"), /iPhone and iPad \| Lab bench, Garden table, Windowsill and Café table \|/);
  assert.match(field("Price and availability"), /Apple TV \| Lab bench, Garden table and Windowsill \|/);
  assert.match(field("Price and availability"), /Free web edition \| Lab bench \|/);
  assert.doesNotMatch(listing, /picnic|greenhouse|kitchen|restaurant/i);
  assert.ok(Buffer.byteLength(field("Keywords")) <= 100);
  assert.ok(Buffer.byteLength(field("App Review notes")) <= 4000);
  for (const term of ["silent", "simulated", "FlyEM", "CC BY 4.0", "166,700", "Inside", "Focus", "Eyes", "Trace", "Rewind"]) {
    assert.ok(field("Description").includes(term), term);
  }
});
