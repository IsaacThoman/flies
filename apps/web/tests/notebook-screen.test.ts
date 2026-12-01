import assert from "node:assert/strict";
import { test } from "node:test";
import { Group, ICON_IDS, Kit, UiLayer, uiPreferences } from "@fly/ui";
import { frameFor, TV_FRAME } from "../src/display.ts";
import { insetLayout } from "../src/eyes/inset.ts";
import { nervesLayout } from "../src/nerves/panel.ts";
import { CATALOG, ENTRY_BY_ID } from "../src/notebook/catalog.ts";
import { Notebook, UNLOCKS } from "../src/notebook/notebook.ts";
import { statsLayout } from "../src/stats/panel.ts";
import { CornerPlacement } from "../src/ui/corners.ts";
import { hudLayout } from "../src/ui/layout.ts";
import { NotebookRewards } from "../src/ui/notebook-rewards.ts";
import { PRINT_H, PRINT_W, RARE_SCALE, RewardPrint } from "../src/ui/rewards/print.ts";
import { bookEntry, dailyRows, entryIcon, entryPictures, momentLabel, notebookLayout, notebookStamps, roadRows } from "../src/ui/screens/notebook-model.ts";
import { NotebookScreen } from "../src/ui/screens/notebook.ts";
import { PlayHud } from "../src/ui/shell/hud.ts";
import { blankCanvas } from "./canvas.ts";
import { quadOverflows } from "./tv-safe-bounds.ts";

function notebookCanvas(width: number, height: number) {
  return { width, height, getContext: blankCanvas };
}

test("the spread fits the safe area at the TV, phone and tablet sizes", () => {
  const portrait = frameFor(393, 852, { top: 59, bottom: 34, left: 0, right: 0 }, true);
  const landscape = frameFor(852, 393, { top: 0, bottom: 21, left: 59, right: 59 }, true);
  const tablet = frameFor(1194, 834, { top: 24, bottom: 20, left: 0, right: 0 }, true);
  for (const [frame, wide, side] of [[TV_FRAME, true, true], [portrait, false, false], [landscape, true, true], [tablet, true, true]] as const) {
    const { x, y, w, h, header, wide: spread, side: atSide } = notebookLayout(frame);
    assert.equal(spread, wide);
    assert.equal(atSide, side);
    assert.ok(x >= frame.safe.left && x + w <= frame.design.width - frame.safe.right);
    assert.ok(y >= frame.safe.top && y + h + header <= frame.design.height - frame.safe.bottom);
  }
});

test("notebook entries distinguish silhouette, witness picture, and starred photo", () => {
  const notebook = new Notebook(null, "seed");
  const sugar = ENTRY_BY_ID["meal:sugar"]!;
  const flyName = (id: string) => id === "fly" ? "Fly 2" : "Fly 1";
  const row = () => bookEntry(sugar, notebook.state.grants[sugar.id], flyName);
  assert.equal(row().label, "? ? ?");
  assert.equal(row().accessName, "Unseen sighting");
  assert.equal(row().description, sugar.hint);
  assert.equal(row().state, "unseen");
  assert.equal(row().metadata, undefined);
  assert.ok(notebook.grant(sugar.id, Date.UTC(2026, 10, 30), "fly", "picnic", ["other", "automatic"]));
  assert.equal(row().label, "Sugar");
  assert.equal(row().state, "seen");
  assert.ok(row().metadata?.endsWith("Fly 2"));
  assert.ok(notebook.photograph(sugar.id, "own", 3));
  assert.equal(row().state, "photographed");
  assert.equal(row().stars, 3);
  assert.deepEqual(entryPictures(notebook.state.grants[sugar.id], "album"), [["album", "own"], ["other", "automatic"]]);
  notebook.forgetPhoto("own");
  assert.equal(row().state, "seen");
  assert.equal(notebookStamps(notebook.state).find((stamp) => stamp.id === "first")?.earned, true);
  const meals = CATALOG.filter((entry) => entry.chapter === "Meals");
  assert.equal(new Set(meals.map(entryIcon)).size, meals.length);
  for (const entry of CATALOG) {
    const icon = entryIcon(entry);
    assert.notEqual(icon, "entry-unseen", entry.id);
    assert.ok(ICON_IDS.includes(icon), icon);
  }
});

test("today checks actual sightings, including after the daily stamp is earned", () => {
  const notebook = new Notebook(null, "seed");
  const now = new Date(2026, 10, 30, 9).getTime();
  notebook.watchDay("2026-11-30", { place: "picnic", period: "day" }, now);
  const rows = dailyRows(notebook.state);
  assert.equal(rows.length, 3);
  assert.ok(rows.every((row) => !row.checked));
  notebook.grant(rows[1].entry.id, now + 1, "fly", "picnic");
  assert.deepEqual(dailyRows(notebook.state).map((row) => row.checked), [false, true, false]);
  for (const { entry } of rows) notebook.grant(entry.id, now + 2, "fly", "picnic");
  assert.ok(dailyRows(notebook.state).every((row) => row.checked));
  assert.equal(notebookStamps(notebook.state).find((stamp) => stamp.id === "day")?.earned, true);
});

test("the strip and stamp list fit on the paper and the week card fits the safe area", () => {
  const frames = [
    TV_FRAME,
    frameFor(393, 659, undefined, true),
    frameFor(659, 393, undefined, true),
    frameFor(393, 852, { top: 59, bottom: 34, left: 0, right: 0 }, true),
    frameFor(852, 393, { top: 0, bottom: 21, left: 59, right: 59 }, true),
    frameFor(1194, 834, { top: 24, bottom: 20, left: 0, right: 0 }, true),
    frameFor(1440, 900),
  ];
  const notebook = new Notebook(null, "seed");
  notebook.watchDay("2026-11-30", { place: "picnic", period: "day" }, new Date(2026, 10, 30, 9).getTime());
  notebook.grant("meal:sugar", Date.now() - 14 * 86_400_000, "fly", "picnic");
  for (const frame of frames) {
    const layer = new UiLayer(notebookCanvas);
    const { width, height } = frame.design;
    layer.resize(width, height, frame.width, frame.height);
    const screen = new NotebookScreen(new Kit(layer, notebookCanvas), {
      shape: frame, notebook, notebookAlbum: "fly", notebookAlbumChanges: 0, glyphs: "remote",
      notebookFlyName: () => "Fly 1", notebookPicture: async () => null, openAlbum() {}, back() {},
    });
    const state: DOMStringMap = {};
    const settle = () => {
      for (let i = 0; i < 60; i++) {
        screen.update(1 / 60);
        layer.update(1 / 60);
      }
      screen.publish(state);
    };
    screen.enter();
    settle();
    const visibleCard = (name: string) => layer.quads.find((q) =>
      !q.culled && q.wOpacity > 0.05 && "image" in q && (q.image as { name?: string }).name === name);
    const paper = visibleCard("notebook:book:left");
    assert.ok(paper);
    // Only a phone browser's page, short under its toolbars, gives the strip's room to the road; the day's stamp still opens the week.
    // A phone's short pages (its browser page, or on its side) give the strip's room to the road and the stamps.
    const strip = !frame.coarse || frame.width >= 1000 || (frame.height > frame.width && frame.safe.top > 0);
    for (const name of [...strip ? ["notebook:notebook:week:days"] : [], "notebook:stamp:first:name", "notebook:next:0:paper"]) {
      const card = visibleCard(name);
      assert.ok(card && card.wy >= paper.wy && card.wy + card.h <= paper.wy + paper.h, `${name} fits on the paper at ${frame.width}×${frame.height}`);
    }
    if (!strip) continue;
    assert.equal(screen.accessSurface.access({ id: "notebook:week", action: "activate" }), true);
    settle();
    assert.equal(state.notebookDetail, "week");
    const current = state.notebookWeek;
    assert.match(current ?? "", /^\d{4}-\d{2}-\d{2}$/);
    assert.deepEqual(quadOverflows(layer.quads.map((quad) => ({ ...quad, name: quad === layer.legacy ? "legacy overlay" : quad.constructor.name })), frame).failures, []);
    screen.press("left", false);
    screen.publish(state);
    assert.notEqual(state.notebookWeek, current);
    assert.equal(screen.accessSurface.access({ id: "week:next", action: "activate" }), true);
    screen.publish(state);
    assert.equal(state.notebookWeek, current);
    assert.equal(screen.closeDetail(), true);
    screen.dispose();
  }
});

test("seal moments describe the action that opens them", () => {
  const labels = {
    "meal:honey": "Eats honey", "meal:grape juice": "Eats grape juice", "meal:fig flesh": "Eats fig",
    "place:kitchen": "At the kitchen counter", "spot:kitchen": "On the kitchen peach", "spot:windowsill": "On the sill's sea glass",
    "spot:greenhouse": "On the garden trowel", "spot:picnic": "On the saucer", "spot:lab": "On the lab forceps", "spot:restaurant": "On the restaurant menu",
    "kit:dish": "In a dish", "kit:leaf": "On a leaf", "walk:metre": "A metre on foot", "kit:ramp": "Onto a ramp", "kit:wall": "Wall top",
  };
  for (const [id, label] of Object.entries(labels)) assert.equal(momentLabel(ENTRY_BY_ID[id]!), label, id);
});

test("the road shows the next three rules and reuses the sighting's Try action", () => {
  const notebook = new Notebook(null, "seed");
  notebook.grant("walk", 1, "fly", "picnic"); // The quiet sighting does not advance the count.
  const initial = roadRows(notebook.state);
  assert.deepEqual(initial.map(({ name, icon }) => [name, icon]), [
    ["Jam", "food-jam"], ["Blue dish", "piece-dish-blue"], ["Kitchen counter", "place-kitchen"],
  ]);
  assert.deepEqual(initial.map(({ seal }) => [seal.count, seal.have, seal.moment?.id]),
    UNLOCKS.slice(0, 3).map(({ count, after }) => [count, 0, after?.[0]]));

  const layer = new UiLayer(notebookCanvas);
  layer.resize(854, 480, 1280, 720);
  const tried: string[] = [];
  const screen = new NotebookScreen(new Kit(layer, notebookCanvas), {
    shape: TV_FRAME, notebook, notebookAlbum: "fly", notebookAlbumChanges: 0, glyphs: "keys",
    notebookFlyName: () => "Fly 1", notebookPicture: async () => null, openAlbum: () => {}, back: () => {},
    notebookTry: (entry) => ({ label: "Try", run: () => tried.push(entry.id) }),
  });
  screen.enter();
  const update = () => { screen.update(1 / 60); layer.update(1 / 60); };
  update();
  const rows = () => screen.surface.describe().filter(({ id }) => id.startsWith("next:"));
  assert.deepEqual(rows().map(({ name }) => name), initial.map(({ name }) => name));
  assert.equal(screen.surface.access({ id: "next:0", action: "activate" }), true);
  assert.match(screen.accessBody, /Locked[.] Opens when: Eats honey/);
  assert.equal(screen.accessSurface.access({ id: "detail:try", action: "activate" }), true);
  assert.deepEqual(tried, ["meal:honey"]);
  screen.surface.focusOn(screen.surface.widgets.get("next:2")!);
  notebook.grant("meal:honey", 2, "fly", "picnic");
  update();
  assert.match(screen.accessBody, /Today/);
  assert.deepEqual(rows().map(({ name }) => name), ["Blue dish", "Kitchen counter", "Lessons"]);
  assert.equal(screen.surface.focus.current?.id, "next:1", "focus stays on the kitchen seal");
  assert.equal(rows()[0].value, `1 of ${UNLOCKS[1].count} sightings`);
  const now = new Date(2026, 10, 30, 12).getTime();
  notebook.watchDay("2026-11-30", { place: "picnic", period: "day" }, now);
  update();
  assert.equal(rows().length, 3);
  screen.surface.focusOn(screen.surface.widgets.get("next:2")!);
  const mobileLayouts = [
    [frameFor(852, 393, { top: 0, bottom: 21, left: 59, right: 59 }, true), 1],
    [frameFor(393, 852, { top: 59, bottom: 34, left: 0, right: 0 }, true), 1],
    [frameFor(393, 659, undefined, true), 1],
    [frameFor(320, 568, undefined, true), 1],
  ] as const;
  for (const [shape, visibleRows] of mobileLayouts) {
    screen.layout(shape);
    update();
    assert.ok(rows().length >= visibleRows, `${shape.design.width} × ${shape.design.height}`);
    assert.match(screen.surface.focus.current?.id ?? "", /^next:/);
    assert.equal(screen.surface.describe().filter(({ id }) => id.startsWith("today:compact:")).length, 3);
  }
});

test("page focus is remembered and a detail returns to the same entry", () => {
  const layer = new UiLayer(notebookCanvas);
  layer.resize(854, 480, 1280, 720);
  const screen = new NotebookScreen(new Kit(layer, notebookCanvas), {
    shape: TV_FRAME, notebook: new Notebook(null, "seed"), notebookAlbum: "fly",
    notebookAlbumChanges: 0, glyphs: "keys", notebookFlyName: () => "Fly 1",
    notebookPicture: () => Promise.resolve(null), openAlbum: () => {}, back: () => {},
  });
  const data: DOMStringMap = {};
  const settle = () => {
    for (let i = 0; i < 40; i++) {
      screen.update(1 / 60);
      layer.update(1 / 60);
    }
    screen.publish(data);
  };
  screen.enter();
  settle();
  assert.equal(data.notebookChapter, "today");
  const firstStamp = screen.accessSurface.describe().find((item) => item.id === "stamp:first");
  assert.equal(firstStamp?.value, "To earn");
  assert.equal(firstStamp.description, "Record your first sighting.");
  screen.press("right", false);
  screen.press("select", false);
  settle();
  assert.equal(data.notebookChapter, "meals");
  const entries = () => screen.accessSurface.describe().filter((item) => item.id.startsWith("book:entry:"));
  const firstPage = entries();
  assert.ok(firstPage.length > 1);
  assert.equal(firstPage[0].name, "Unseen sighting");
  assert.equal(firstPage[0].description, ENTRY_BY_ID["meal:sugar"]!.hint);
  screen.press("down", false);
  assert.equal(screen.surface.focus.current?.id, "book:entry:0");
  screen.press("right", false);
  const nextPage = screen.accessSurface.describe().find(({ name }) => name === "Next page");
  assert.ok(nextPage);
  assert.equal(screen.accessSurface.access({ id: nextPage.id, action: "activate" }), true);
  settle();
  assert.equal(data.notebookPage, "1");
  const focused = screen.surface.focus.current!;
  assert.equal(focused.drawsFocus, true);
  assert.equal(screen.surface.ring.visible, false, "the page draws focus inside its own clip");
  assert.ok(entries().every((item) => !firstPage.some((first) => first.id === item.id)));
  screen.swipe(-1);
  settle();
  assert.equal(data.notebookPage, "0");
  assert.equal(data.notebookFocus, "book:entry:1");
  screen.press("select", false);
  settle();
  assert.equal(data.notebookDetail, "meal:honey");
  assert.equal(data.notebookDetailState, "unseen");
  assert.match(screen.accessBody, /Unseen sighting/);
  assert.ok(screen.accessBody.includes(ENTRY_BY_ID["meal:honey"]!.hint));
  assert.deepEqual(screen.accessSurface.describe().map(({ id }) => id), ["detail:close"]);
  screen.press("back", false);
  settle();
  assert.equal(data.notebookFocus, "book:entry:1");
});

type Stage = Parameters<NotebookRewards["update"]>[1];
function stage(fly: Stage["fly"], hud: Stage["hud"], { show = true, now = 0, frame = TV_FRAME, pictures = [], controls }: Partial<Stage> = {}): Stage {
  return { show, now, frame, fly, hud, pictures, controls, pointing: false, holdingFood: true };
}

/** The print's or envelope's own quad, once it has landed in its lane. */
function landed(layer: UiLayer, w: number, h: number) {
  return layer.quads.find((q) => q.parent === null && q.visible && q.w === w && q.h === h);
}

test("a moment's print, then its unlock; quiet pages and stale ones only count as new", () => {
  const notebook = new Notebook(null, "seed");
  const layer = new UiLayer(notebookCanvas);
  const rewards = new NotebookRewards(new Kit(layer, notebookCanvas));
  rewards.watch(notebook);
  const fly = { x: 680, y: 100, radius: 40 };
  const hud = hudLayout(TV_FRAME);
  notebook.importGrant("rest", 1, "fly", "picnic");
  notebook.importGrant("meal:peach juice", 1, "fly", "kitchen");
  assert.equal(rewards.pending, false);
  // Every fly walks by itself: kept, counted as new, never printed.
  notebook.grant("walk", 1, "fly", "picnic");
  rewards.update(30, stage(fly, hud, { now: 30 }));
  assert.equal(rewards.showing, "");
  assert.equal(rewards.news, 1);
  // Seen behind a menu, and too long ago by the time Play shows: news, not a late print.
  notebook.grant("meal:sugar", 2, "fly", "picnic");
  rewards.update(1, stage(fly, hud, { show: false, now: 31 }));
  rewards.update(21, stage(fly, hud, { show: false, now: 52 }));
  rewards.update(1 / 60, stage(fly, hud, { now: 52 }));
  assert.equal(rewards.showing, "");
  assert.equal(rewards.news, 2);
  // Seen in Play: its print, then the jam it unlocked.
  notebook.grant("meal:honey", 3, "fly", "picnic");
  rewards.pictureFor("meal:honey")!(null);
  const seen: string[] = [];
  let now = 52;
  while (rewards.pending && now < 120) {
    now += 1 / 4;
    rewards.update(1 / 4, stage(fly, hud, { now }));
    if (seen.at(-1) !== rewards.showing) seen.push(rewards.showing);
  }
  assert.deepEqual(seen.filter(Boolean), ["sighting", "unlock"]);
  assert.ok(notebook.isUnlocked("jam"));
  assert.equal(rewards.news, 3);
  rewards.seen();
  assert.equal(rewards.news, 0);
});

test("an unlock cut short by a menu comes again, whole, and hands its thing over", () => {
  const notebook = new Notebook(null, "seed");
  const layer = new UiLayer(notebookCanvas);
  const rewards = new NotebookRewards(new Kit(layer, notebookCanvas));
  const handed: string[] = [];
  rewards.onHandOver = (id) => handed.push(id);
  rewards.watch(notebook);
  const fly = { x: 680, y: 100, radius: 40 };
  const hud = hudLayout(TV_FRAME);
  notebook.grant("meal:honey", 1, "fly", "picnic");
  rewards.seen();
  assert.equal(rewards.showing, "");
  rewards.update(1 / 60, stage(fly, hud, { now: 1 }));
  assert.equal(rewards.showing, "unlock");
  const images = [...layer.atlas.images];
  const quadCount = layer.quads.length;
  rewards.update(1, stage(fly, hud, { show: false, now: 2 }));
  assert.equal(rewards.showing, "");
  let now = 2;
  while (rewards.pending && now < 30) {
    now += 1 / 10;
    rewards.update(1 / 10, stage(fly, hud, { now }));
  }
  assert.deepEqual(handed, ["jam"]);
  assert.equal(layer.quads.length, quadCount);
  assert.equal(layer.atlas.images.length, images.length);
  assert.ok(images.every((image, i) => layer.atlas.images[i] === image));
});

test("the entire animated notebook reward keeps clear of a fading lens", () => {
  const layer = new UiLayer(notebookCanvas);
  layer.resize(854, 480, 1280, 720);
  const rewards = new NotebookRewards(new Kit(layer, notebookCanvas));
  const notebook = new Notebook(null, "seed");
  rewards.watch(notebook);
  notebook.grant("meal:sugar", 2, "fly", "picnic");
  rewards.pictureFor("meal:sugar")!(null);
  const hud = hudLayout(TV_FRAME);
  const fly = { x: 700, y: 210, radius: 45 };
  const placement = new CornerPlacement();
  const rect = { x: 24, y: hud.topClear, width: 200, height: 180 };
  placement.alpha = 0.1;
  const pictures = [{ placement, at: () => rect }];
  rewards.update(1 / 60, stage(fly, hud, { pictures }));
  rewards.update(0.8, stage(fly, hud, { pictures, now: 0.8 }));
  layer.update(0.8);
  assert.equal(rewards.showing, "sighting");
  const print = landed(layer, PRINT_W, PRINT_H);
  assert.ok(print);
  assert.ok(print.y >= rect.y + rect.height);
  // Within the television's title-safe area, which is its frame's safe area.
  const { safe, design } = TV_FRAME;
  assert.ok(print.x >= safe.left && print.x + PRINT_W <= design.width - safe.right);
  assert.ok(print.x + PRINT_W <= fly.x - fly.radius || print.x >= fly.x + fly.radius || print.y >= fly.y + fly.radius || print.y + PRINT_H <= fly.y - fly.radius);
});

test("a portrait phone can show a readable print beside its controls and all three science views", () => {
  const frame = frameFor(390, 790, undefined, true);
  const hud = hudLayout(frame, true);
  const layer = new UiLayer(notebookCanvas);
  layer.resize(frame.design.width, frame.design.height, 390, 790);
  const kit = new Kit(layer, notebookCanvas);
  const controls = new PlayHud(kit);
  controls.layout(hud, frame.design.width, frame.design.height, frame.safe);
  controls.hold([
    { id: "sugar", icon: "food-sugar", label: "Sugar" },
    { id: "water", icon: "food-water", label: "Water" },
  ], 0);
  const notebook = new Notebook(null, "seed");
  const rewards = new NotebookRewards(kit);
  rewards.watch(notebook);
  notebook.grant("meal:sugar", 2, "fly", "picnic");
  rewards.pictureFor("meal:sugar")!(null);
  const placement = new CornerPlacement();
  placement.alpha = 1;
  const pictures = [
    insetLayout(frame, hud).rects["top-right"],
    nervesLayout(frame, hud).rects["top-right"][1],
    statsLayout(frame, hud).rects["top-right"][0],
  ].map((rect) => ({ placement, at: () => rect }));
  const fly = { x: hud.cx, y: 285, radius: 105 };
  rewards.update(1 / 60, stage(fly, hud, { frame, pictures, controls }));
  rewards.update(0.8, stage(fly, hud, { frame, pictures, controls, now: 0.8 }));
  layer.update(0.8);
  assert.equal(rewards.showing, "sighting");
  const print = landed(layer, PRINT_W, PRINT_H);
  assert.ok(print);
  const half = PRINT_H * print.scale / 2;
  assert.ok(print.y + PRINT_H / 2 - half >= fly.y + fly.radius);
  assert.ok(print.y + PRINT_H / 2 + half < hud.hand.y, "the print keeps above both neighbours");
});

test("a stamp earned by a sighting kept without a print lands on its own slip, and the fly glints", () => {
  const notebook = new Notebook(null, "seed");
  const layer = new UiLayer(notebookCanvas);
  const rewards = new NotebookRewards(new Kit(layer, notebookCanvas));
  rewards.watch(notebook);
  const fly = { x: 680, y: 100, radius: 40 };
  const hud = hudLayout(TV_FRAME);
  // Already there, not travelled to: its first sighting is kept without a print, yet counts, so the first stamp needs a slip of its own.
  notebook.grant("place:kitchen", 1, "fly", "kitchen");
  const seen = new Set<string>();
  for (let now = 0; now < 40; now += 0.1) {
    rewards.update(0.1, stage(fly, hud, { now }));
    layer.update(0.1);
    seen.add(rewards.showing);
  }
  assert.ok(seen.has("stamp"));
  assert.equal(rewards.pending, false);
});

test("a print's paper given up to other cards between prints is placed and drawn again for the next", () => {
  const layer = new UiLayer(notebookCanvas, 512, 512);
  const rewards = new NotebookRewards(new Kit(layer, notebookCanvas));
  const notebook = new Notebook(null, "seed");
  rewards.watch(notebook);
  const hud = hudLayout(TV_FRAME);
  const fly = { x: 700, y: 210, radius: 45 };
  let now = 0;
  const run = (seconds: number) => {
    for (let t = 0; t < seconds; t += 0.25) {
      now += 0.25;
      rewards.update(0.25, stage(fly, hud, { now }));
      layer.update(0.25);
    }
  };
  notebook.grant("meal:sugar", 1, "fly", "picnic");
  rewards.pictureFor("meal:sugar")!(null);
  run(1);
  const paper = layer.quads.find((q) => (q as { image?: { name: string } }).image?.name === "notebook-reward:paper") as unknown as { image: { page: number; dirty: boolean; draws: number } };
  assert.ok(paper && paper.image.page >= 0);
  const draws = paper.image.draws;
  assert.ok(layer.atlas.images.some(({ name }) => name === "notebook-reward-stamp:stamp:rim"));
  run(8);
  assert.equal(rewards.showing, "");
  assert.ok(!layer.atlas.images.some(({ name }) => name === "notebook-reward-stamp:stamp:rim"));
  // Another screen's cards take every place while no print shows.
  const other = layer.add(new Group());
  // As many page-sized cards as there are pages.
  for (let i = 0; i < 3; i++) layer.card(`filler-${i}`, 500, 500, () => {}, other);
  layer.update(0.25);
  assert.ok(paper.image.page < 0, "the print's paper gave its place up");
  other.visible = false;
  notebook.grant("meal:honey", 20, "fly", "picnic");
  rewards.pictureFor("meal:honey")!(null);
  run(1);
  assert.equal(rewards.showing, "sighting");
  assert.ok(paper.image.page >= 0 && !paper.image.dirty && paper.image.draws > draws, "placed and drawn again, with the new print on it");
});

test("an earned postcard waits for its first reveal across launches", () => {
  const saved = new Map<string, string>();
  const store = {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, value: string) => { saved.set(key, value); },
  };
  const kit = new Kit(new UiLayer(notebookCanvas), notebookCanvas);
  const first = new NotebookRewards(kit, store);
  const notebook = new Notebook(store, "seed");
  first.watch(notebook);
  for (const { id } of CATALOG.filter((entry) => entry.rarity !== "rare").slice(0, 7)) notebook.grant(id, 1, "fly", "picnic");
  assert.ok(notebook.isUnlocked("kitchen"));

  const reopened = new NotebookRewards(kit, store);
  reopened.watch(new Notebook(store, "seed"));
  assert.ok(reopened.takePlaceReveal("kitchen"));
  assert.equal(reopened.takePlaceReveal("kitchen"), false);
  const again = new NotebookRewards(kit, store);
  again.watch(new Notebook(store, "seed"));
  assert.equal(again.takePlaceReveal("kitchen"), false);
});

test("the day press holds longer and reduced motion still shows the stamp at a steady size", () => {
  const print = new RewardPrint(new Kit(new UiLayer(notebookCanvas), notebookCanvas));
  const from = { x: 20, y: 40 };
  print.play("Feather touch", "slot-feather", null, "stamp-first", null, 0, from, 180, 30);
  const ordinary = print.stayEnd;
  const previous = uiPreferences.reduceMotion;
  try {
    uiPreferences.reduceMotion = true;
    print.play("Feather touch", "slot-feather", null, "stamp-today", null, 0, from, 180, 30,
      { day: ["piece-dish-blue", "food-sugar", "slot-feather"] });
    assert.ok(print.stayEnd > ordinary + 1);
    print.update(0.6);
    assert.equal(print.stamped, false);
    assert.equal(print.root.scale, 1);
    print.update(0.6);
    assert.equal(print.stamped, true);
    assert.equal(print.root.scale, 1);
    assert.equal(print.root.dx, 0);
  } finally {
    uiPreferences.reduceMotion = previous;
  }
});

test("the incoming day emblem stays below the fly badge", () => {
  const notebook = new Notebook(null, "seed");
  const date = "2026-11-30";
  const at = new Date(2026, 10, 30, 9).getTime();
  notebook.watchDay(date, { place: "picnic", period: "day" }, at);
  const [first, second, last] = notebook.state.today!.entries;
  notebook.grant(first, at + 1, "fly", "picnic");
  notebook.grant(second, at + 2, "fly", "picnic");
  const layer = new UiLayer(notebookCanvas);
  const { width, height } = TV_FRAME.design;
  layer.resize(width, height, TV_FRAME.width, TV_FRAME.height);
  const rewards = new NotebookRewards(new Kit(layer, notebookCanvas));
  rewards.watch(notebook);
  notebook.grant(last, at + 3, "fly", "picnic");
  rewards.pictureFor(last)!(null);
  const hud = hudLayout(TV_FRAME);
  const fly = { x: 680, y: 100, radius: 40 };
  let pressed = false;
  for (let now = 0; now <= 2; now += 1 / 60) {
    rewards.update(1 / 60, stage(fly, hud, { now }));
    layer.update(1 / 60);
    if (rewards.dayStamp !== `day:${date}`) continue;
    const rim = layer.quads.find((q) => "image" in q && (q.image as { name?: string }).name === "notebook-reward-stamp:stamp:rim");
    assert.ok(rim && !rim.culled);
    const top = rim.wy + Math.min(0, rim.wb * rim.w) + Math.min(0, rim.wd * rim.h);
    assert.ok(top >= hud.topClear, `the stamp's top ${top} crossed the lane boundary ${hud.topClear}`);
    pressed = true;
  }
  assert.ok(pressed, "the completing print received the day stamp");
});

test("a rare print uses the larger size when the reward lane can fit it", () => {
  const notebook = new Notebook(null, "seed");
  const layer = new UiLayer(notebookCanvas);
  const rewards = new NotebookRewards(new Kit(layer, notebookCanvas));
  rewards.watch(notebook);
  notebook.grant("finger:board", 1, "fly", "picnic");
  rewards.pictureFor("finger:board")!(null);
  const fly = { x: 680, y: 100, radius: 40 };
  const hud = hudLayout(TV_FRAME);
  for (let now = 0; now <= 2; now += 1 / 60) rewards.update(1 / 60, stage(fly, hud, { now }));
  assert.equal(rewards.showing, "sighting");
  assert.ok(Math.abs(landed(layer, PRINT_W, PRINT_H)!.scale - RARE_SCALE) < 0.001);
});
