import assert from "node:assert/strict";
import { test } from "node:test";
import { Card, Kit, SIZE, UiLayer } from "@fly/ui";
import { TV_FRAME, frameFor } from "../src/display.ts";
import type { PhotoAssessment } from "../src/journal/framing.ts";
import { Journal, SMALL, memoryShelf } from "../src/journal/store.ts";
import type { Entry } from "../src/journal/store.ts";
import { Notebook } from "../src/notebook/notebook.ts";
import { adjacentPrint, albumEntries, albumLayout, attachChoices, printIcon, printLinks } from "../src/ui/screens/album-model.ts";
import { safeRect } from "../src/ui/layout.ts";
import { AlbumScreen } from "../src/ui/screens/album.ts";
import { blankCanvas } from "./canvas.ts";

const score = { stars: 2, inFrame: true, fill: 0.4, size: 1, facing: 0.2, visibility: 1, sharpness: 0.6 } as const;
function print(id: string, at: number, key = "", assessment?: PhotoAssessment): Entry {
  return { id, kind: key ? "notebook" : "photo", key, label: "", at, place: "picnic", w: 120, h: 70, size: 50, assessment };
}

test("the album keeps reverse save order, including ties and firsts with only an icon", () => {
  const a = print("a", 1);
  const b = { ...print("b", 2, "meal:sugar"), size: 0 };
  const c = print("c", 3);
  const d = print("d", 3, "place:picnic");
  assert.deepEqual(albumEntries([a, b, c, d], "all"), [d, c, b, a]);
  assert.deepEqual(albumEntries([a, b, c, d], "photos"), [c, a]);
  assert.deepEqual(albumEntries([a, b, c, d], "firsts"), [d, b]);
  assert.equal(printIcon(b), "food-sugar");
});

test("the viewer pages within the selected filter and stops at each end", () => {
  const older = print("old", 1);
  const newer = print("new", 3);
  const entries = albumEntries([older, print("between", 2, "meal:sugar"), newer], "photos");
  assert.equal(adjacentPrint(entries, newer.id, 1), older);
  assert.equal(adjacentPrint(entries, older.id, -1), newer);
  assert.equal(adjacentPrint(entries, older.id, 1), undefined);
  assert.equal(adjacentPrint(entries, newer.id, -1), undefined);
  assert.equal(adjacentPrint(entries, "removed", 1), undefined);
});

test("attachment choices preserve the shutter ranking and offer only known upgrades", () => {
  const book = new Notebook(null, "fly");
  book.grant("meal:sugar", 1, "fly", "picnic");
  book.grant("meal:honey", 2, "fly", "picnic");
  book.grant("meal:jam", 3, "fly", "picnic");
  book.photograph("meal:sugar", "another", 2);
  const photo = print("own", 5, "", { score, matches: ["meal:jam", "meal:sugar", "meal:honey", "place:lab", "unrecognized"] });
  assert.deepEqual(attachChoices(photo, book.state).map((row) => row.id), ["meal:jam", "meal:honey"]);
  assert.deepEqual(attachChoices({ ...photo, size: 0 }, book.state), []);
  assert.deepEqual(attachChoices({ ...photo, kind: "notebook" }, book.state), []);
  assert.deepEqual(attachChoices(print("older", 1), book.state), []);
});

test("prints link to their witness and existing best-photo entries by identity", () => {
  const book = new Notebook(null, "fly");
  book.importGrant("meal:sugar", 1, "other", "picnic", ["other", "witness"]);
  book.grant("meal:honey", 2, "fly", "picnic");
  book.photograph("meal:sugar", "own", 2);
  book.photograph("meal:honey", "own", 3);
  assert.deepEqual(printLinks(print("witness", 1, "meal:sugar"), "other", book.state).map((row) => row.id), ["meal:sugar"]);
  assert.deepEqual(printLinks(print("witness", 1, "meal:sugar"), "fly", book.state), []);
  assert.deepEqual(printLinks(print("own", 3), "fly", book.state).map((row) => row.id), ["meal:sugar", "meal:honey"]);
  assert.equal(printLinks(print("own", 3), "other", book.state).length, 2);
  assert.equal(printIcon(print("b", 2, "notebook:meal:sugar")), "food-sugar");
});

for (const [name, frame] of [
  ["television", TV_FRAME], ["desktop", frameFor(1440, 900)],
  ["phone upright", frameFor(393, 852, { top: 47, right: 0, bottom: 34, left: 0 }, true)],
  ["phone sideways", frameFor(852, 393, { top: 0, right: 47, bottom: 21, left: 47 }, true)],
  ["tablet", frameFor(1194, 834, undefined, true)],
] as const) {
  test(`album has room for prints and stays inside the safe area on ${name}`, () => {
    const pane = albumLayout(frame);
    const safe = safeRect(frame);
    assert.ok(pane.columns >= 2 && pane.rows >= 1);
    assert.ok(pane.x >= safe.x && pane.y >= safe.y);
    assert.ok(pane.x + pane.w <= safe.x + safe.w && pane.y + pane.h <= safe.y + safe.h);
  });
}

test("a short landscape viewer keeps notebook links and removal apart, and a link swipe stays in the viewer", async () => {
  const shape = frameFor(568, 320, { top: 0, right: 0, bottom: 21, left: 0 }, true);
  const { width, height } = shape.design;
  const make = (w: number, h: number) => ({ width: w, height: h, getContext: blankCanvas });
  const layer = new UiLayer(make);
  layer.resize(width, height, width, height);
  const notebook = new Notebook(null, "fly");
  const journal = await Journal.open(memoryShelf(), "fly", SMALL.budget, notebook);
  const picture = { url: "data:image/jpeg;base64,/9j/", w: 160, h: 90 };
  await journal.add({ ...print("old", 1), picture });
  const photo = await journal.add({ ...print("new", 2, "", { score, matches: ["meal:sugar", "meal:honey"] }), picture });
  assert.ok(photo);
  for (const id of ["meal:sugar", "meal:honey"]) {
    notebook.grant(id, 0, "fly", "picnic");
    notebook.photograph(id, photo.id, score.stars);
  }
  const screen = new AlbumScreen(new Kit(layer, make), {
    shape, notebook, journal, glyphs: null, notebookAlbum: "fly", canSavePictures: true, canSharePictures: false,
    notebookFlyName: () => "Clover", openNotebookEntry: () => {}, attachPicture: async () => false, back: () => {}, openPhotoMode: () => {},
  });
  screen.enter();
  screen.start(photo.id);
  const advance = () => {
    for (let i = 0; i < 60; i++) {
      screen.update(1 / 60);
      layer.update(1 / 60);
    }
  };
  advance();
  assert.match(screen.accessBody, /Picnic table. Clover. 2 of 3 stars/);
  assert.match(screen.accessBody, /Steady 60 percent/);
  assert.ok(screen.accessSurface.describe().some(({ name }) => name === "Next print"));
  const hit = (id: string) => {
    for (const quad of layer.quads) {
      if (quad.culled || (quad as Card).hits?.at(quad.w / 2, quad.h / 2)?.id !== id) continue;
      const x = quad.wx + quad.wa * quad.w / 2;
      const y = quad.wy + quad.wd * quad.h / 2;
      const h = layer.hitAt(x, y, 0, "album");
      if (h?.screen.id === id) return { ...h.screen };
    }
    assert.fail(`no target for ${id}`);
  };
  const first = hit("album:link:0");
  const remove = hit("album:remove");
  assert.ok(first.y + first.h <= remove.y, "the link stops above the action row");
  const pager = hit("album:links");
  assert.ok(pager.w >= SIZE.target && pager.h >= SIZE.target);

  const x = first.x + first.w / 2;
  const y = first.y + first.h / 2;
  screen.point({ type: "down", x, y, dx: 0, dy: 0, tap: false, hit: first });
  screen.point({ type: "drag", x: x - 55, y, dx: -55, dy: 0, tap: false, hit: first });
  screen.point({ type: "up", x: x - 55, y, dx: -55, dy: 0, tap: false, hit: null });
  advance();
  assert.equal(hit("album:link:1").id, "album:link:1");
  assert.ok(screen.showing(photo.id, "fly"));
  assert.equal(layer.drawn, 0);
});
