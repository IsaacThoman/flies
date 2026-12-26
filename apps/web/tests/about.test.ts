import assert from "node:assert/strict";
import { test } from "node:test";
import { MenuAccess } from "../src/accessibility/model.ts";
import { TV_FRAME, frameFor } from "../src/display.ts";
import type { Game } from "../src/game.ts";
import { AboutScreen } from "../src/ui/shell/about.ts";
import { screenRig } from "./shell-rig.ts";

const policy = [{ body: "Saves stay on this device." }];

function reader(privacy: typeof policy | null, frame = TV_FRAME) {
  let backs = 0;
  const { kit, shell, open, tap } = screenRig(frame, { back() { backs++; } });
  const about = new AboutScreen(shell, kit, undefined, privacy);
  open(about);
  const access = new MenuAccess({
    screen: "about", screens: { about }, back: shell.back, accessInput() {}, menuChanged() {},
  } as unknown as Game);
  const activate = (id: string) => access.send({ id, action: "activate" });
  function focused(id: string) {
    assert.equal(about.focusId, id);
    assert.equal(access.read().focus, id);
    const keys = [...about.surface.widgets.values()].filter((key) => key.focused);
    assert.deepEqual(keys.map((key) => key.id), [id]);
  }
  return { about, access, activate, focused, tap, backs: () => backs };
}

for (const privacy of [null, policy]) {
  const edition = privacy ? "with a privacy policy" : "without a privacy policy";
  test(`VoiceOver moves the About highlight to Back before leaving, ${edition}`, () => {
    const { access, activate, focused, backs } = reader(privacy);
    focused("acknowledgements");
    access.send({ id: "back", action: "focus" });
    focused("back");
    assert.equal(backs(), 0);
    activate("back");
    assert.equal(backs(), 1);
  });

  test(`Back from a notice restores focus to Acknowledgements, ${edition}`, () => {
    const { access, activate, focused, backs } = reader(privacy);
    activate("acknowledgements");
    access.send({ id: "next-notice", action: "focus" });
    focused("next-notice");
    access.send({ id: "back", action: "focus" });
    focused("back");
    assert.equal(access.read().name, "Acknowledgements");
    activate("back");
    assert.equal(access.read().name, "About the fly");
    focused("acknowledgements");
    assert.equal(backs(), 0);
  });
}

test("VoiceOver reveals Back after a tap on Privacy and returns focus to that link", () => {
  const { about, access, activate, focused, tap, backs } = reader(policy, frameFor(320, 568, undefined, true));
  tap(about, "privacy");
  assert.equal(about.focusId, "");
  access.send({ id: "back", action: "focus" });
  focused("back");
  assert.equal(access.read().name, "Privacy policy");
  activate("back");
  focused("privacy");
  assert.equal(backs(), 0);
});
