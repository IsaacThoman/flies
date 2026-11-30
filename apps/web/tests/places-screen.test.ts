import assert from "node:assert/strict";
import { test } from "node:test";
import { Kit, UiLayer } from "@fly/ui";
import { frameFor, TV_FRAME, uiPageSize, uiPixelsFor } from "../src/display.ts";
import { CATALOG } from "../src/notebook/catalog.ts";
import { Notebook, UNLOCKS } from "../src/notebook/notebook.ts";
import type { PlaceId } from "../src/places/catalog.ts";
import { placeCards, placesLayout } from "../src/ui/screens/places-model.ts";
import { PlacesScreen, openPlaces } from "../src/ui/screens/places.ts";
import { blankCanvas } from "./canvas.ts";

const savedHome = "greenhouse";

test("place envelopes follow ordinary sighting thresholds and honour existing homes and unlocks", () => {
  const notebook = new Notebook(null, "fly");
  const locked = () => Object.fromEntries(placeCards(notebook, savedHome, "picnic").map((card) => [card.id, card.locked]));
  assert.deepEqual(locked(), { picnic: 0, kitchen: 6, windowsill: 13, greenhouse: 0, lab: 24, restaurant: 30 });
  const tied = new Set(UNLOCKS.flatMap((rule) => rule.after ?? []));
  const ordinary = CATALOG.filter(({ id, rarity, quiet }) => rarity !== "rare" && !quiet && !tied.has(id));
  for (const { id } of ordinary.slice(0, 5)) notebook.grant(id, 1, "fly", "picnic");
  notebook.grant(CATALOG.find(({ rarity }) => rarity === "rare")!.id, 1, "fly", "picnic");
  notebook.grant("walk", 1, "fly", "picnic");
  assert.equal(locked().kitchen, 6);
  notebook.grant(ordinary[5].id, 1, "fly", "picnic");
  assert.equal(locked().kitchen, 0);
  notebook.unlock("lab");
  assert.equal(locked().lab, 0);
  const cards = placeCards(notebook, savedHome, "picnic");
  assert.equal(cards.find(({ home }) => home)?.id, savedHome);
  assert.equal(cards.find(({ here }) => here)?.id, "picnic");
});

function setup(shape = TV_FRAME) {
  const notebook = new Notebook(null, "fly");
  notebook.unlock("kitchen");
  const events: string[] = [];
  const host = {
    shape, notebook, glyphs: true, placesAvailable: true,
    settings: { place: "picnic" as PlaceId }, here: "picnic" as PlaceId,
    travelTo: (id: PlaceId) => events.push(`travel:${id}`),
    makeHome: (id: PlaceId) => { host.settings.place = id; events.push(`home:${id}`); },
    takePlaceReveal: () => false,
    back: () => events.push("back"),
  };
  const make = (width: number, height: number) => ({ width, height, getContext: blankCanvas });
  const layer = new UiLayer(make);
  const pixels = shape === TV_FRAME ? { width: 1280, height: 720 }
    : uiPixelsFor(shape, shape.design.width * shape.unit, shape.design.height * shape.unit, 2);
  const page = uiPageSize(pixels);
  layer.resize(shape.design.width, shape.design.height, pixels.width, pixels.height, page.width, page.height);
  const screen = new PlacesScreen(new Kit(layer, make), host, async () => new Promise(() => {}));
  const paint = () => { screen.update(1 / 60); layer.update(1 / 60); };
  screen.enter();
  const state: DOMStringMap = {};
  const focus = () => { screen.publish(state); return state.placesFocus; };
  for (let i = 0; i < 90; i++) paint();
  return { screen, host, paint, focus, events };
}

test("place focus opens travel and home actions and returns to the postcard on Back", () => {
  const { screen, paint, focus, events, host } = setup();
  openPlaces({ open: (id) => assert.equal(id, screen.id) });
  assert.equal(focus(), "places:picnic");
  const locked = screen.accessSurface.describe().find(({ id }) => id === "places:windowsill");
  assert.equal(locked?.disabled, true);
  assert.equal(locked.description, "Locked. Opens at 13 sightings");
  assert.equal(screen.accessSurface.access({ id: locked.id, action: "activate" }), false);
  screen.press("right", false);
  assert.equal(focus(), "places:kitchen");
  screen.press("select", false);
  assert.equal(focus(), "places:travel");
  assert.match(screen.accessBody ?? "", /Kitchen/i);
  assert.deepEqual(screen.accessSurface.describe().map(({ name }) => name), ["Close postcard", "Travel", "Make home"]);
  for (let i = 0; i < 90; i++) paint();
  screen.press("back", false);
  assert.equal(focus(), "places:kitchen");
  for (let i = 0; i < 90; i++) paint();
  screen.press("right", false);
  assert.equal(focus(), "places:windowsill");
  screen.press("select", false);
  assert.equal(focus(), "places:windowsill");
  assert.deepEqual(events, []);
  screen.press("left", false);
  screen.press("select", false);
  for (let i = 0; i < 90; i++) paint();
  screen.press("left", false);
  assert.equal(focus(), "places:make-home");
  screen.press("select", false);
  assert.deepEqual(events, ["home:kitchen"]);
  assert.equal(host.settings.place, "kitchen");
});

test("the phone grid turns at the edge and sizes within safe areas", () => {
  const shape = frameFor(390, 844, { top: 48, bottom: 34, left: 0, right: 0 }, true);
  const layout = placesLayout(shape);
  assert.equal(layout.columns, 1);
  assert.ok(layout.y > shape.safe.top);
  assert.ok(layout.y + layout.h < shape.design.height - shape.safe.bottom);
  const { screen, focus } = setup(shape);
  assert.equal(focus(), "places:picnic");
  screen.press("right", false);
  assert.equal(focus(), "places:windowsill");
  screen.press("left", false);
  assert.equal(focus(), "places:picnic");
});
