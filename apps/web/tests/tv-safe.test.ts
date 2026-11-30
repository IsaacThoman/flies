import assert from "node:assert/strict";
import { test } from "node:test";
import { EVERYONE } from "@fly/net";
import { createFly } from "@fly/fly";
import type { UiLayer } from "@fly/ui";
import { PICNIC, World } from "@fly/world";
import { TV_FRAME } from "../src/display.ts";
import { insetLayout } from "../src/eyes/inset.ts";
import { newRecap } from "../src/fly-record.ts";
import { Journal, SMALL, memoryShelf } from "../src/journal/store.ts";
import { LESSON_SMELLS, LESSONS_UNLOCK } from "../src/lessons/catalog.ts";
import type { LessonRun } from "../src/lessons/run.ts";
import { lensLayout } from "../src/nerves/lens.ts";
import { nervesLayout } from "../src/nerves/panel.ts";
import { Notebook } from "../src/notebook/notebook.ts";
import { DEFAULT_SETTINGS, OVERLAY_SIZES } from "../src/settings.ts";
import type { PlaceId } from "../src/places/catalog.ts";
import { statsLayout } from "../src/stats/panel.ts";
import { Builder } from "../src/tools/build.ts";
import { FlyBook } from "../src/ui/fly-book.ts";
import { hudLayout, loadingLayout, safeRect } from "../src/ui/layout.ts";
import type { Rect } from "../src/ui/layout.ts";
import { albumLayout } from "../src/ui/screens/album-model.ts";
import { AlbumScreen } from "../src/ui/screens/album.ts";
import { LessonResultScreen, lessonResultLayout } from "../src/ui/screens/lesson-result.ts";
import { lessonsLayout } from "../src/ui/screens/lessons-model.ts";
import { LessonsScreen } from "../src/ui/screens/lessons.ts";
import { notebookLayout } from "../src/ui/screens/notebook-model.ts";
import { NotebookScreen } from "../src/ui/screens/notebook.ts";
import { PhotoMode } from "../src/ui/screens/photo.ts";
import { placesLayout } from "../src/ui/screens/places-model.ts";
import { PlacesScreen } from "../src/ui/screens/places.ts";
import type { Shell } from "../src/ui/screens/types.ts";
import { VisitScreen } from "../src/ui/screens/visit.ts";
import { AboutScreen } from "../src/ui/shell/about.ts";
import { BuildPalette } from "../src/ui/shell/build.ts";
import { ReturnCard, returnStory } from "../src/ui/shell/return-card.ts";
import { Ring } from "../src/ui/shell/ring.ts";
import { SettingsScreen } from "../src/ui/shell/settings.ts";
import type { KitScreen } from "../src/ui/shell/screen.ts";
import { SoonScreen } from "../src/ui/shell/soon.ts";
import { PlayHud } from "../src/ui/shell/hud.ts";
import { Recorder } from "../src/why/recorder.ts";
import { ReplayView, cardLayout } from "../src/why/replay.ts";
import { blankCanvas } from "./canvas.ts";
import { homeRig, kitRig } from "./shell-rig.ts";
import { outsideSafe, quadOverflows } from "./tv-safe-bounds.ts";

const frame = TV_FRAME;
const safe = safeRect(frame);
const safeLabel = JSON.stringify(safe);
const noop = () => {};
const panelRect = ({ x, y, width: w, height: h }: { x: number; y: number; width: number; height: number }) => ({ x, y, w, h });

test("TV layout rectangles stay in title safe", () => {
  const expected = {
    left: frame.design.width * 80 / 1920, right: frame.design.width * 80 / 1920,
    top: frame.design.height * 60 / 1080, bottom: frame.design.height * 60 / 1080,
  };
  for (const side of ["left", "right", "top", "bottom"] as const) assert.ok(Math.abs(frame.safe[side] - expected[side]) < 1e-9, side);
  const failures: string[] = [];
  const check = (name: string, rect: Rect) => {
    if (outsideSafe(rect, frame)) failures.push(`${name} ${JSON.stringify(rect)}`);
  };
  for (const pointing of [false, true]) {
    const hud = hudLayout(frame, pointing);
    for (const part of ["badge", "home", "hand", "weather", "hint", "handZone", "picture"] as const) check(`HUD ${part}`, hud[part]);
    check("Inside lens", lensLayout(frame, hud));
    check("Why? card", panelRect(cardLayout(frame, hud).rect));
    for (const size of Object.values(OVERLAY_SIZES)) {
      for (const [corner, rect] of Object.entries(insetLayout(frame, hud, size).rects)) check(`eyes ${corner} size ${size}`, panelRect(rect));
      for (const [corner, slots] of Object.entries(nervesLayout(frame, hud, size).rects)) {
        slots.forEach((rect, i) => check(`nerves ${corner} slot ${i} size ${size}`, panelRect(rect)));
      }
      for (const kind of ["brain", "day", "both", "signals"] as const) {
        for (const [corner, slots] of Object.entries(statsLayout(frame, hud, size, kind).rects)) {
          slots.forEach((rect, i) => check(`stats ${kind} ${corner} slot ${i} size ${size}`, panelRect(rect)));
        }
      }
    }
  }
  const loading = loadingLayout(frame);
  check("loading failure", loading.failure);
  check("loading retry", loading.retry);
  const { x, y, size } = loading.wordmark;
  check("loading wordmark", { x, y: y - 0.8 * size, w: 0, h: 1.05 * size });

  const book = notebookLayout(frame);
  check("Notebook", { ...book, h: book.h + book.header });
  check("Album", albumLayout(frame));
  check("Places", placesLayout(frame));
  check("Lessons locked", lessonsLayout(frame, true));
  check("Lessons open", lessonsLayout(frame, false));
  assert.deepEqual(failures, [], `Outside TV title safe ${safeLabel}`);
});

function checkQuads(layer: UiLayer, where: string) {
  const { checked, failures } = quadOverflows(layer.quads.map((q) => ({
    ...q,
    name: q === layer.legacy ? "legacy overlay" : "image" in q
      ? (q.image as { name: string }).name : `${q.constructor.name} in ${q.parent?.constructor.name}`,
  })), frame);
  assert.ok(checked > 0, `${where} should have visible quads`);
  assert.deepEqual(failures, [], `${where} outside TV title safe ${safeLabel}`);
}

function rig() {
  const { kit, layer, step } = kitRig();
  layer.resize(frame.design.width, frame.design.height, 1280, 720);
  const shell = {
    shape: frame, glyphs: "remote", settings: { ...DEFAULT_SETTINGS },
    maxFlies: 3, weatherOutside: true, weatherAttribution: () => null,
    back: noop, applySettings: noop, canPlayOnline: true, here: "picnic",
    lobbyStatus: "open", rooms: [], table: null, knock: null, typing: null,
  } as unknown as Shell;
  const settle = (where: string, update: (dt: number) => unknown, ticks = 120) => {
    step(update, ticks);
    checkQuads(layer, where);
  };
  const start = (screen: KitScreen) => {
    screen.layout(frame);
    screen.show();
    screen.enter();
    settle(screen.id, (dt) => screen.update(dt));
  };
  return { kit, layer, shell, settle, start };
}

test("TV Home tiles and Soon keep their quads inside title safe", () => {
  const { kit, shell, start } = rig();
  const home = homeRig(shell, kit);
  home.labelAll(true);
  home.surface.showFocus(true);
  start(home);
  home.hide();
  const soon = new SoonScreen(shell, kit);
  soon.about("settings-about", "About");
  start(soon);
});

test("TV return card with sleep, an upcoming unlock and today's sightings stays inside title safe", () => {
  const { kit, layer, settle } = rig();
  const context = { place: "picnic", period: "day" } as const;
  const at = new Date(2026, 10, 30, 12);
  const date = "2026-11-30";
  const notebook = new Notebook(null, "fly");
  notebook.watchDay(date, context, at.getTime());
  const card = new ReturnCard(kit, layer.legacy);
  card.layout(hudLayout(frame));
  card.show(returnStory({ ...newRecap(), seconds: 24 * 3600, slept: 11 * 3600 }, notebook.state, date, context));
  assert.match(card.announcement, /Slept 11 h\. In reach\. Jam.*Today’s sightings/);
  settle("Return", (dt) => card.update(dt, true));
});

test("TV Settings pages and About keep their quads inside title safe", () => {
  const { kit, shell, start, settle } = rig();
  const settings = new SettingsScreen(shell, kit);
  start(settings);
  for (const tab of ["display", "controls", "about"]) {
    settings.access({ id: `page:${tab}`, action: "activate" });
    assert.equal(settings.tab, tab);
    settle(`Settings / ${tab}`, (dt) => settings.update(dt));
  }
  settings.hide();
  const about = new AboutScreen(shell, kit);
  start(about);
  about.press("right", false);
  settle("About / acknowledgements", (dt) => about.update(dt));
});

test("TV Fly Book tabs keep their quads inside title safe", () => {
  const { kit, settle } = rig();
  const book = new FlyBook(kit, null, { close: noop, rename: noop, follow: noop, rest: noop, add: noop });
  const update = (dt: number) => book.update(dt, frame, {
    flies: [{ slot: 0, name: "Clover", born: 0, mirrored: false, colour: "#ffd21f", followed: true }],
    home: "Picnic table", maxFlies: 3, today: null, needs: null, met: [], readings: null, links: [],
  });
  book.open(0);
  settle("Fly Book / profile", update);
  for (const tab of ["needs", "today", "memories", "companions"]) {
    assert.equal(book.accessSurface!.access({ id: `fly-book-tab:${tab}`, action: "activate" }), true);
    settle(`Fly Book / ${tab}`, update);
  }
});

test("TV Notebook chapters and entry detail keep their quads inside title safe", () => {
  const { kit, settle } = rig();
  const notebook = new Notebook(null, "seed");
  notebook.grant("meal:sugar", 1, "fly", "picnic");
  const screen = new NotebookScreen(kit, {
    shape: frame, notebook, notebookAlbum: "fly", notebookAlbumChanges: 0, glyphs: "remote",
    notebookFlyName: () => "Clover", notebookPicture: async () => null, openAlbum: noop, back: noop,
  });
  const update = (dt: number) => screen.update(dt);
  screen.enter();
  settle("Notebook / Today", update);
  assert.equal(screen.accessSurface.access({ id: "next:0", action: "activate" }), true);
  settle("Notebook / seal", update);
  screen.closeDetail();
  assert.equal(screen.accessSurface.access({ id: "book:chapters:meals", action: "activate" }), true);
  settle("Notebook / Meals", update);
  assert.equal(screen.accessSurface.access({ id: "book:entry:0", action: "activate" }), true);
  settle("Notebook / entry", update);
});

test("TV Album grid and print keep their quads inside title safe", async () => {
  const { kit, settle } = rig();
  const notebook = new Notebook(null, "seed");
  const journal = await Journal.open(memoryShelf(), "fly", SMALL.budget, notebook);
  const picture = { url: "data:image/jpeg;base64,/9j/", w: 160, h: 90 };
  const print = await journal.add({
    kind: "photo", key: "", label: "", at: 2, place: "picnic", picture,
  });
  assert.ok(print);
  const album = new AlbumScreen(kit, {
    shape: frame, notebook, journal, glyphs: "remote", notebookAlbum: "fly",
    canSavePictures: true, canSharePictures: false, notebookFlyName: () => "Clover", openPhotoMode: noop,
    openNotebookEntry: noop, attachPicture: async () => false, back: noop,
  });
  album.enter();
  settle("Album / grid", (dt) => album.update(dt));
  album.start(print.id);
  settle("Album / print", (dt) => album.update(dt));
});

test("TV Places and its postcard detail keep their quads inside title safe", () => {
  const { kit, settle } = rig();
  const notebook = new Notebook(null, "seed");
  notebook.unlock("kitchen");
  const screen = new PlacesScreen(kit, {
    shape: frame, notebook, glyphs: true, here: "picnic", placesAvailable: true,
    settings: { place: "picnic" as PlaceId }, travelTo: noop, makeHome: noop, takePlaceReveal: () => false, back: noop,
  }, () => new Promise(() => {}));
  screen.enter();
  settle("Places / list", (dt) => screen.update(dt));
  screen.press("right", false);
  screen.press("select", false);
  settle("Places / postcard", (dt) => screen.update(dt));
  screen.closeDetail();
  settle("Places / list again", (dt) => screen.update(dt));
  assert.equal(screen.accessSurface.access({ id: "places:windowsill", action: "activate" }), true);
  settle("Places / sealed postcard", (dt) => screen.update(dt));
});

test("TV Lessons and lesson result keep their quads inside title safe", () => {
  const { kit, shell, start, settle } = rig();
  const notebook = new Notebook(null, "seed");
  const lessons = new LessonsScreen(shell, kit, {
    notebook,
    smellMemory: () => null, metSmells: () => [], lessonReady: () => "ready", startLesson: noop, showToday: noop,
  });
  start(lessons);
  assert.match(lessons.accessBody, /At the kitchen counter/);
  notebook.unlock(LESSONS_UNLOCK);
  settle("Lessons unlocked", (dt) => lessons.update(dt));
  lessons.hide();
  const result = lessonResultLayout(frame);
  assert.equal(outsideSafe({ x: result.x, y: result.a.y, w: result.w, h: result.a.h }, frame), false);
  const lesson = {
    smell: LESSON_SMELLS[0], kind: "sweet", objective: { ended: "done" },
    before: null, after: null, reading: () => null,
  } as unknown as LessonRun;
  start(new LessonResultScreen(shell, kit, { lesson, again: noop }));
});

test("TV Visit listings keep their quads inside title safe", () => {
  const { kit, shell, start } = rig();
  const visitShell = { ...shell, rooms: [{ code: EVERYONE, name: "Everyone", place: "picnic", flies: 2, locked: false, everyone: true }] } satisfies Shell;
  const visit = new VisitScreen(visitShell, kit, () => new Promise(() => {}));
  start(visit);
});

test("TV Photo controls and reticle stay inside title safe", () => {
  const { kit, layer, settle } = rig();
  const photo = new PhotoMode(kit, { zoom: noop, back: noop, snap: noop, album: noop, refused: noop, changed: noop });
  photo.layout(frame);
  photo.enter(false);
  photo.hint("ready");
  const reticle = () => layer.quads.find((q) => "image" in q && (q.image as { name: string }).name === "photo:reticle")!;
  settle("Photo viewfinder", (dt) => photo.update(dt, 0.5, 0, 0));
  assert.equal(reticle().culled, false);
  settle("Photo reticle near the right edge", (dt) => photo.update(dt, 0.5, 0.93, 0));
  assert.equal(reticle().culled, true);
});

test("TV Play HUD and tool ring keep their quads inside title safe", () => {
  const { kit, settle } = rig();
  const hud = new PlayHud(kit);
  hud.layout(hudLayout(frame, true), frame.design.width, frame.design.height, frame.safe);
  hud.pointing(true);
  hud.showWeather("weather-rain");
  hud.showVisit("picnic", 3);
  hud.hint("key-tab");
  hud.hold([{ id: "sugar", icon: "food-sugar", label: "Sugar" }], 0);
  settle("Play HUD", (dt) => hud.update(dt, { colour: "#ffd21f", name: "Clover", activity: "resting", needs: [], companions: [] }), 48);
  const ring = new Ring(kit);
  ring.layout(frame);
  ring.open(frame.design.width / 2, frame.design.height / 2, 0, false, true);
  settle("Play tool ring", (dt) => ring.update(dt));
});

test("TV Build palette keeps its quads inside title safe", () => {
  const { kit, settle } = rig();
  const builder = new Builder(new World(PICNIC), {}, noop);
  builder.enter("picnic", PICNIC);
  const palette = new BuildPalette(kit);
  palette.layout(frame, false);
  const notebook = new Notebook(null, "seed");
  builder.isUnlocked = (id) => notebook.isUnlocked(id);
  palette.offer(builder);
  palette.updateBlueprintSeal(notebook);
  assert.match(palette.surface.widgets.get("group-blueprints")?.semantic?.description ?? "", /A metre on foot/);
  palette.show();
  settle("Build palette", (dt) => palette.update(dt, false, builder, false, false));
});

test("TV Why? replay keeps its quads inside title safe", (t) => {
  const document = Object.getOwnPropertyDescriptor(globalThis, "document");
  Object.defineProperty(globalThis, "document", {
    configurable: true, value: { createElement: () => ({ width: 300, height: 150, getContext: blankCanvas }) },
  });
  t.after(() => {
    if (document) Object.defineProperty(globalThis, "document", document);
    else Reflect.deleteProperty(globalThis, "document");
  });
  const { layer, settle } = rig();
  const view = new ReplayView(createFly().nerves, layer);
  view.layout(frame, hudLayout(frame));
  view.open(new Recorder());
  settle("Why?", (dt) => view.update(dt, true));
});
