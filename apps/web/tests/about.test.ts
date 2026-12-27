import assert from "node:assert/strict";
import { test } from "node:test";
import { Card, HitMap, uiPreferences } from "@fly/ui";
import { MenuAccess } from "../src/accessibility/model.ts";
import { TV_FRAME, frameFor } from "../src/display.ts";
import type { Game } from "../src/game.ts";
import { AboutScreen, noticeWrap } from "../src/ui/shell/about.ts";
import { blankCanvas, writtenOn } from "./canvas.ts";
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

test("short About and Privacy readers never stop on a blank line or skip a wrapped heading", (t) => {
  const before = uiPreferences.textScale;
  t.after(() => { uiPreferences.textScale = before; });
  uiPreferences.textScale = 1.2;
  const heading = "Separate room service for older clients and developer tests";
  for (const height of [275, 300, 330, 360]) {
    const frame = frameFor(320, height, { top: 24, bottom: 20, left: 0, right: 0 }, true);
    const { shell, kit, open, layer } = screenRig(frame);
    const about = new AboutScreen(shell, kit, undefined, [
      { body: "Saves stay on your device." },
      { heading, body: "Browsing connects to the directory. Joining sends a room code." },
    ]);
    open(about);
    const page = layer.quads.find((q) => q instanceof Card && q.image.name === "about:page");
    assert.ok(page instanceof Card);
    for (const privacy of [false, true]) {
      if (privacy) {
        about.press("right", false);
        about.press("select", false);
        assert.equal(about.accessName, "Privacy policy");
      }
      const seen = new Set<string>();
      const data: DOMStringMap = {};
      about.publish(data);
      for (;;) {
        const start = data.aboutScroll;
        const g = blankCanvas();
        page.image.paint(g, page.w, page.h, new HitMap());
        const lines = writtenOn(g);
        assert.ok(lines.length, `${about.accessName} at height ${height}, offset ${start}`);
        for (const line of lines) seen.add(line.text);
        about.press("down", false);
        about.publish(data);
        if (data.aboutScroll === start) break;
      }
      if (privacy) {
        for (const line of noticeWrap(blankCanvas(), heading, page.w, 18, 600)) assert.ok(seen.has(line), line);
      } else assert.ok(seen.has("Credits"));
    }
  }
});
