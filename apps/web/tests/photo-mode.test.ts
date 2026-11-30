import assert from "node:assert/strict";
import { test } from "node:test";
import type { FramingScore } from "../src/journal/framing.ts";
import { TV_FRAME } from "../src/display.ts";
import type { Entry } from "../src/journal/store.ts";
import { Notebook } from "../src/notebook/notebook.ts";
import { framingHint, photoOffer } from "../src/ui/screens/photo-model.ts";
import { PhotoMode } from "../src/ui/screens/photo.ts";
import { kitRig } from "./shell-rig.ts";

const score: FramingScore = {
  stars: 3, inFrame: true, fill: 0.28, size: 0.65, facing: 0.65, visibility: 0.99, sharpness: 0.9,
};

test("the framing hint only warms when the fly is visible, in frame and large enough", () => {
  assert.equal(framingHint({ ...score, visibility: 0.29 }), "hidden");
  assert.equal(framingHint({ ...score, visibility: 0.59 }), "searching");
  assert.equal(framingHint({ ...score, size: 0.29 }), "searching");
  assert.equal(framingHint({ ...score, inFrame: false }), "searching");
  assert.equal(framingHint({ ...score, size: 0.64 }), "close");
  assert.equal(framingHint({ ...score, facing: 0.64 }), "close");
  assert.equal(framingHint({ ...score, visibility: 0.98 }), "close");
  assert.equal(framingHint(score), "ready");
  assert.equal(framingHint({ ...score, sharpness: 0 }), "ready", "motion has no bearing on the framing cue");
});

test("Photo mode mirrors framing and routes zoom and Back through the surface", () => {
  const { kit } = kitRig();
  const actions: (string | number)[] = [];
  const photo = new PhotoMode(kit, {
    zoom: (direction) => actions.push(direction), back: () => actions.push("back"),
    snap: () => actions.push("snap"), album() {}, refused() {}, changed() {},
  });
  photo.layout(TV_FRAME);
  photo.enter(false);
  photo.hint(framingHint(score));
  assert.equal(photo.accessBody, "Fly framed");
  assert.equal(photo.surface.describe().find((item) => item.name === "Take a photo")?.disabled, true);
  assert.equal(photo.surface.access({ id: "photo-near", action: "activate" }), true);
  assert.equal(photo.surface.focus.current?.id, "photo-near");
  assert.equal(photo.surface.access({ id: "photo-back", action: "activate" }), true);
  assert.deepEqual(actions, [-1, "back"]);
});

test("the print offers the highest ranked eligible entry and marks first photos New", () => {
  const book = new Notebook(null, "fly");
  const print: Entry = {
    kind: "photo", key: "", label: "", id: "own", at: 3, place: "picnic", w: 120, h: 70, size: 50,
    assessment: { score, matches: ["meal:jam", "meal:sugar", "meal:honey"] },
  };
  book.importGrant("meal:sugar", 1, "fly", "picnic");
  book.importGrant("meal:honey", 2, "fly", "picnic");
  const offer = () => photoOffer(print, book.state);
  assert.equal(offer()?.entry.id, "meal:sugar");
  assert.equal(offer()?.fresh, true);
  assert.equal(book.photograph("meal:sugar", "sugar", 2), true);
  assert.equal(offer()?.entry.id, "meal:sugar");
  assert.equal(offer()?.fresh, false);
  assert.equal(book.photograph("meal:sugar", "better", 3), true);
  assert.equal(offer()?.entry.id, "meal:honey");
  assert.equal(offer()?.fresh, true);
  assert.equal(book.photograph("meal:honey", "honey", 3), true);
  assert.equal(offer()?.entry.id, "meal:sugar", "a favourite can be pinned even without a higher score");
  assert.equal(offer()?.fresh, false);
  assert.equal(photoOffer({ ...print, size: 0 }, book.state), null);
  assert.equal(photoOffer({ ...print, assessment: undefined }, book.state), null);
});
