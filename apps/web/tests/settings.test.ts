// What the game keeps between launches: the settings and the shelf's choices
// come back as they were left, a save from another build or a broken one never
// stops the game, and the settings' tabs reach every setting without
// scrolling.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { RemoteButton } from "@fly/contracts";
import { World } from "@fly/world";
import type { Place } from "@fly/world";
import { TV_FRAME } from "../src/display.ts";
import { DEFAULT_SETTINGS, KEPT, WALLPAPER_DELAYS, loadDay, loadLearned, loadSettings, loadShelf, practise, saveDeviceSettings, saveDay, saveSettings, saveShelf } from "../src/settings.ts";
import type { Settings } from "../src/settings.ts";
import { Hands, TOOLS } from "../src/tools/hands.ts";
import { Kit, UiLayer } from "@fly/ui";
import { SettingsScreen } from "../src/ui/shell/settings.ts";
import { blankCanvas } from "./canvas.ts";
import type { ScreenId, Shell } from "../src/ui/screens/types.ts";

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

test("settings come back as they were saved", () => {
  const store = memory();
  const settings: Settings = { flies: 3, restingFlies: 1, followedFly: 2, pixels: "chunkier", wallpaperAfter: 300, wallpaperCamera: "whole", pace: "natural", eyes: "high", eyesInset: "always", nerves: "off", xray: "always", statsPanel: "wallpaper", statsKind: "day", overlaySize: "large", overlayOpacity: "faint", hints: false, rumble: false, stats: true, realWeather: false, place: "lab", wallpaperPlaces: "turns", visit: 3 };
  saveSettings(settings, store);
  assert.deepEqual(loadSettings(store), settings);
});

test("a fresh profile is at home in the picnic, staying home in the screensaver, and a visit chosen is kept until it goes home", () => {
  for (const settings of [DEFAULT_SETTINGS, loadSettings(null), loadSettings(memory()), loadSettings(settingsSaved({ hints: false }))]) {
    assert.equal(settings.visit, -1);
    assert.equal(settings.place, "picnic");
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
  const previous = memory({ "flies.day": JSON.stringify({ ...day, meals: 110 }) });
  assert.deepEqual(loadDay(day.date, previous), { ...day, meals: 0 });
  const broken = memory({ "flies.day": JSON.stringify({ date: "2026-11-16", walked: -4, meals: "3", takeOffs: null, flown: 5, groomed: Infinity }) });
  assert.deepEqual(loadDay("2026-11-16", broken), { date: "2026-11-16", walked: 0, meals: 0, takeOffs: 0, flown: 5, groomed: 0 });
  for (const raw of ["", "{", "[]", "null"]) assert.deepEqual(loadDay("2026-11-16", memory({ "flies.day": raw })).meals, 0, raw);
  assert.equal(loadDay("2026-11-16", null).walked, 0);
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
    const screen = settingsScreen(fakeShell(settings));
    const after = screen.surface.describe().find(({ id }) => id === "wallpaperAfter");
    assert.ok(after?.options && typeof after.value === "number");
    assert.equal(WALLPAPER_DELAYS[after.value].value, settings.wallpaperAfter);
    assert.equal(after.options[after.value], WALLPAPER_DELAYS[after.value].label);
  }
});

test("the shelf keeps the view and the Sky's time of day and weather, and nothing else", () => {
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

test("a time of day and a weather chosen on the Light and Weather tools come back on the Sky", () => {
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
  assert.equal(practise("arrival", learned, practised, store), true, "the first launch's steps are learned as they are done");
  assert.equal(practise("ring", learned, practised, store), false, "once may be an accident");
  assert.deepEqual(loadLearned(store), { learned: { arrival: true }, practised: { ring: 1 } }, "and is remembered on the next launch");
  assert.equal(practise("ring", learned, practised, store), true);
  assert.equal(practise("ring", learned, practised, store), false, "already learned");
  for (const lesson of ["name", "company", "build-place", "build-place"] as const) practise(lesson, learned, practised, store);
  assert.deepEqual(loadLearned(store), { learned: { arrival: true, ring: true, name: true, "build-place": true }, practised: { company: 1 } });
  // A lesson since dropped (including the Watch cue), or a value that isn't a yes or a count, is passed over; what an older build learned stays learned.
  const old = memory({ "flies.learned": JSON.stringify({ arrival: true, watch: true, tools: true, swoop: 1, ring: "yes", company: 0.5, "build-turn": true }) });
  assert.deepEqual(loadLearned(old), { learned: { arrival: true, "build-turn": true }, practised: {} });
  for (const raw of ["", "{", "null", '["arrival"]', "true"]) assert.deepEqual(loadLearned(memory({ "flies.learned": raw })), { learned: {}, practised: {} }, raw);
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

/** A game for the screens to ask things of: it keeps the settings and remembers what it was asked. */
function fakeShell(settings: Settings = { ...DEFAULT_SETTINGS }, weatherOutside = false) {
  const asked: string[] = [];
  const shell = {
    settings,
    maxFlies: 4,
    asked,
    weatherOutside,
    shape: TV_FRAME,
    glyphs: "remote" as const,
    open: (screen: ScreenId) => asked.push(`open ${screen}`),
    back: () => asked.push("back"),
    applySettings: () => asked.push("apply"),
  };
  return shell as typeof shell & Shell;
}
function settingsScreen(shell: Shell) {
  const make = (width: number, height: number) => ({ width, height, getContext: blankCanvas });
  const layer = new UiLayer(make);
  layer.resize(TV_FRAME.design.width, TV_FRAME.design.height, TV_FRAME.design.width, TV_FRAME.design.height);
  const screen = new SettingsScreen(shell, new Kit(layer, make));
  screen.layout(shell.shape);
  screen.enter();
  screen.show();
  screen.surface.showFocus(true);
  for (let i = 0; i < 60; i++) {
    screen.update(1 / 60);
    layer.update(1 / 60);
  }
  return screen;
}
const press = (screen: SettingsScreen, ...buttons: RemoteButton[]) => buttons.forEach((b) => screen.press(b, false));

test("Settings divides the saved choices across Screensaver, Display and Controls", () => {
  for (const weatherOutside of [false, true]) {
    const shell = fakeShell(undefined, weatherOutside);
    const screen = settingsScreen(shell);
    const ids: string[] = [];
    for (const group of ["screensaver", "display", "controls", "about"]) {
      assert.equal(screen.tab, group);
      assert.equal(screen.focusId, `page:${group}`);
      const rows = screen.surface.describe().filter((item) => item.group === group);
      if (group === "about") {
        assert.deepEqual(rows.map(({ id }) => id), ["about"]);
        screen.access({ id: "about", action: "activate" });
        break;
      }
      ids.push(...rows.map(({ id }) => id));
      assert.ok(rows.every((row) => row.kind === "choice" || row.kind === "switch"));
      press(screen, "down");
      assert.equal(screen.focusId, rows[0].id);
      press(screen, "up", "right");
      assert.notEqual(screen.surface.describe().find((item) => item.kind === "tab" && item.selected)?.id, `page:${group}`);
    }
    assert.deepEqual(ids.sort(), Object.keys(DEFAULT_SETTINGS)
      .filter((key) => !["visit", "flies", "restingFlies", "followedFly", "place"].includes(key) && (weatherOutside || key !== "realWeather")).sort());
    press(screen, "back");
    assert.deepEqual(shell.asked, ["open about", "back"]);
  }
});

test("every Settings choice round-trips through storage", () => {
  const shell = fakeShell(undefined, true);
  const screen = settingsScreen(shell);
  for (const tab of ["screensaver", "display", "controls"]) {
    screen.access({ id: `page:${tab}`, action: "activate" });
    for (const row of screen.surface.describe().filter((item) => item.group === tab)) {
      const options = row.kind === "switch" ? 2 : row.options?.length;
      assert.ok(options);
      const seen = new Set<unknown>();
      for (let i = 0; i < options; i++) {
        screen.access(row.kind === "switch" ? { id: row.id, action: "activate" } : { id: row.id, action: "value", value: i });
        const key = row.id as keyof Settings;
        const value = shell.settings[key];
        const store = memory();
        saveSettings(shell.settings, store);
        assert.equal(loadSettings(store)[key], value, `${row.id}: ${i}`);
        seen.add(value);
      }
      assert.equal(seen.size, options, row.id);
    }
  }
});

test("Settings reloads outside changes, and remote steps apply Activity, pixels and Rumble", () => {
  const shell = fakeShell();
  const screen = settingsScreen(shell);
  shell.settings.pixels = "chunky";
  screen.enter();
  const row = (id: string) => {
    const item = screen.surface.describe().find((item) => item.id === id);
    assert.ok(item?.options && typeof item.value === "number");
    return item.options[item.value];
  };
  assert.ok(screen.surface.describe().every(({ id }) => id !== "place"));
  assert.equal(row("pace"), "Lively");
  screen.access({ id: "pace", action: "focus" });
  press(screen, "right");
  assert.equal(shell.settings.pace, "natural");
  assert.equal(row("pace"), "Natural");
  screen.access({ id: "page:display", action: "activate" });
  assert.equal(row("pixels"), "Chunky");
  screen.access({ id: "pixels", action: "focus" });
  press(screen, "right");
  assert.equal(shell.settings.pixels, "chunkier");
  screen.access({ id: "page:controls", action: "activate" });
  screen.access({ id: "rumble", action: "focus" });
  press(screen, "left");
  assert.equal(shell.settings.rumble, false);
  assert.equal(screen.surface.describe().find((item) => item.id === "rumble")?.checked, false);
  press(screen, "right");
  assert.equal(shell.settings.rumble, true);
  assert.equal(screen.surface.describe().find((item) => item.id === "rumble")?.checked, true);
  assert.deepEqual(shell.asked, ["apply", "apply", "apply", "apply"]);
});

test("the roster is managed outside Settings even on hosts with several brains", () => {
  for (const maxFlies of [1, 2, 3, 4]) {
    const shell = fakeShell();
    shell.maxFlies = maxFlies;
    const screen = settingsScreen(shell);
    const row = screen.surface.describe().find(({ id }) => id === "flies");
    assert.equal(row, undefined);
  }
});

test("a kept weather expires exactly six hours after the choice, while a view is kept", () => {
  const store = shelfSaved({ weather: { kind: "rain", at: NOW }, view: { kind: "wide", at: NOW } });
  assert.equal(loadShelf(NOW + 6 * HOUR - 1, store).weather?.kind, "rain");
  assert.deepEqual(loadShelf(NOW + 6 * HOUR, store), { view: { kind: "wide", at: NOW } });
});
