import assert from "node:assert/strict";
import { test } from "node:test";
import type { TextEntry, TextRequest } from "@fly/contracts";
import { TV_FRAME } from "../src/display.ts";
import { NameCard } from "../src/ui/shell/name-card.ts";
import { kitRig } from "./shell-rig.ts";

/** A keyboard that types what it is told, and says when it is done. */
function keys() {
  let ended: "done" | "cancel" | null = null;
  const entry = {
    active: null as string | null,
    value: "",
    caret: 0,
    begin(request: TextRequest) { this.active = request.id; this.value = request.value; this.caret = request.value.length; },
    end() { this.active = null; },
    take() { const e = ended; ended = null; if (e) this.active = null; return e; },
    type(value: string) { this.value = value; this.caret = value.length; },
    finish() { ended = "done"; },
  };
  return entry as TextEntry & typeof entry;
}

test("one press keeps the suggested name, and assistive tech reads the card through the kit", () => {
  const { kit, step } = kitRig();
  const card = new NameCard(kit, keys());
  card.layout(TV_FRAME.design.width, TV_FRAME.design.height, TV_FRAME.safe);
  let kept = "";
  card.onKeep = (name) => { kept = name; };
  card.open("Pip", false);
  step((dt) => card.update(dt), 30);
  assert.deepEqual(card.surface.describe().map((i) => [i.id, i.kind, i.name]), [
    ["name-field", "text", "Fly name"],
    ["name-type", "action", "Type another name"],
    ["name-keep", "action", "Keep Pip"],
  ]);
  assert.equal(card.surface.describe().find((i) => i.id === "name-field")?.value, "Pip");
  assert.equal(card.focusId, "name-keep");
  card.press("select");
  assert.equal(kept, "Pip");
  step((dt) => card.update(dt), 60);
  assert.equal(card.isOpen, false);
});

test("a typed name shows on the card as it is typed, and the check keeps it; Back keeps what is shown", () => {
  const { kit, step } = kitRig();
  const typing = keys();
  const card = new NameCard(kit, typing);
  card.layout(TV_FRAME.design.width, TV_FRAME.design.height, TV_FRAME.safe);
  let kept = "";
  card.onKeep = (name) => { kept = name; };
  card.open("Pip", true);
  step((dt) => card.update(dt), 30);
  assert.equal(card.surface.access({ id: "name-type", action: "activate" }), true);
  assert.equal(card.typing, true);
  typing.type("  Bean ");
  typing.finish();
  step((dt) => card.update(dt), 2);
  assert.equal(card.typing, false);
  assert.equal(card.surface.describe().find((i) => i.id === "name-keep")?.name, "Keep Bean");
  card.press("back");
  assert.equal(kept, "Bean");
});
