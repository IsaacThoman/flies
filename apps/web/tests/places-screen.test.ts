import assert from "node:assert/strict";
import { test } from "node:test";
import { frameFor, TV_FRAME } from "../src/display.ts";
import { availablePlaces } from "../src/instrument.ts";
import { PLACES } from "../src/places/catalog.ts";
import type { PlaceId } from "../src/places/catalog.ts";
import { screenRig } from "./shell-rig.ts";

const photo = { width: 320, height: 180 } as HTMLImageElement;

test("each edition loads only its own postcards and rejects stale commands for unavailable places", () => {
  const editions = {
    web: ["lab"],
    tv: ["lab", "picnic", "windowsill"],
    full: ["lab", "picnic", "windowsill", "restaurant"],
  };
  for (const edition of ["web", "tv", "full"] as const) {
    const requested: PlaceId[] = [];
    const choices: PlaceId[] = [];
    const screen = screenRig(TV_FRAME, { here: "greenhouse" }).shelf(edition, {
      loadPostcard: async (place) => { requested.push(place); return photo; },
      choose: (place) => choices.push(place),
    });
    assert.deepEqual(requested, editions[edition]);
    assert.equal(screen.focusId, "place:lab");
    for (const { id } of PLACES) if (!editions[edition].includes(id)) {
      assert.equal(screen.access({ action: "activate", id: "place:" + id }), false);
    }
    screen.press("select", false);
    assert.deepEqual(choices, ["lab"]);
  }
  assert.deepEqual([...availablePlaces("rooms")].sort(), PLACES.map(({ id }) => id).sort());
});

test("a failed photograph leaves its postcard usable and only that image retries on return", async () => {
  const requested: PlaceId[] = [];
  const choices: PlaceId[] = [];
  const { shelf, step } = screenRig();
  const screen = shelf("full", {
    loadPostcard: async (id) => {
      const first = !requested.includes(id);
      requested.push(id);
      if (first && id === "picnic") throw new Error("offline");
      return photo;
    },
    choose: (place) => choices.push(place),
  });
  const places = availablePlaces("full");
  screen.enter();
  assert.deepEqual(requested, places, "re-entering while the pictures are pending keeps the same requests");
  await Promise.resolve();
  step(screen);
  screen.press("right", false);
  screen.press("select", false);
  assert.deepEqual(choices, ["picnic"]);
  screen.enter();
  assert.deepEqual(requested, [...places, "picnic"]);
  await Promise.resolve();
  step(screen);
  screen.enter();
  assert.deepEqual(requested, [...places, "picnic"]);
});

test("rapid arrows on a narrow phone choose the intended print before its scroll settles", () => {
  const frame = frameFor(320, 568, undefined, true);
  const places = availablePlaces("full");
  for (const [from, here] of places.entries()) {
    const choices: PlaceId[] = [];
    const { shelf, step, tap } = screenRig(frame, { here, glyphs: "remote" });
    const screen = shelf("full", { choose: (place) => choices.push(place) });
    for (const [to, place] of places.entries()) {
      screen.enter();
      for (let i = 0; i < Math.abs(to - from); i++) screen.press(to > from ? "right" : "left", i > 0);
      assert.equal(screen.focusId, "place:" + place);
      screen.press("select", false);
      assert.deepEqual(choices.splice(0), [place]);
      step(screen, 60);
      tap(screen, "place:" + place);
      assert.deepEqual(choices.splice(0), [place]);
    }
  }
});
