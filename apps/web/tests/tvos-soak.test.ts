import assert from "node:assert/strict";
import { test } from "node:test";
import { driveMs, soakConfig, tableSoakConfig } from "../../../scripts/tvosSoak.ts";
import { NATIVE_MOST } from "../src/brain/create.ts";
import { POSTCARD_ORDER } from "../src/ui/screens/places-model.ts";
import { TIMES } from "../src/scene/light.ts";
import { TOOLS } from "../src/tools/hands.ts";

test("the device soak visits every place, weather and daylight and divides wallpaper time among them", () => {
  const config = soakConfig(60);
  const logs = config.drive.filter((s) => s[0] === "log").map((s) => s[1]);
  // Once round the Sky's weathers (from wherever a launch left them), each at every time of day.
  const weathers = TOOLS.find((t) => t.id === "sky")!.second!.length;
  for (const place of POSTCARD_ORDER) for (let weather = 1; weather <= weathers; weather++) for (const time of TIMES) assert.ok(logs.includes(`${place.id} weather ${weather} ${time}`));
  let wallpaperMs = 0;
  config.drive.forEach((step, i) => {
    if (step[0] === "log" && step[1].endsWith(" wallpaper")) {
      assert.equal(config.drive[i + 1][0], "sleep");
      wallpaperMs += config.drive[i + 1][1] as number;
    }
  });
  // The phases can be fractions of a millisecond: summed, a hair off.
  assert.ok(Math.abs(wallpaperMs - 60 * 60000) < 1, `${wallpaperMs} ms`);
  const waits = config.drive.filter((s) => s[0] === "wait").map((s) => s[1] as Record<string, string>);
  // The first wait marks when the splash lifts.
  assert.deepEqual(waits[0], { ready: "true" });
  assert.deepEqual(waits[1], { screen: "play", brain: "running" });
  assert.ok(waits.some((s) => s.tab === "display" && s.focus === "page:display"));
  assert.ok(waits.some((s) => s.tab === "screensaver" && s.focus === "page:screensaver"));
  assert.ok(waits.some((s) => s.slot === "camera" && s.tool === "view" && s.ringOpen === "false"));
  assert.ok(waits.some((s) => s.screen === "photo"));
  assert.ok(waits.some((s) => s.view === "eyes"));
  assert.ok(waits.some((s) => s.view === "follow"));
  assert.deepEqual(waits.filter((s) => "place" in s), POSTCARD_ORDER.map(({ id }) => ({ screen: "play", place: id, moving: "" })));
  assert.deepEqual(waits.filter((s) => s.screen === "places"), POSTCARD_ORDER.slice(0, -1).map(({ id }) => ({
    screen: "places", placesFocus: `places:${id}`,
  })));
  assert.deepEqual(waits.filter((s) => s.placesFocus === "places:travel"), POSTCARD_ORDER.slice(1).map(({ id }) => ({
    placesDetail: id, placesFocus: "places:travel",
  })));
  assert.equal(waits.filter((s) => s.screen === "play" && s.wallpaper === "true").length, POSTCARD_ORDER.length * 2);
  assert.ok(waits.some((s) => s.screen === "home" && s.focus === "watch"));
  assert.deepEqual(waits.at(-1), { variant: "clock" });
  // Each wallpaper sample stays at its destination, even on a long run.
  assert.equal(waits.filter((s) => s.focus === "wallpaperPlaces").length, 1);
  assert.ok(waits.every((s) => !["pause", "title", "wallpaper", "picture"].includes(s.screen)));
  assert.throws(() => soakConfig(1));
  // Alone, not with everyone.
  assert.ok(new URL(config.url).searchParams.has("alone"));
});

test("the table soak sits the TV at the fakes' table in the room given, and splits its minutes between playing and the wallpaper", () => {
  const config = tableSoakConfig(20, "abcdefghjk", "ws://192.168.1.20:8787/rooms");
  const url = new URL(config.url);
  assert.equal(url.searchParams.get("table"), "abcdefghjk");
  assert.equal(url.searchParams.get("rooms"), "ws://192.168.1.20:8787/rooms");
  const waits = config.drive.filter((s) => s[0] === "wait").map((s) => s[1] as Record<string, string>);
  assert.deepEqual(waits[0], { screen: "play", brain: "running", online: "joined" });
  assert.ok(waits.some((s) => s.slot === "ball" && s.tool === "swoop" && s.ringOpen === "false"));
  assert.ok(waits.some((s) => s.screen === "home" && s.focus === "watch"));
  assert.ok(waits.some((s) => s.screen === "play" && s.wallpaper === "true"));
  // Nothing the starter alone may change: the light, the weather and the place are the fakes'.
  assert.ok(waits.every((s) => !("time" in s) && !("sky" in s) && !("place" in s)));
  const throws = config.drive.filter((s) => s[0] === "press" && s[1] === "Enter").length;
  assert.ok(throws >= 30, `${throws} presses of Select`);
  assert.ok(driveMs(config.drive) >= 20 * 60000 && driveMs(config.drive) < 22 * 60000, `${driveMs(config.drive)} ms`);
  assert.throws(() => tableSoakConfig(1, "abcdefghjk", "wss://x/rooms"));
});

test("--flies sets the roster and waits for it before either soak starts sampling", () => {
  for (const config of [soakConfig(10, 3), tableSoakConfig(10, "abcdefghjk", "ws://192.168.1.20:8787/rooms", 3)]) {
    const setup = config.drive.findIndex((s) => s[0] === "keepFlies");
    assert.ok(setup > 0, "the game is running before setup");
    assert.deepEqual(config.drive[setup], ["keepFlies", 3]);
    assert.deepEqual(config.drive[setup + 1], ["wait", { flies: "3" }, 180_000]);
    assert.ok(config.drive.slice(setup + 2).some((s) => s[0] === "wait" && s[1].screen === "play"));
  }
  assert.ok(soakConfig(10).drive.every((s) => s[0] !== "keepFlies"));
  assert.throws(() => soakConfig(10, NATIVE_MOST + 1));
  assert.throws(() => soakConfig(10, 0));
});
