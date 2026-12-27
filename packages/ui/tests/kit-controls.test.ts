import assert from "node:assert/strict";
import test from "node:test";
import { blankCanvas, writtenOn } from "../../../apps/web/tests/canvas.ts";
import { UiLayer } from "../src/cards/layer.ts";
import { Card, Glass, Group, Scrim, Sprite } from "../src/cards/quad.ts";
import { BookSpread } from "../src/kit/parts/book.ts";
import type { BookEntry } from "../src/kit/parts/book.ts";
import { Carousel } from "../src/kit/parts/carousel.ts";
import { Dialog } from "../src/kit/parts/dialog.ts";
import { Grid } from "../src/kit/parts/grid.ts";
import { ListRow, Slider, Stepper, Toggle } from "../src/kit/parts/row.ts";
import { Tabs } from "../src/kit/parts/tabs.ts";
import { Tile } from "../src/kit/parts/tile.ts";
import { Tooltip } from "../src/kit/parts/tooltip.ts";
import { CHAPTER_COLOR, COLOR, GLASS, RADIUS, SIZE, SPACE, TYPE } from "../src/kit/tokens.ts";
import { KIT_HIT, Kit, Surface } from "../src/kit/widget.ts";
import type { KitPoint, Widget } from "../src/kit/widget.ts";

const chapters = [
  { id: "meals", label: "Meals", icon: "chapter-meals", color: CHAPTER_COLOR.meals },
  { id: "feet", label: "Feet", icon: "chapter-feet", color: CHAPTER_COLOR.feet },
  { id: "air", label: "Air", icon: "chapter-air" },
] as const;

function screen(w = 854, h = 480) {
  const make = (width: number, height: number) => ({ width, height, getContext: blankCanvas });
  const layer = new UiLayer(make);
  layer.resize(w, h, w, h);
  const surface = new Surface(new Kit(layer, make), "screen");
  function frame(dt = 1 / 60) {
    surface.update(dt);
    layer.update(dt);
  }
  function settle() {
    for (let i = 0; i < 8; i++) frame(0.25);
    assert.equal(layer.drawn, 0);
    assert.equal(layer.moving, false);
  }
  function hit(x: number, y: number) {
    return layer.hitAt(x, y, 0, surface.owner)?.screen ?? null;
  }
  function part(x: number, y: number, id: string, index = 0) {
    const found = hit(x, y);
    assert.ok(found, `No hit at ${x},${y}`);
    assert.equal(found.kind, KIT_HIT);
    assert.equal(found.id, id);
    assert.equal(found.index, index);
    return { ...found };
  }
  function point(type: KitPoint["type"], x: number, y: number, dx = 0, dy = 0, tap = false) {
    return surface.point({ type, x, y, dx, dy, tap, hit: hit(x, y) });
  }
  function tap(x: number, y: number) {
    assert.equal(point("down", x, y), true);
    assert.equal(point("up", x, y, 0, 0, true), true);
  }
  return { layer, surface, frame, settle, hit, part, point, tap };
}

function centre(widget: Widget) {
  const { x, y, w, h } = widget.bounds({ x: 0, y: 0, w: 0, h: 0 });
  return [x + w / 2, y + h / 2] as const;
}

test("rows share layout and focus while toggles and sliders release arrows at the ends", () => {
  const { layer, surface, frame, settle, part, point, tap } = screen();
  const row = new ListRow(surface, "row", { label: "Place", icon: "home", value: "Picnic", chevron: true });
  const toggle = new Toggle(surface, "toggle", { label: "Weather", value: false });
  const stepper = new Stepper(surface, "stepper", { label: "View", choices: ["Follow", "Table", "Fly"], index: 0 });
  const slider = new Slider(surface, "slider", { label: "Speed", min: 0, max: 1, step: 0.25, value: 0 });
  const side = new ListRow(surface, "side", { label: "More", chevron: true });
  const events: (number | boolean | string)[] = [];
  row.onActivate = () => events.push("row");
  toggle.onChange = (v) => events.push(v);
  stepper.onChange = (i) => events.push(i);
  slider.onChange = (v) => events.push(v);
  [row, toggle, stepper, slider].forEach((item, i) => item.place(30, 30 + i * 66, 400));
  side.place(460, 96, 180);
  settle();
  assert.equal(row.root.h, SIZE.row);
  assert.equal(row.ringRadius, RADIUS.control);
  const label = layer.quads.find((q) => q instanceof Card && q.image.name === "screen:row:label");
  const value = layer.quads.find((q) => q instanceof Card && q.image.name === "screen:row:value")!;
  assert.equal(value.x + value.w, row.root.w - SPACE.lg);
  assert.equal(label?.x, SPACE.lg + 28 + SPACE.sm);
  assert.equal(part(60, 56, row.id).w, 400);
  tap(60, 56);
  row.label = "Table";
  row.value = "";
  frame();
  assert.ok(layer.drawn > 0);
  const chevron = layer.quads.find((q) => q instanceof Sprite && q.parent === row.root && q.visible && q.x > 200);
  assert.equal(chevron?.x, 400 - SPACE.lg - 24);

  surface.focusOn(row);
  surface.showFocus(true);
  assert.equal(surface.press("down"), "moved");
  assert.equal(surface.focus.current, toggle);
  assert.equal(surface.press("right"), "changed");
  assert.equal(toggle.value, true);
  assert.equal(surface.press("right"), "moved");
  assert.equal(surface.focus.current, side);
  surface.focusOn(toggle);
  assert.equal(surface.press("select"), "activated");
  assert.equal(toggle.value, false);
  assert.equal(surface.press("down"), "moved");
  assert.equal(surface.focus.current, stepper);
  assert.equal(surface.press("left"), "changed");
  assert.equal(stepper.index, 0);
  assert.equal(surface.press("right"), "changed");
  frame();
  assert.equal(layer.drawn, 1);
  assert.equal(surface.press("select"), "activated");
  assert.equal(stepper.index, 2);
  assert.equal(surface.press("right"), "changed");
  assert.equal(stepper.index, 2);
  assert.equal(surface.press("select"), "activated");
  assert.equal(stepper.index, 0);

  settle();
  part(224, 188, stepper.id, -1);
  part(399, 188, stepper.id, 1);
  tap(399, 188);
  assert.equal(stepper.index, 1);
  tap(224, 188);
  assert.equal(stepper.index, 0);
  tap(310, 188);
  assert.equal(stepper.index, 1);

  surface.focusOn(slider);
  surface.showFocus(true);
  assert.equal(surface.press("left"), "blocked");
  assert.equal(surface.press("right"), "changed");
  assert.equal(slider.value, 0.25);
  settle();
  const track = part(350, 254, slider.id, 1);
  const controlRight = slider.root.wx + (slider.root.w - SPACE.lg) * slider.root.wa;
  assert.ok(Math.abs(track.x + track.w - controlRight) < 0.01);
  tap(track.x + track.w * 0.5, 254);
  assert.equal(slider.value, 0.5);
  frame();
  const down = part(350, 254, slider.id, 1);
  point("down", 350, 254);
  frame(0.12);
  point("drag", down.x + down.w * 0.75, 254);
  assert.equal(slider.value, 0.75);
  point("drag", 500, 254);
  point("up", 500, 254);
  assert.equal(slider.value, 1);
  surface.focusOn(slider);
  surface.showFocus(true);
  assert.equal(slider.arrow("right", false), false);
  assert.deepEqual(events, ["row", true, false, 1, 2, 0, 1, 0, 1, 0.25, 0.5, 0.75, 1]);
  settle();
});

test("rows measure their content and stack at 280 with full-width control hits", () => {
  const { layer, surface, frame, settle, part, tap } = screen();
  const kit = surface.kit;
  const list = { label: "Where it lives", value: "Picnic table", icon: "home-places" } as const;
  const switchOptions = { label: "Show hints", value: true };
  const choices = { label: list.label, choices: ["Desk", list.value], index: 0 };
  const range = { label: "Light intensity", min: 0, max: 1, step: 0.25, value: 0.5 };
  const row = new ListRow(surface, "place", list);
  const toggle = new Toggle(surface, "hints", switchOptions);
  const stepper = new Stepper(surface, "place-picker", choices);
  const slider = new Slider(surface, "light", range);
  const rows = [row, toggle, stepper, slider];
  const heights = (width: number) => [
    ListRow.heightFor(kit, width, list), Toggle.heightFor(kit, width, switchOptions),
    Stepper.heightFor(kit, width, choices), Slider.heightFor(kit, width, range),
  ];
  function layOut(width: number) {
    let y = 12;
    assert.deepEqual(rows.map((item) => {
      item.place(30, y, width);
      y += item.root.h + SPACE.sm;
      assert.equal(item.heightFor(width), item.root.h);
      return item.root.h;
    }), heights(width));
    settle();
  }
  function card(widget: Widget, name: string) {
    const found = layer.quads.find((q) => q instanceof Card && q.image.name === `screen:${widget.id}:${name}`);
    assert.ok(found instanceof Card);
    return found;
  }
  function writing(card: Card) {
    const g = blankCanvas();
    card.image.paint(g, card.w, card.h, card.image.hits);
    return { ...writtenOn(g).at(-1), ink: g.fillStyle };
  }
  const label = card(row, "label");
  const value = card(row, "value");
  layOut(480);
  assert.deepEqual(heights(480), Array(4).fill(SIZE.row));
  assert.equal(label.y, value.y);
  assert.equal(writing(value).align, "right");
  part(30 + 480 - SPACE.lg - 16, stepper.root.y + SIZE.row / 2, stepper.id, 1);

  layOut(280);
  const stacked = SIZE.row + 34;
  assert.deepEqual(heights(280), [stacked, SIZE.row, stacked, stacked]);
  assert.equal(value.x, label.x);
  assert.equal(value.y, label.y + label.h);
  assert.equal(writing(label).text, list.label);
  assert.equal(writing(label).size, TYPE.body);
  assert.equal(writing(value).text, list.value);
  assert.equal(writing(value).align, "left");
  assert.equal(writing(value).ink, COLOR.inkSoft);

  const left = 30 + SPACE.lg;
  const right = 30 + 280 - SPACE.lg;
  const stepY = stepper.root.y + stacked * 0.75;
  part(left + 1, stepY, stepper.id, -1);
  part(right - 1, stepY, stepper.id, 1);
  part(left + 1, stepper.root.y + stacked / 4, stepper.id);
  tap(right - 16, stepY);
  assert.equal(stepper.index, 1);
  frame();
  assert.equal(layer.drawn, 1);
  const choice = card(stepper, "choice");
  assert.equal(choice.parent!.x + choice.w / 2, 140);
  assert.equal(writing(choice).text, list.value);
  frame();
  assert.equal(layer.drawn, 0);
  tap(left + 16, stepY);
  assert.equal(stepper.index, 0);

  const trackY = slider.root.y + stacked * 0.75;
  const track = part(left + 1, trackY, slider.id, 1);
  assert.equal(track.x, left);
  assert.equal(track.x + track.w, right);
  part(left + 1, slider.root.y + stacked / 4, slider.id);
  tap(right - 1, trackY);
  assert.equal(slider.value, 1);
  slider.ringInset = 5;
  surface.focusOn(slider);
  surface.showFocus(true);
  settle();
  const bounds = slider.bounds({ x: 0, y: 0, w: 0, h: 0 });
  const scale = bounds.w / slider.root.w;
  assert.ok(Math.abs(surface.ring.h - (stacked - 10) * scale) < 0.01);
  assert.ok(Math.abs(surface.ring.radius - RADIUS.control * scale) < 0.01);

  row.value = "";
  assert.equal(row.heightFor(280), SIZE.row);
  assert.equal(row.root.h, SIZE.row);
  assert.equal(value.visible, false);
});

test("tabs remember selection when returning from the grid and page edges keep lateral focus", () => {
  const { layer, surface, settle, frame, part, tap, point } = screen();
  const tabs = new Tabs(surface, "chapters", { tabs: chapters, selected: 1 }).place(40, 20, 420, 50);
  const grid = new Grid(surface, "grid", {
    count: 9, columns: 2, rows: 2, gap: 12,
    cell: (i, parent) => new Tile(surface, `entry:${i}`, { icon: "food-honey", label: `Entry ${i}` }, parent),
  }).place(60, 100, 380, 300);
  const selections: number[] = [];
  const pages: number[] = [];
  const entries: number[] = [];
  tabs.onChange = (i) => selections.push(i);
  grid.onPage = (i) => pages.push(i);
  grid.cells[0].onActivate = () => entries.push(0);
  settle();
  assert.equal(grid.pages, 3);
  assert.equal(tabs.widgets[1].root.x, tabs.widgets[0].root.w + SPACE.sm);
  assert.equal(grid.cells[0].root.x, grid.cells[2].root.x);
  assert.equal(grid.cells[1].root.y, grid.cells[0].root.y);
  assert.ok(grid.cells[2].root.y > grid.cells[0].root.y);
  assert.ok(layer.quads.some((q) => q instanceof Group && q.parent === grid.root && q.clipChildren));
  assert.equal(grid.cells[4].focusable, false);
  part(...centre(tabs.widgets[1]), tabs.widgets[1].id, 1);
  assert.equal(tabs.widgets[1].describe()?.selected, true);
  assert.equal(tabs.widgets[1].root.dy, 0, "selection alone doesn't lift a tab");
  part(...centre(grid.cells[0]), grid.cells[0].id);
  tap(...centre(grid.cells[0]));
  assert.deepEqual(entries, [0]);

  surface.focusOn(tabs.widgets[1]);
  surface.showFocus(true);
  settle();
  assert.equal(tabs.widgets[1].root.dy, -4, "focus lifts the selected tab");
  assert.equal(surface.press("left"), "moved");
  assert.equal(surface.focus.current, tabs.widgets[0]);
  assert.equal(surface.press("down"), "moved");
  assert.equal(surface.focus.current, grid.cells[0]);
  assert.equal(surface.press("up"), "moved");
  assert.equal(surface.focus.current, tabs.widgets[1]);
  assert.equal(surface.press("down"), "moved");
  grid.focusIndex(1);
  frame();
  const before = centre(grid.cells[1]);
  surface.press("right");
  assert.equal(grid.page, 1);
  assert.equal(surface.focus.current, grid.cells[4]);
  assert.equal(grid.cells[1].focusable, false);
  assert.equal(grid.cells[4].focusable, true);
  frame();
  assert.notEqual(centre(grid.cells[1])[0], before[0]);
  assert.equal(layer.drawn, 0);
  settle();
  part(...centre(grid.cells[4]), grid.cells[4].id);
  part(438, 150, grid.id);
  part(458, 238, grid.id, 1);
  tap(458, 238);
  assert.equal(grid.page, 2);
  assert.equal(surface.focus.current, grid.cells[8]);
  settle();

  point("wheel", ...centre(grid.cells[8]), 0, -10);
  assert.equal(grid.page, 1);
  settle();
  const [x, y] = centre(grid.cells[4]);
  point("down", x, y);
  point("drag", x + 55, y, 55);
  point("up", x + 55, y);
  assert.equal(grid.page, 0);
  assert.deepEqual(pages, [1, 2, 1, 0]);
  settle();

  tap(...centre(tabs.widgets[2]));
  assert.equal(tabs.selected, 2);
  assert.deepEqual(selections, [2]);
  surface.focusOn(grid.cells[0]);
  surface.showFocus(true);
  assert.equal(surface.press("up"), "moved");
  assert.equal(surface.focus.current, tabs.widgets[2]);
  settle();
});

test("follow-focus tabs select on navigation and tooltips stay inside the screen", () => {
  const { surface, frame, settle, hit } = screen(340, 480);
  const tabs = new Tabs(surface, "tabs", { tabs: chapters, selected: 0, followFocus: true }).place(40, 20, 240, 50);
  const tip = new Tooltip(surface, "tip");
  const selections: number[] = [];
  tabs.onChange = (i) => selections.push(i);
  surface.focusOn(tabs.widgets[0]);
  surface.showFocus(true);
  frame();
  assert.equal(surface.press("right"), "moved");
  assert.equal(tabs.selected, 1);
  assert.deepEqual(selections, [1]);
  tip.showFor({ x: 315, y: 70, w: 20, h: 24 }, "A note");
  settle();
  assert.equal(tip.label.root.y, 70 + 24 + SPACE.sm);
  assert.ok(tip.label.root.x + tip.label.root.w <= 340 - SPACE.sm);
  assert.equal(hit(tip.label.root.wx + 5, tip.label.root.wy + 5), null);
  tip.showFor({ x: 0, y: 453, w: 20, h: 20 }, "Another note");
  settle();
  assert.equal(tip.label.root.y, 453 - SIZE.labelPill - SPACE.sm);
  assert.equal(tip.label.root.x, SPACE.sm);
  tip.hide();
  settle();
  assert.equal(tip.label.root.opacity, 0);
});

test("carousel centres a choice, activates it, and reuses bubbles without redrawing during motion", () => {
  const { surface, layer, settle, frame, part, tap, hit } = screen();
  const items = [
    { id: "honey", icon: "food-honey", label: "Honey" },
    { id: "sugar", icon: "food-sugar", label: "Sugar", tint: GLASS.jelly },
    { id: "jam", icon: "food-jam", label: "Jam" },
    { id: "berry", icon: "food-berry", label: "Berry" },
  ] as const;
  const carousel = new Carousel(surface, "hand", { items, index: 1 }).place(200, 100, 220, 64);
  const changes: number[] = [];
  const actions: number[] = [];
  carousel.onChange = (i) => changes.push(i);
  carousel.onActivate = (i) => actions.push(i);
  settle();
  const bubble = surface.widgets.get("hand:item:0")!;
  part(310, 132, "hand", 1);
  part(242, 132, "hand", 0);
  part(378, 132, "hand", 2);
  assert.equal(hit(446, 132), null);
  assert.equal(bubble.root.scale, 0.72);
  assert.equal(bubble.root.opacity, 0.55);
  tap(378, 132);
  assert.equal(carousel.index, 2);
  frame();
  assert.equal(layer.drawn, 0);
  settle();
  part(310, 132, "hand", 2);
  tap(310, 132);
  surface.focusOn(carousel);
  surface.showFocus(true);
  assert.equal(surface.press("select"), "activated");
  assert.equal(surface.press("right"), "changed");
  assert.equal(surface.press("right"), "changed");
  assert.deepEqual(changes, [2, 3]);
  assert.deepEqual(actions, [2, 2]);
  settle();
  const quads = layer.quads.length;
  carousel.setItems(items.slice(1, 3), 0);
  settle();
  assert.equal(layer.quads.length, quads);
  assert.equal(surface.widgets.get(bubble.id), bubble);
  part(310, 132, "hand", 0);
  carousel.setItems([], 0);
  settle();
  assert.equal(carousel.focusable, false);
  assert.equal(hit(310, 132), null);
});

test("book lays out two ruled pages or one portrait page and updates entry content without motion redraws", () => {
  const { surface, layer, settle, frame, part, tap } = screen();
  const photo = layer.icon("notebook-photo", 90, 60, (g, w, h) => g.fillRect(0, 0, w, h));
  const entries: BookEntry[] = Array.from({ length: 19 }, (_, i) => ({
    id: `note:${i}`,
    icon: "food-honey",
    label: i === 0 ? "? ? ?" : "Honey",
    stars: 3,
    state: i === 0 ? "unseen" : i === 1 ? "photographed" : "seen",
    photo: i === 1 ? photo : undefined,
  }));
  const book = new BookSpread(surface, "book", { chapters, count: "18/19", entries }).place(30, 25, 794, 430);
  const selected: number[] = [];
  const opened: number[] = [];
  book.onChapter = (i) => selected.push(i);
  book.onEntry = (i) => opened.push(i);
  settle();
  const left = layer.quads.find((q) => q instanceof Card && q.image.name === "screen:book:left")! as Card;
  const right = layer.quads.find((q) => q instanceof Card && q.image.name === "screen:book:right")! as Card;
  assert.equal(left.visible && right.visible, true);
  assert.equal(left.x + left.w, right.x);
  assert.equal(book.grid.pages, 2);
  const cells = book.grid.cells;
  assert.equal(cells[0].root.y, cells[5].root.y);
  assert.ok(cells[6].root.y > cells[0].root.y);
  assert.ok(cells[3].root.x - cells[2].root.x > cells[2].root.x - cells[1].root.x);
  const unseen = layer.quads.find((q) => q instanceof Sprite && q.parent === cells[0].root && q.visible) as Sprite;
  assert.ok(unseen.tintR < 0.1 && unseen.opacity < 0.5);
  assert.equal(layer.quads.filter((q) => q instanceof Sprite && q.parent === cells[1].root && q.visible).length, 5);
  const picture = layer.quads.find((q) => q instanceof Sprite && q.parent === cells[1].root && q.image === photo);
  assert.ok(picture);
  assert.ok(Math.abs(picture.w / picture.h - 1.5) < 0.001);
  const frameColor = layer.quads.find((q) => q instanceof Glass && q.parent === cells[2].root);
  assert.equal(frameColor?.tintG, GLASS.body[1]);
  const chapterAccents = layer.quads.filter((q) => q instanceof Scrim && q.parent === book.tabs.widgets[0].root);
  assert.equal(chapterAccents.length, 2);
  assert.ok(chapterAccents.every((q) => q.visible && q.tintG === book.tabs.selectedColor[1]));
  const dots = layer.quads.filter((q) => q instanceof Scrim && q.parent?.parent === book.grid.root);
  assert.equal(dots.length, 2);
  assert.ok(dots.every((q) => q.wy >= left.wy + left.h + SPACE.md));
  part(...centre(cells[1]), cells[1].id, 1);
  tap(...centre(cells[1]));
  tap(...centre(book.tabs.widgets[1]));
  assert.deepEqual(opened, [1]);
  assert.deepEqual(selected, [1]);
  frame();
  assert.equal(layer.drawn, 0);

  book.grid.focusIndex(6);
  layer.resize(375, 650, 375, 650);
  book.place(8, 12, 359, 600);
  settle();
  assert.equal(right.visible, false);
  assert.equal(book.grid.pages, 4);
  assert.equal(book.grid.cells[0].root.y, book.grid.cells[1].root.y);
  assert.ok(book.grid.cells[2].root.y > book.grid.cells[0].root.y);
  assert.equal(surface.focus.current, book.grid.cells[6]);
  assert.equal(book.grid.page, 1);

  const first = book.grid.cells[0];
  book.setEntries(entries.slice(0, 2), "1/2");
  settle();
  assert.equal(book.count, "1/2");
  assert.equal(book.grid.pages, 1);
  assert.equal(book.grid.cells[0], first);
  assert.equal(book.grid.cells.length, 2);
  assert.equal(surface.widgets.has("book:entry:6"), false);
  assert.equal(surface.focus.current, first);
});

test("semantics read the same tab, stepper, slider and switch state their actions change", () => {
  const { surface } = screen();
  const tabs = new Tabs(surface, "chapter", { tabs: chapters, selected: 0 });
  const pages = new Group();
  surface.kit.layer.add(pages, surface.content);
  const stepper = new Stepper(surface, "pace", { label: "Pace", choices: ["Slow", "Fast", "Lively"], index: 0 }, pages);
  const slider = new Slider(surface, "size", { label: "Size", min: 0, max: 100, step: 5, value: 45 }, pages);
  const toggle = new Toggle(surface, "detail", { label: "Details", value: false }, pages);
  const find = (id: string) => surface.describe().find((item) => item.id === id);

  const meal = find("chapter:meals");
  assert.equal(meal?.kind, "tab");
  assert.equal(meal?.selected, true);
  assert.equal(meal?.position, 1);
  assert.equal(meal?.size, 3);
  assert.equal(surface.access({ id: "chapter:air", action: "activate" }), true);
  assert.equal(surface.focus.current, tabs.widgets[2]);
  assert.equal(tabs.selected, 2);
  assert.equal(find("chapter:air")?.selected, true);
  assert.equal(find("chapter:meals")?.selected, false);

  const values: number[] = [];
  stepper.onChange = (value) => values.push(value);
  surface.access({ id: stepper.id, action: "value", value: 2 });
  assert.deepEqual(values, [2]);
  assert.deepEqual(find(stepper.id)?.options, ["Slow", "Fast", "Lively"]);
  assert.equal(find(stepper.id)?.value, 2);
  surface.access({ id: slider.id, action: "value", value: 73 });
  assert.equal(find(slider.id)?.value, 75);
  surface.access({ id: toggle.id, action: "activate" });
  assert.equal(find(toggle.id)?.checked, true);
  toggle.enabled = false;
  assert.equal(find(toggle.id)?.disabled, true);
  assert.equal(surface.access({ id: toggle.id, action: "activate" }), false);
  assert.equal(toggle.value, true);

  pages.visible = false;
  assert.equal(find(stepper.id), undefined);
  assert.equal(surface.access({ id: slider.id, action: "value", value: 50 }), false);
});

test("dialog semantics describe a modal and reject its action once closing begins", () => {
  const { surface } = screen();
  const dialog = new Dialog(surface.kit, surface.owner);
  dialog.open({ text: "Remove this print?", actionLabel: "Remove", cancel: "Cancel" });
  const access = dialog.accessSurface;
  assert.equal(access.semanticModal, true);
  assert.equal(dialog.accessBody, "Remove this print?");
  assert.equal(access.describe().find((item) => item.id === "dialog-action")?.name, "Remove");
  let removed = false;
  dialog.action.onActivate = () => { removed = true; };
  access.access({ id: "dialog-cancel", action: "activate" });
  assert.equal(dialog.isOpen, true);
  assert.equal(access.describe().find((item) => item.id === "dialog-action")?.disabled, true);
  assert.equal(access.access({ id: "dialog-action", action: "activate" }), false);
  assert.equal(removed, false);
});
