import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { Card, Dialog, Group, Sprite } from "@fly/ui";
import { EVERYONE } from "@fly/net";
import { createFly } from "@fly/fly";
import type { Quad } from "@fly/ui";
import { PICNIC, World } from "@fly/world";
import { TV_FRAME, frameFor } from "../src/display.ts";
import { insetLayout } from "../src/eyes/inset.ts";
import { Journal, SMALL, memoryShelf } from "../src/journal/store.ts";
import { newRecap } from "../src/fly-record.ts";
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
import { hudLayout, loadingLayout, phoneLayout, safeRect } from "../src/ui/layout.ts";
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
import { Ring } from "../src/ui/shell/ring.ts";
import { SettingsScreen } from "../src/ui/shell/settings.ts";
import type { KitScreen } from "../src/ui/shell/screen.ts";
import { SoonScreen } from "../src/ui/shell/soon.ts";
import { PlayHud } from "../src/ui/shell/hud.ts";
import { Recorder } from "../src/why/recorder.ts";
import { ReplayView, cardLayout } from "../src/why/replay.ts";
import { blankCanvas, measuredCanvas } from "./canvas.ts";
import { homeRig, kitRig } from "./shell-rig.ts";
import { outsideSafe } from "./tv-safe-bounds.ts";
import { SHAPES } from "./shapes.ts";
import { nunitoWidth } from "./layout-font.ts";
import { auditLayout } from "./kit-layout-audit.ts";
import { NotebookDetail } from "../src/ui/screens/notebook-detail.ts";
import { SyncScreen } from "../src/ui/screens/sync.ts";
import { NameCard } from "../src/ui/shell/name-card.ts";
import { ReturnCard, returnStory } from "../src/ui/shell/return-card.ts";
import { STRINGS } from "../src/ui/strings.ts";

const safe = safeRect(TV_FRAME);
const safeLabel = JSON.stringify(safe);
const noop = () => {};
const typing = { active: null, value: "", caret: 0, begin: noop, end: noop, take: () => null };
const today = { place: "picnic", period: "day", meals: true } as const;
const panelRect = ({ x, y, width: w, height: h }: { x: number; y: number; width: number; height: number }) => ({ x, y, w, h });

test("TV layout rectangles stay in title safe", () => {
  const frame = TV_FRAME;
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

const longestName = "Montgomery Chrysanthemum";

const profiles = [
  ["TV 1920×1080", TV_FRAME],
  ...["a 16:9 window", "a tablet upright", "a tablet on its side", "a phone upright", "a phone on its side", "a small phone upright"].map((name) => {
    const { width, height, safe, coarse } = SHAPES[name];
    return [name, frameFor(width, height, safe, coarse)] as const;
  }),
  ["a small phone on its side", frameFor(568, 320, undefined, true)],
] as const;

for (const [profile, frame] of profiles) describe(profile, () => {
  function rig() {
    const { kit, layer, step } = kitRig(frame, () => measuredCanvas(nunitoWidth));
    if (frame === TV_FRAME) layer.resize(frame.design.width, frame.design.height, 1280, 720);
    const shell = {
      shape: frame, glyphs: frame.coarse ? null : "remote", settings: { ...DEFAULT_SETTINGS },
      maxFlies: 3, weatherOutside: true, weatherAttribution: () => null,
      back: noop, applySettings: noop, canPlayOnline: true, here: "picnic",
      lobbyStatus: "open", rooms: [], table: null, knock: null, typing,
    } as unknown as Shell;
    const settle = (where: string, update: (dt: number) => unknown, ticks = 55, root?: Quad) => {
      step(update, ticks);
      auditLayout(layer, frame, where, root);
    };
    const start = (screen: KitScreen) => {
      screen.layout(frame);
      screen.show();
      screen.enter();
      settle(screen.id, (dt) => screen.update(dt));
    };
    return { kit, layer, shell, settle, start };
  }

  test("Home tiles and Soon keep their quads inside the safe area", () => {
    const { kit, layer, shell, start } = rig();
    const home = homeRig(shell, kit, null, (notebook) => {
      notebook.watchDay("2026-09-28", today, 1_790_582_400_000);
      const daily = notebook.state.today;
      assert.ok(daily);
      notebook.apply({ ...notebook.state, today: { ...daily, entries: ["edge", "takeoff:backward", "feather:face"] } });
    });
    home.labelAll(true);
    home.surface.showFocus(true);
    start(home);
    assert.equal(home.surface.access({ id: "fly", action: "activate" }), true);
    home.update(0.12);
    layer.update(0.12);
    assert.ok(home.growerPane);
    const previews = layer.quads.filter((q) =>
      (q instanceof Card || q instanceof Sprite) && q.image.name === "home:fly" && !q.culled && q.wOpacity > 0.05);
    assert.equal(previews.length, 1, "the growing tile owns the fly preview");
    const labels = layer.quads.filter((q) => q instanceof Card && !q.culled && q.wOpacity > 0.05 &&
      (q.image.name === "home:fly:label" || q.image.name === "home:growing-label"));
    assert.equal(labels.length, 1, "the growing tile carries its label");
    home.hide();
    const soon = new SoonScreen(shell, kit);
    soon.about("settings-about", "About");
    start(soon);
  });

  test("Settings pages and About keep their quads inside the safe area", () => {
    const { kit, shell, start, settle } = rig();
    const settings = new SettingsScreen(shell, kit);
    start(settings);
    settings.access({ id: "pace", action: "focus" });
    settle("Settings / Daily rhythm", (dt) => settings.update(dt));
    for (const tab of ["display", "controls", "about"]) {
      settings.access({ id: `page:${tab}`, action: "activate" });
      assert.equal(settings.tab, tab);
      settle(`Settings / ${tab}`, (dt) => settings.update(dt));
    }
    settings.hide();
    const about = new AboutScreen(shell, kit);
    start(about);
    about.press("select", false);
    settle("About / acknowledgements", (dt) => about.update(dt));
  });

  test("Fly Book tabs keep their quads inside the safe area", () => {
    const { kit, settle } = rig();
    const book = new FlyBook(kit, typing, { close: noop, rename: noop, follow: noop, rest: noop, add: noop, offer: noop });
    const update = (dt: number) => book.update(dt, frame, {
      flies: [{ slot: 0, name: longestName, born: 1_000, mirrored: false, colour: "#ffd21f", followed: true }],
      home: "The greenhouse potting bench", maxFlies: 3, today: null, needs: { hunger: 0.4, thirst: 0.4, fullness: 0, pressure: 0.4, asleep: false, sleepStateSeconds: 500 }, met: [], readings: null, links: [],
    });
    book.open(0);
    settle("Fly Book / profile", update);
    if (phoneLayout(frame)) {
      const back = book.accessSurface!.widgets.get("fly-book-back")!.root;
      assert.ok(back.wy >= safeRect(frame).y + safeRect(frame).h * 2 / 3);
    }
    for (const tab of ["needs", "today", "memories", "companions"]) {
      assert.equal(book.accessSurface!.access({ id: `fly-book-tab:${tab}`, action: "activate" }), true);
      settle(`Fly Book / ${tab}`, update);
    }
    assert.equal(book.accessSurface!.access({ id: "fly-book-add", action: "activate" }), true);
    settle("Fly Book / add confirmation", update, 55, book.accessSurface!.root);
  });

  test("Notebook chapters and entry detail keep their quads inside the safe area", () => {
    const { kit, settle } = rig();
    const notebook = new Notebook(null, "seed");
    notebook.grant("meal:sugar", 1, "fly", "picnic");
    notebook.watchDay("2026-09-28", today, 1_790_582_400_000);
    const screen = new NotebookScreen(kit, {
      shape: frame, notebook, notebookAlbum: "fly", notebookAlbumChanges: 0, glyphs: "remote",
      notebookFlyName: () => longestName, notebookPicture: async () => null, openAlbum: noop, back: noop,
    });
    const update = (dt: number) => screen.update(dt);
    screen.enter();
    settle("Notebook / Today", update);
    assert.equal(screen.accessSurface.access({ id: "next:0", action: "activate" }), true);
    settle("Notebook / seal", update, 55, screen.accessSurface.root);
    screen.closeDetail();
    settle("Notebook / Today again", update);
    if (phoneLayout(frame)) {
      const back = screen.accessSurface.widgets.get("notebook:back")!.root;
      assert.ok(back.wy >= safeRect(frame).y + safeRect(frame).h * 2 / 3);
    }
    for (const chapter of Object.keys(STRINGS.chapters)) {
      assert.equal(screen.accessSurface.access({ id: `book:chapters:${chapter}`, action: "activate" }), true);
      settle(`Notebook / ${chapter}`, update);
    }
    assert.equal(screen.accessSurface.access({ id: "book:chapters:meals", action: "activate" }), true);
    settle("Notebook / Meals", update);
    assert.equal(screen.accessSurface.access({ id: "book:entry:0", action: "activate" }), true);
    settle("Notebook / entry", update, 55, screen.accessSurface.root);
  });

  test("Album grid and print keep their quads inside the safe area", async () => {
    const { kit, settle } = rig();
    const notebook = new Notebook(null, "seed");
    const journal = await Journal.open(memoryShelf(), "fly", SMALL.budget, notebook);
    const picture = { url: "data:image/jpeg;base64,/9j/", w: 160, h: 90 };
    const print = await journal.add({
      kind: "photo", key: "", label: "", at: 2, place: "picnic", picture,
    });
    assert.ok(print);
    assert.ok(await journal.add({ kind: "groom", key: "groom", label: "Grooming", at: 1, place: "picnic", picture }));
    const album = new AlbumScreen(kit, {
      shape: frame, notebook, journal, glyphs: "remote", notebookAlbum: "fly",
      canSavePictures: true, canSharePictures: false, notebookFlyName: () => longestName, openPhotoMode: noop,
      openNotebookEntry: noop, attachPicture: async () => false, back: noop,
    });
    album.enter();
    settle("Album / grid", (dt) => album.update(dt));
    album.start(print.id);
    settle("Album / print", (dt) => album.update(dt));
    assert.equal(album.accessSurface.access({ id: "album:remove", action: "activate" }), true);
    settle("Album / remove confirmation", (dt) => album.update(dt), 55, album.accessSurface.root);
  });

  test("Places and its postcard detail keep their quads inside the safe area", () => {
    const { kit, layer, settle } = rig();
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
    settle("Places / postcard", (dt) => screen.update(dt), 55, screen.accessSurface.root);
    screen.closeDetail();
    settle("Places / list again", (dt) => screen.update(dt));
    // A phone's grid pages the postcards: turn to the page with a sealed one.
    const open = () => ["windowsill", "greenhouse", "lab", "restaurant"].some((id) => screen.accessSurface.access({ id: `places:${id}`, action: "activate" }));
    let sealed = open();
    if (!sealed && screen.accessSurface.access({ id: "places:grid:next", action: "activate" })) {
      // Only the sealed postcard's detail is checked here: the grid's later pages are the list's own.
      for (let i = 0; i < 55; i++) {
        screen.update(1 / 60);
        layer.update(1 / 60);
      }
      sealed = open();
    }
    assert.ok(sealed, "a sealed postcard opens");
    settle("Places / sealed postcard", (dt) => screen.update(dt), 55, screen.accessSurface.root);
  });

  test("Lessons and lesson result keep their quads inside the safe area", () => {
    const { kit, shell, start, settle } = rig();
    const notebook = new Notebook(null, "seed");
    const lessons = new LessonsScreen(shell, kit, {
      notebook,
      smellMemory: () => null, metSmells: () => [], lessonReady: () => "ready", startLesson: noop, showToday: noop,
    });
    start(lessons);
    assert.match(lessons.accessBody, /At the kitchen counter/);
    settle("Lessons sealed", (dt) => lessons.update(dt));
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

  test("Visit lists, offline status, forms, and joined invitations", () => {
    const { kit, shell, start, settle } = rig();
    const rooms = [
      { code: EVERYONE, name: "Everyone", place: "picnic", flies: 2, locked: false, everyone: true },
      { code: "cccccccccc", name: "The Chrysanthemum Conservatory", place: "greenhouse", flies: 9, locked: false, everyone: false },
    ];
    let status: Shell["lobbyStatus"] = "open";
    let table: Shell["table"] = null;
    const visitShell: Shell = { ...shell, rooms, get lobbyStatus() { return status; }, get table() { return table; } };
    const visit = new VisitScreen(visitShell, kit, () => new Promise(() => {}));
    const audit = (name: string) => settle(`Visit / ${name}`, (dt) => visit.update(dt));
    start(visit);
    if (visit.surface.widgets.has("directory")) {
      visit.access({ id: "directory", action: "activate" });
      audit("public directory");
      visit.press("back", false);
    }
    status = "lost";
    audit("server offline");
    status = "open";
    audit("server online");
    visit.access({ id: "code", action: "activate" });
    audit("code");
    visit.press("back", false);
    visit.access({ id: "new", action: "activate" });
    audit("new table");
    visit.access({ id: "locked", action: "activate" });
    audit("new locked table");
    visit.press("back", false);
    table = {
      code: "cccccccccc", name: "The Chrysanthemum Conservatory", place: "greenhouse", link: "https://example.invalid/table/cccccccccc",
      everyone: false, starting: true, joined: true, disconnect: "", flies: 2, others: [{ id: 1, colours: ["#ffd21f"] }],
    };
    audit("joined table");
  });

  test("Photo controls and reticle stay inside the safe area", () => {
    const { kit, layer, settle } = rig();
    const photo = new PhotoMode(kit, { zoom: noop, back: noop, snap: noop, album: noop, refused: noop, changed: noop });
    photo.layout(frame);
    photo.enter(false);
    photo.hint("ready");
    const reticle = () => layer.quads.find((q) => "image" in q && (q.image as { name: string }).name === "photo:reticle")!;
    settle("Photo viewfinder", (dt) => photo.update(dt, 0.5, 0, 0));
    assert.equal(reticle().culled, false);
    settle("Photo reticle near the right edge", (dt) => photo.update(dt, 0.5, 1, 0));
    assert.equal(reticle().culled, true);
  });

  test("Play HUD and tool ring keep their quads inside the safe area", () => {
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
    settle("Play tool ring", (dt) => ring.update(dt), 55, ring.surface.root);
  });

  test("Build palette keeps its quads inside the safe area", () => {
    const { kit, settle } = rig();
    const builder = new Builder(new World(PICNIC), {}, noop);
    builder.enter("picnic", PICNIC);
    const palette = new BuildPalette(kit);
    palette.layout(frame, frame.coarse);
    palette.offer(builder);
    palette.show();
    const update = (dt: number) => palette.update(dt, frame.coarse, builder, false, false);
    settle("Build palette", update);
    assert.equal(palette.surface.showingFocus, !frame.coarse);
    palette.aimLabel({ ...builder.aim, showing: "target", target: 0 }, false);
    settle("Build palette / world target", update);
    assert.equal(palette.surface.showingFocus, false);
    palette.away.open({ text: "Build at home", icon: "place-house", actionLabel: "Go home", cancel: true });
    settle("Build / away from home", update, 55, palette.away.root);
  });

  test("Why? replay keeps its quads inside the safe area", (t) => {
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

  test("Notebook detail separates a long title, observation goals and photo", () => {
    const { kit, settle } = rig();
    const detail = new NotebookDetail(kit, frame, noop);
    const picture = kit.layer.icon("test wide photo", 320, 180, noop);
    detail.show({
      title: "A flight across the kitchen table", icon: "entry-takeoff",
      facts: ["September 28, 2026", "The greenhouse potting bench", longestName],
      stars: 3, slots: [true, false, true],
    }, false);
    detail.picture(picture, noop);
    settle("Notebook / photographed", (dt) => detail.surface.update(dt));
    detail.show({ title: "An undiscovered sighting", note: "Look for another sighting somewhere else or when the table is dark.", icon: "entry-unseen", silhouette: true,
      action: { label: STRINGS.notebook.try, run: noop },
    }, false);
    settle("Notebook / unseen", (dt) => detail.surface.update(dt));
    detail.show({ title: "A day’s sightings", note: "Record the three sightings in a single day to complete this page.", icon: "stamp-first", stamp: false }, false);
    settle("Notebook / stamp", (dt) => detail.surface.update(dt));
  });

  test("Sync and name entry", () => {
    const { kit, shell, start, settle } = rig();
    const sync = new SyncScreen({ ...shell, syncView: () => ({ title: "Keep your fly across devices", detail: "Continue from the most recent record on this device.", icon: "home-fly", actions: [{ id: "save", label: "Use this record", icon: "check" }], canGoBack: true }) }, kit);
    start(sync);
    sync.hide();
    const names = new NameCard(kit, null);
    names.layout(frame.design.width, frame.design.height, frame.safe);
    names.open(longestName, false);
    settle("Name entry", (dt) => names.update(dt));
  });

  test("A dialog with long translated copy and the return sheet", () => {
    const { kit, layer, settle } = rig();
    const dialog = new Dialog(kit, "long-copy");
    dialog.layout(frame.design.width, frame.design.height, frame.safe);
    dialog.open({ text: "Möchtest du nach deinem Besuch an diesem Tisch wieder zu deiner Fliege nach Hause zurückkehren?", icon: "place-house", cancel: true });
    settle("Long dialog", (dt) => dialog.update(dt));
    dialog.close();
    const recap = new ReturnCard(kit, layer.add(new Group()));
    recap.layout(hudLayout(frame, true));
    const notebook = new Notebook(null, "fly");
    notebook.watchDay("2026-09-28", today, 1_790_582_400_000);
    recap.show(returnStory({ ...newRecap(), seconds: 26000, hungerRose: true, thirstRose: true, hunger: 0.9, thirst: 0.9, slept: 6400 },
      notebook.state, "2026-09-28", today));
    settle("Return sheet", (dt) => recap.update(dt, true), 55, recap.root);
  });
});
