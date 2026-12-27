// Old saves still load. Only the choices on the plate can change them in play.

import assert from "node:assert/strict";
import { test } from "node:test";
import { World } from "@fly/world";
import type { Place } from "@fly/world";
import { TV_FRAME } from "../src/display.ts";
import { DEFAULT_SETTINGS, KEPT, WALLPAPER_DELAYS, browserStorage, flySlotKey, freshDay, loadDay, loadLearned, loadSettings, loadShelf, practise, saveDeviceSettings, saveDay, saveSettings, saveShelf, storage } from "../src/settings.ts";
import type { Settings } from "../src/settings.ts";
import { SAVE_EVERY, Tally } from "../src/stats/tally.ts";
import { Hands, TOOLS } from "../src/tools/hands.ts";
import { screenRig } from "./shell-rig.ts";

/** localStorage, in memory. */
function memory(saved: Record<string, string> = {}) {
  return {
    saved,
    getItem: (key: string) => saved[key] ?? null,
    setItem: (key: string, value: string) => {
      saved[key] = value;
    },
  };
}
const settingsSaved = (value: unknown) => memory({ "flies.settings": typeof value === "string" ? value : JSON.stringify(value) });
const shelfSaved = (value: unknown) => memory({ "flies.shelf": typeof value === "string" ? value : JSON.stringify(value) });

const HOUR = 3_600_000;
const NOW = Date.UTC(2026, 10, 16, 20);

test("Apple hosts keep their local slot with or without the save bridge", (t) => {
  const host = globalThis as Record<string, unknown>;
  for (const key of ["localStorage", "location", "__native", "__fliesSave"]) {
    const original = Object.getOwnPropertyDescriptor(host, key);
    t.after(() => {
      if (original) Object.defineProperty(host, key, original);
      else Reflect.deleteProperty(host, key);
    });
  }
  const local = memory();
  Object.defineProperty(host, "localStorage", { value: local, configurable: true });
  for (const protocol of ["fly:", "https:"]) {
    host.location = { protocol };
    for (const native of [true, false]) for (const bridge of [true, false]) {
      host.__native = native ? {} : undefined;
      host.__fliesSave = bridge ? () => {} : undefined;
      const store = storage()!;
      store.setItem(flySlotKey(0), "fly");
      store.setItem("flies.day", "day");
      store.setItem("flies.settings", "settings");
      const prefix = native || bridge || protocol === "fly:" ? "flies." : "flies.web.";
      assert.deepEqual(local.saved, { [prefix + "fly.0"]: "fly", [prefix + "day"]: "day", "flies.settings": "settings" });
      delete local.saved[prefix + "fly.0"];
      delete local.saved[prefix + "day"];
    }
  }
});

test("settings come back as they were saved", () => {
  const store = memory();
  const settings: Settings = { flies: 3, restingFlies: 1, followedFly: 2, pixels: "chunkier", wallpaperAfter: 300, wallpaperCamera: "whole", pace: "natural", eyes: "high", eyesInset: "always", nerves: "off", xray: "always", statsPanel: "wallpaper", statsKind: "day", overlaySize: "large", overlayOpacity: "faint", hints: false, rumble: false, stats: true, realWeather: false, place: "lab", wallpaperPlaces: "turns", visit: 3 };
  saveSettings(settings, store);
  assert.deepEqual(loadSettings(store), settings);
});

test("a fresh profile starts at the Lab bench with one fly, and a room visit persists until ended", () => {
  for (const settings of [DEFAULT_SETTINGS, loadSettings(null), loadSettings(memory()), loadSettings(settingsSaved({ hints: false }))]) {
    assert.equal(settings.visit, -1);
    assert.equal(settings.place, "lab");
    assert.equal(settings.flies, 1);
    assert.equal(settings.wallpaperPlaces, "home");
  }
  const store = memory();
  saveSettings({ ...DEFAULT_SETTINGS, visit: 0 }, store);
  assert.equal(loadSettings(store).visit, 0, "visiting Everyone");
  saveSettings({ ...DEFAULT_SETTINGS, visit: -1 }, store);
  assert.equal(loadSettings(store).visit, -1, "home again");
});

test("a save from before the fly had a home is at home where it was last, still going round the places in the screensaver", () => {
  // Online by default then, and each in turn: neither was a choice of the player's, but the screensaver's going round is kept.
  const before = loadSettings(settingsSaved({ ...DEFAULT_SETTINGS, place: "turns", scene: "lab", joinOthers: true, wallpaperPlaces: undefined, visit: undefined }));
  assert.deepEqual(before, { ...DEFAULT_SETTINGS, place: "lab", wallpaperPlaces: "turns", visit: -1 });
  // Disconnected then: at home, as everyone now is.
  assert.equal(loadSettings(settingsSaved({ place: "turns", scene: "greenhouse", joinOthers: false })).visit, -1);
  // A place it lived in, chosen: its home, and the screensaver stays there.
  assert.deepEqual(loadSettings(settingsSaved({ place: "windowsill", scene: "lab", joinOthers: true })), { ...DEFAULT_SETTINGS, place: "windowsill" });
  // Each in turn somewhere gone: home is the first place.
  assert.deepEqual(loadSettings(settingsSaved({ place: "turns", scene: "moon" })), { ...DEFAULT_SETTINGS, wallpaperPlaces: "turns" });
  // Saved since: what it says.
  assert.equal(loadSettings(settingsSaved({ place: "kitchen", wallpaperPlaces: "home" })).wallpaperPlaces, "home");
});

test("rumble starts on, including saves without the setting or with an invalid value", () => {
  assert.equal(DEFAULT_SETTINGS.rumble, true);
  assert.equal(loadSettings(null).rumble, true);
  assert.equal(loadSettings(settingsSaved({ hints: false, effects: 0 })).rumble, true);
  for (const rumble of [null, 0, 1, "off"]) assert.equal(loadSettings(settingsSaved({ rumble })).rumble, true);
});

test("Play and Watch start with clear frames, and the old defaults migrate once", () => {
  for (const key of ["eyesInset", "nerves", "statsPanel", "xray"] as const) assert.equal(DEFAULT_SETTINGS[key], "off");
  assert.equal(DEFAULT_SETTINGS.wallpaperAfter, 120);
  const legacy = settingsSaved({ eyesInset: "always", nerves: "wallpaper", wallpaperAfter: 30, stats: true });
  assert.deepEqual(loadSettings(legacy), { ...DEFAULT_SETTINGS, stats: true });

  const custom = { ...DEFAULT_SETTINGS, eyesInset: "wallpaper", nerves: "always", wallpaperAfter: 60 } as const;
  assert.deepEqual(loadSettings(settingsSaved(custom)), custom);
  const restored = { ...DEFAULT_SETTINGS, eyesInset: "always", nerves: "wallpaper", wallpaperAfter: 30 } as const;
  saveDeviceSettings(restored, legacy);
  assert.deepEqual(loadSettings(legacy), restored);
});

test("the fly's day comes back on the same day, and starts again from nothing on another; a broken count is nothing", () => {
  const store = memory();
  const day = { date: "2026-11-16", walked: 412.5, meals: 3, takeOffs: 7, flown: 12.25, groomed: 80 };
  saveDay(day, store);
  assert.deepEqual(loadDay("2026-11-16", store), day);
  assert.deepEqual(loadDay("2026-11-17", store), { date: "2026-11-17", walked: 0, meals: 0, takeOffs: 0, flown: 0, groomed: 0 });
  const broken = memory({ "flies.day": JSON.stringify({ date: "2026-11-16", walked: -4, meals: "3", takeOffs: null, flown: 5, groomed: Infinity }) });
  assert.deepEqual(loadDay("2026-11-16", broken), { date: "2026-11-16", walked: 0, meals: 0, takeOffs: 0, flown: 5, groomed: 0 });
  for (const raw of ["", "{", "[]", "null"]) assert.deepEqual(loadDay("2026-11-16", memory({ "flies.day": raw })).meals, 0, raw);
  assert.equal(loadDay("2026-11-16", null).walked, 0);
});

test("a browser keeps each fly's day on arrival even if a tab on the old build saves on its way out", () => {
  const local = memory(), store = browserStorage(local);
  const date = "2026-11-16";
  for (const slot of [0, 1, 2, 3]) {
    const key = slot ? "day." + slot : "day";
    const day = { ...freshDay(date), meals: slot + 1 };
    saveDay(day, local, slot, "June");
    const old = local.getItem("flies." + key);
    assert.deepEqual(loadDay(date, store, slot, "June"), day);
    assert.equal(local.getItem("flies.web." + key), old);
    saveDay(freshDay(date), local, slot, "June");
    assert.deepEqual(loadDay(date, browserStorage(local), slot, "June"), day);
    saveDay({ ...day, walked: 3 }, store, slot, "June");
    assert.equal(loadDay(date, local, slot, "June").walked, 0);
  }
});

test("an older day without a fly ID belongs to the fly that took it over", () => {
  const day = { ...freshDay("2026-11-16"), meals: 2 };
  const local = memory({ "flies.day": JSON.stringify(day) });
  const store = browserStorage(local);
  assert.deepEqual(loadDay(day.date, store, 0, "June"), day);
  assert.deepEqual(loadDay(day.date, store, 0, "Fig"), freshDay(day.date));
  assert.equal(local.getItem("flies.day"), JSON.stringify(day));
});

test("a browser that cannot read the day's totals cannot overwrite them", () => {
  const day = { ...freshDay("2026-11-16"), meals: 2 };
  const local = memory(), store = browserStorage(local);
  saveDay(day, store, 0, "June");
  const get = local.getItem;
  local.getItem = () => { throw Error("blocked"); };
  assert.deepEqual(loadDay(day.date, store, 0, "June"), freshDay(day.date));
  saveDay(freshDay(day.date), store, 0, "June");
  local.getItem = get;
  assert.deepEqual(loadDay(day.date, store, 0, "June"), day);
});

test("two browser tallies can save in either order without rolling back today's counts or counting twice", () => {
  const local = memory();
  const noon = new Date(2026, 10, 16, 12).getTime();
  const date = "2026-11-16";
  function open() {
    const store = browserStorage(local);
    return new Tally(freshDay(date), noon, date => loadDay(date, store, 0, "June"), day => saveDay(day, store, 0, "June"));
  }
  const fed = open(), stale = open();
  const meal = { ...freshDay(date), meals: 2, walked: 4.5, groomed: 1 };
  fed.update(meal, noon, SAVE_EVERY);
  stale.update({ ...freshDay(date), walked: 2, takeOffs: 1, flown: 0.5 }, noon, 1);
  stale.save();
  const both = { ...meal, takeOffs: 1, flown: 0.5 };
  assert.deepEqual(stale.day, both);
  assert.deepEqual(open().day, both);
  fed.update({ ...meal, meals: 3 }, noon, SAVE_EVERY);
  assert.deepEqual(open().day, { ...both, meals: 3 });

  const store = browserStorage(local);
  saveDay({ ...freshDay(date), walked: 1 }, store, 0, "Fig");
  assert.deepEqual(loadDay(date, store, 0, "Fig"), { ...freshDay(date), walked: 1 });
  const tomorrow = freshDay("2026-11-17");
  saveDay(tomorrow, store, 0, "Fig");
  assert.deepEqual(loadDay(tomorrow.date, store, 0, "Fig"), tomorrow);
});

test("a save from an older build keeps what it has and takes today's defaults for the rest", () => {
  // From before there were places, the corner picture or the wallpaper's camera, with settings since dropped.
  const loaded = loadSettings(settingsSaved({ effects: 2, ambience: 9, pixels: "chunky", wallpaperAfter: 120, eyes: "off", hints: false, stats: false, fov: 60 }));
  assert.deepEqual(loaded, { ...DEFAULT_SETTINGS, pixels: "chunky", wallpaperAfter: 120, eyes: "off", hints: false });
  for (const key of ["effects", "ambience", "fov"]) assert.ok(!(key in loaded), `${key} is ignored`);
  // A place that has gone, where it was or where it lived: each falls back alone, and the rest is kept.
  for (const gone of ["garden", "bar"]) assert.deepEqual(loadSettings(settingsSaved({ place: gone, scene: gone, hints: false })), { ...DEFAULT_SETTINGS, hints: false }, gone);
});

test("a broken save, or none, is the defaults; nothing throws", () => {
  for (const raw of ["", "{", "null", "42", '"settings"', "[1,2]", "true"]) assert.deepEqual(loadSettings(settingsSaved(raw)), DEFAULT_SETTINGS, raw);
  assert.deepEqual(loadSettings(memory()), DEFAULT_SETTINGS);
  assert.deepEqual(loadSettings(null), DEFAULT_SETTINGS);
  const blocked = {
    getItem(): string {
      throw new Error("blocked");
    },
    setItem() {
      throw new Error("full");
    },
  };
  assert.deepEqual(loadSettings(blocked), DEFAULT_SETTINGS);
  assert.doesNotThrow(() => saveSettings(DEFAULT_SETTINGS, blocked));
  assert.doesNotThrow(() => saveShelf({ view: { kind: "wide", at: NOW } }, blocked));
  assert.deepEqual(loadShelf(NOW, blocked), {});
});

test("each setting keeps only a value the game can use", () => {
  const bad: Record<keyof Settings, unknown[]> = {
    flies: [0, 5, 1.5, "2", null],
    restingFlies: [-1, 16, 0.5, "2", null],
    followedFly: [-1, 4, 0.5, "2", null],
    rumble: [0, 1, "off", null],
    pixels: ["huge", "toString", "__proto__", 2],
    wallpaperAfter: [-30, "60"],
    wallpaperCamera: ["drone", 0],
    pace: ["sleepy", "toString", 1],
    eyes: ["medium", false],
    eyesInset: ["sometimes", "corner"],
    nerves: ["glowing", 1],
    xray: ["on", true],
    statsPanel: ["on", true, 1],
    statsKind: ["all", "everything", 0],
    overlaySize: ["huge", 1.3, "toString"],
    overlayOpacity: ["clear", 0.5, "__proto__"],
    hints: ["yes", 1],
    stats: [0, "on"],
    realWeather: ["off", 0],
    place: ["moon", 3, null],
    wallpaperPlaces: ["moon", "turn", 1, true],
    visit: [-2, 8, 1.5, "0", null],
  };
  for (const [key, values] of Object.entries(bad)) {
    for (const value of values) assert.deepEqual(loadSettings(settingsSaved({ [key]: value })), DEFAULT_SETTINGS, `${key}: ${JSON.stringify(value)}`);
  }
});

test("a saved wallpaper delay outside the menu's choices falls back to the default and shows that value", () => {
  for (const wallpaperAfter of [2, 45, 90, 600]) {
    const settings = loadSettings(settingsSaved({ wallpaperAfter }));
    assert.equal(settings.wallpaperAfter, DEFAULT_SETTINGS.wallpaperAfter);
    const screen = screenRig(TV_FRAME, { settings }).shelf();
    const after = screen.accessItems().find(({ id }) => id === "delay");
    assert.ok(after?.options && typeof after.value === "number");
    assert.equal(WALLPAPER_DELAYS[after.value].value, settings.wallpaperAfter);
    assert.equal(after.options[after.value], WALLPAPER_DELAYS[after.value].label);
  }
});

test("the legacy save format keeps only the view, light and weather dials", () => {
  assert.deepEqual(Object.keys(KEPT).sort(), ["light", "view", "weather"]);
  const store = memory();
  saveShelf({ view: { kind: "wide", at: NOW - HOUR }, light: { kind: "dusk", at: NOW - HOUR }, weather: { kind: "rain", at: NOW - HOUR } }, store);
  assert.deepEqual(loadShelf(NOW, store), { view: { kind: "wide", at: NOW - HOUR }, light: { kind: "dusk", at: NOW - HOUR }, weather: { kind: "rain", at: NOW - HOUR } });
  // The tools that act on the fly start fresh, whatever was saved for them.
  assert.deepEqual(loadShelf(NOW, shelfSaved({ feed: { kind: "water", at: NOW }, blow: { kind: "strong", at: NOW }, tool: 3 })), {});
});

test("a time of day or a weather is kept a few hours, then a launch follows the clock again; a view is kept", () => {
  const saved = (at: number) => shelfSaved({ view: { kind: "above", at }, light: { kind: "night", at }, weather: { kind: "mist", at } });
  assert.deepEqual(Object.keys(loadShelf(NOW, saved(NOW - 5 * HOUR))).sort(), ["light", "view", "weather"]);
  assert.deepEqual(Object.keys(loadShelf(NOW, saved(NOW - 7 * HOUR))), ["view"]);
  assert.deepEqual(Object.keys(loadShelf(NOW, saved(NOW - 400 * 24 * HOUR))), ["view"]);
});

test("a launch never opens through the fly's eyes", () => {
  assert.deepEqual(loadShelf(NOW, shelfSaved({ view: { kind: "eyes", at: NOW } })), {});
});

test("a kind or a tool the shelf no longer has is passed over, as is anything malformed", () => {
  const loaded = loadShelf(
    NOW,
    shelfSaved({
      view: { kind: "telescope", at: NOW },
      light: { kind: "dusk" },
      weather: ["rain", NOW],
      lamp: { kind: "on", at: NOW },
    }),
  );
  assert.deepEqual(loaded, {});
  for (const raw of ["", "}", "null", "[]", "7"]) assert.deepEqual(loadShelf(NOW, shelfSaved(raw)), {}, raw);
  assert.deepEqual(loadShelf(NOW, shelfSaved({ light: null, weather: { kind: 4, at: NOW }, view: { kind: "wide", at: "yesterday" } })), {});
});

test("older Light and Weather saves still decode by dial id", () => {
  // As the shelf saved them before the Sky had both: by the tools' names, which are the Sky's dials' now.
  const kept = loadShelf(NOW, shelfSaved({ light: { kind: "golden", at: NOW - HOUR }, weather: { kind: "snow", at: NOW - HOUR }, view: { kind: "above", at: NOW - HOUR } }));
  const hands = new Hands(new World(bare), kept);
  assert.equal(hands.timeOfDay, "golden");
  assert.equal(hands.weather, "snow");
  assert.equal(hands.view, "above");
  hands.chooseTool(TOOLS.findIndex((t) => t.id === "sky"));
  assert.deepEqual([hands.labelOf(0), hands.labelOf(1)], ["Golden hour", "Snow"]);
});

test("what the hints have taught comes back, of the lessons this build has, a button's hint at its second use", () => {
  const store = memory();
  const { learned, practised } = loadLearned(store);
  assert.equal(practise("ring", learned, practised, store), false, "once may be an accident");
  assert.deepEqual(loadLearned(store), { learned: {}, practised: { ring: 1 } }, "and is remembered on the next launch");
  assert.equal(practise("ring", learned, practised, store), true);
  assert.equal(practise("ring", learned, practised, store), false, "already learned");
  practise("company", learned, practised, store);
  assert.deepEqual(loadLearned(store), { learned: { ring: true }, practised: { company: 1 } });
  // A lesson since dropped, or a value that isn't a yes or a count, is passed over; what an older build learned stays learned.
  const old = memory({ "flies.learned": JSON.stringify({ arrival: true, watch: true, tools: true, swoop: 1, ring: "yes", company: true }) });
  assert.deepEqual(loadLearned(old), { learned: { company: true }, practised: {} });
  for (const raw of ["", "{", "null", '["ring"]', "true"]) assert.deepEqual(loadLearned(memory({ "flies.learned": raw })), { learned: {}, practised: {} }, raw);
  assert.deepEqual(loadLearned(null), { learned: {}, practised: {} });
});

const bare: Place = { floor: { kind: "rect", hx: 500, hz: 500 }, solids: [], patches: [], start: { x: 0, z: 0, yaw: 0 }, ceiling: 300 };
const kindOf = (hands: Hands, tool: string) => {
  // A tool's first dial.
  const i = TOOLS.findIndex((t) => t.id === tool);
  return TOOLS[i].variants[hands.variants[i]].id;
};

test("the hands start on Feed with what was kept, by id, and on each tool's first kind otherwise", () => {
  const fresh = new Hands(new World(bare));
  const hands = new Hands(new World(bare), { view: { kind: "table" }, light: { kind: "golden" }, weather: { kind: "overcast" } });
  assert.equal(hands.current.id, "feed");
  assert.equal(hands.variant.id, "sugar");
  assert.equal(hands.view, "table");
  assert.equal(hands.timeOfDay, "golden");
  assert.equal(hands.weather, "overcast");
  for (const tool of ["feed", "blow", "place"]) assert.equal(kindOf(hands, tool), kindOf(fresh, tool));
  // A kind it doesn't have leaves the tool as it starts.
  const odd = new Hands(new World(bare), { view: { kind: "telescope" }, light: { kind: "Dusk" } });
  assert.equal(odd.view, "follow");
  assert.equal(odd.timeOfDay, "clock");
});

test("the weather kept is Now by its id, whether Now was the real weather outside or the forecast", () => {
  // Kept while it said "Outside": a launch comes back to Now, real again if the Apple TV can tell it.
  const hands = new Hands(new World(bare), { weather: { kind: "now" }, light: { kind: "clock" } });
  assert.equal(hands.weather, "now");
  assert.equal(hands.timeOfDay, "clock");
  hands.tool = TOOLS.findIndex((t) => t.id === "sky");
  assert.deepEqual([hands.labelOf(0), hands.labelOf(1)], ["Now", "Now"]);
  hands.outside = true;
  assert.deepEqual([hands.labelOf(0), hands.labelOf(1)], ["Now", "Outside"], "only the weather's Now is the weather outside");
  assert.equal(hands.variantOf(1).id, "now", "what is kept is the kind, not what it is called");
});

test("every editable plate setting round-trips through storage without changing a saved place or roster", () => {
  const store = memory();
  const settings = { ...DEFAULT_SETTINGS, place: "windowsill", flies: 3, followedFly: 1, pace: "natural" } satisfies Settings;
  saveSettings(settings, store);
  const { shelf } = screenRig(TV_FRAME, {
    settings, here: settings.place, weatherOutside: true, applySettings: () => saveSettings(settings, store),
  });
  const screen = shelf("tv");
  const rows = screen.accessItems().filter(({ kind }) => kind === "choice" || kind === "switch");
  assert.deepEqual(rows.map(({ id }) => id), ["pace", "delay", "weather"]);
  for (const row of rows) {
    const values = row.id === "pace" ? ["lively", "natural"] : row.id === "delay" ? WALLPAPER_DELAYS.map((d) => d.value) : [true, false];
    const key = row.id === "pace" ? "pace" : row.id === "delay" ? "wallpaperAfter" : "realWeather";
    if (row.kind === "choice") assert.equal(row.options?.length, values.length);
    for (const [i, value] of values.entries()) {
      assert.ok(screen.access(row.kind === "switch" ? { id: row.id, action: "activate" } : { id: row.id, action: "value", value: i }));
      assert.equal(settings[key], value);
      assert.deepEqual(loadSettings(store), settings, row.id + " " + value);
    }
  }
});

test("opening the plate again reloads outside changes without saving or exposing retired settings", () => {
  const settings = { ...DEFAULT_SETTINGS };
  let saves = 0;
  const screen = screenRig(TV_FRAME, { settings, weatherOutside: true, maxFlies: 4, applySettings: () => saves++ }).shelf("tv");
  screen.hide();
  Object.assign(settings, { pace: "natural", wallpaperAfter: 15, realWeather: false });
  screen.show();
  screen.enter();
  const rows = screen.accessItems();
  const item = (id: string) => rows.find((row) => row.id === id);
  assert.equal(item("pace")?.value, 1);
  assert.equal(item("delay")?.value, 0);
  assert.equal(item("weather")?.checked, false);
  for (const id of ["flies", "stats", "hints", "eyesInset", "xray", "wallpaperPlaces"]) {
    assert.equal(item(id), undefined);
    assert.equal(screen.access({ id, action: "activate" }), false);
  }
  assert.equal(saves, 0);
});

test("a chosen hour survives relaunch until six hours pass, including midnight and the return to Now", () => {
  const store = memory();
  const saved = (now: number) => loadShelf(now, store).light?.hours ?? null;
  const screen = screenRig().shelf("full", {
    getLight: () => saved(NOW),
    setLight: (hours) => saveShelf({ light: { kind: "clock", at: NOW, hours } }, store),
  });
  for (let hour = 0; hour < 24; hour++) {
    screen.access({ id: "light", action: "value", value: hour });
    assert.equal(saved(NOW + 6 * HOUR - 1), hour);
    assert.equal(saved(NOW + 6 * HOUR), null);
  }
  screen.access({ id: "light", action: "activate" });
  assert.equal(saved(NOW), null);
  for (const hours of [null, "12", -1, 24, true]) {
    const light = loadShelf(NOW, shelfSaved({ light: { kind: "clock", at: NOW, hours } })).light;
    assert.deepEqual(light, { kind: "clock", at: NOW });
  }
  assert.deepEqual(loadShelf(NOW, shelfSaved({ light: { kind: "golden", at: NOW, hours: 12 } })).light, { kind: "golden", at: NOW });
});

test("a kept weather expires exactly six hours after the choice, while a view is kept", () => {
  const store = shelfSaved({ weather: { kind: "rain", at: NOW }, view: { kind: "wide", at: NOW } });
  assert.equal(loadShelf(NOW + 6 * HOUR - 1, store).weather?.kind, "rain");
  assert.deepEqual(loadShelf(NOW + 6 * HOUR, store), { view: { kind: "wide", at: NOW } });
});
