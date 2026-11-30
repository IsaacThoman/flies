import assert from "node:assert/strict";
import { test } from "node:test";
import { ICON_IDS, Kit, UiLayer } from "@fly/ui";
import { frameFor, TV_FRAME } from "../src/display.ts";
import { CATALOG, ENTRY_BY_ID } from "../src/notebook/catalog.ts";
import { Notebook } from "../src/notebook/notebook.ts";
import { NotebookRewards, rewardCorner } from "../src/ui/notebook-rewards.ts";
import { bookEntry, dailyRows, entryIcon, entryPictures, notebookLayout, notebookStamps } from "../src/ui/screens/notebook-model.ts";
import { NotebookScreen } from "../src/ui/screens/notebook.ts";
import { blankCanvas } from "./canvas.ts";

function notebookCanvas(width: number, height: number) {
  return { width, height, getContext: blankCanvas };
}

test("the spread fits the safe area at the TV, phone and tablet sizes", () => {
  const portrait = frameFor(393, 852, { top: 59, bottom: 34, left: 0, right: 0 }, true);
  const landscape = frameFor(852, 393, { top: 0, bottom: 21, left: 59, right: 59 }, true);
  const tablet = frameFor(1194, 834, { top: 24, bottom: 20, left: 0, right: 0 }, true);
  for (const [frame, wide, side] of [[TV_FRAME, true, false], [portrait, false, false], [landscape, true, false], [tablet, true, true]] as const) {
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

test("live grants queue a print, stamp and unlock once and wait through Watch", () => {
  const notebook = new Notebook(null, "seed");
  const layer = new UiLayer(notebookCanvas);
  const rewards = new NotebookRewards(new Kit(layer, notebookCanvas));
  rewards.watch(notebook);
  const fly = { x: 680, y: 100, radius: 40 };
  assert.equal(rewardCorner(TV_FRAME, fly)?.left, true);
  notebook.importGrant("rest", 1, "fly", "picnic");
  assert.equal(rewards.pending, false);
  notebook.grant("meal:sugar", 2, "fly", "picnic");
  notebook.grant("meal:honey", 3, "fly", "picnic");
  notebook.grant("meal:honey", 4, "fly", "picnic");
  rewards.update(8, false, TV_FRAME, fly);
  assert.equal(rewards.showing, "");
  const seen = [];
  while (rewards.pending) {
    rewards.update(1 / 60, true, TV_FRAME, fly);
    seen.push(rewards.showing);
    rewards.update(4, true, TV_FRAME, fly);
  }
  assert.deepEqual(seen, ["sighting", "sighting", "unlock"]);
  const fresh = new Notebook(null, "new");
  rewards.watch(fresh);
  fresh.grant("walk", 5, "fly", "picnic");
  rewards.update(4, true, TV_FRAME, fly);
  rewards.update(1 / 60, true, TV_FRAME, fly);
  assert.equal(rewards.showing, "stamp");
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
