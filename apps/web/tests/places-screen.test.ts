import assert from "node:assert/strict";
import { test } from "node:test";
import { Kit, UiLayer } from "@fly/ui";
import { frameFor, TV_FRAME, uiPageSize, uiPixelsFor } from "../src/display.ts";
import { PLACES } from "../src/places/catalog.ts";
import type { PlaceId } from "../src/places/catalog.ts";
import { placeCards, placesLayout } from "../src/ui/screens/places-model.ts";
import { PlacesScreen, openPlaces } from "../src/ui/screens/places.ts";
import { blankCanvas } from "./canvas.ts";

test("all places are immediately available and mark home and current location", () => {
  const cards = placeCards("greenhouse", "picnic");
  assert.deepEqual(cards.map(({ id }) => id), PLACES.map(({ id }) => id));
  assert.equal(cards.find(({ home }) => home)?.id, "greenhouse");
  assert.equal(cards.find(({ here }) => here)?.id, "picnic");
});

function setup(shape = TV_FRAME) {
  const events: string[] = [];
  const host = {
    shape, glyphs: true, placesAvailable: true,
    settings: { place: "picnic" as PlaceId }, here: "picnic" as PlaceId,
    travelTo: (id: PlaceId) => events.push(`travel:${id}`),
    makeHome: (id: PlaceId) => { host.settings.place = id; events.push(`home:${id}`); },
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

test("place focus opens travel and home actions for every place and returns to the postcard on Back", () => {
  const { screen, paint, focus, events, host } = setup();
  openPlaces({ open: (id) => assert.equal(id, screen.id) });
  assert.equal(focus(), "places:picnic");
  screen.press("right", false);
  assert.equal(focus(), "places:windowsill");
  screen.press("select", false);
  assert.equal(focus(), "places:travel");
  assert.match(screen.accessBody ?? "", /Windowsill/i);
  assert.deepEqual(screen.accessSurface.describe().map(({ name }) => name), ["Close postcard", "Travel", "Make home"]);
  for (let i = 0; i < 90; i++) paint();
  screen.press("back", false);
  assert.equal(focus(), "places:windowsill");
  for (let i = 0; i < 90; i++) paint();
  screen.press("right", false);
  assert.equal(focus(), "places:lab");
  screen.press("select", false);
  assert.equal(focus(), "places:travel");
  assert.deepEqual(screen.accessSurface.describe().map(({ name }) => name), ["Close postcard", "Travel", "Make home"]);
  for (let i = 0; i < 90; i++) paint();
  screen.press("back", false);
  assert.equal(focus(), "places:lab");
  assert.deepEqual(events, []);
  screen.press("left", false);
  screen.press("select", false);
  for (let i = 0; i < 90; i++) paint();
  screen.press("left", false);
  assert.equal(focus(), "places:make-home");
  screen.press("select", false);
  assert.deepEqual(events, ["home:windowsill"]);
  assert.equal(host.settings.place, "windowsill");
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
  assert.equal(focus(), "places:lab");
  screen.press("left", false);
  assert.equal(focus(), "places:picnic");
});
