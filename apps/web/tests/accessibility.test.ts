import assert from "node:assert/strict";
import { test } from "node:test";
import { MenuAccess } from "../src/accessibility/model.ts";
import type { Game } from "../src/game.ts";
import { MAX_FLIES } from "@fly/net";
import { accessibilityEnabled } from "../src/accessibility/browser.ts";

test("focusing a navigation button never activates it", () => {
  let back = 0, retries = 0;
  const game = {
    nameCard: { isOpen: false }, screen: "home", screens: { home: {} },
    accessInput() {}, menuChanged() {}, back() { back++; }, retryBrain() { retries++; },
  } as unknown as Game;
  const access = new MenuAccess(game);
  access.send({ id: "back", action: "focus" });
  access.send({ id: "retry", action: "focus" });
  assert.equal(back + retries, 0);
  access.send({ id: "back", action: "activate" });
  assert.equal(back, 1);
});

test("a failed brain is never announced as awake on Home", () => {
  const game = { nameCard: { isOpen: false }, loading: false, screen: "home", brain: { status: "failed" }, screens: { home: {}, online: { view: "rooms" } }, rooms: [], table: null } as unknown as Game;
  assert.equal(new MenuAccess(game).read().status, "Its brain could not wake");
});

test("web opts in explicitly and a native VoiceOver host enables the mirror automatically", () => {
  const host = globalThis as typeof globalThis & { __flyVoiceOver?: boolean };
  assert.equal(accessibilityEnabled(""), false);
  assert.equal(accessibilityEnabled("?accessibility=true"), false);
  assert.equal(accessibilityEnabled("?accessibility=1"), true);
  try {
    host.__flyVoiceOver = true;
    assert.equal(accessibilityEnabled(""), true);
    assert.equal(accessibilityEnabled("?accessibility=0"), false);
  } finally {
    delete host.__flyVoiceOver;
  }
});

test("everyone rooms and multi-fly devices retain meaningful semantics", () => {
  const game = {
    nameCard: { isOpen: false }, loading: false, screen: "online", here: "picnic", rooms: [],
    screens: { online: { view: "room", heading: "Garden" } },
    table: { joined: true, name: "Garden", code: "abcdefghjk", place: "picnic", flies: 5 },
    online: { room: { locked: false } },
  } as unknown as Game;
  assert.equal(new MenuAccess(game).read().body, `Picnic table. 5 of ${MAX_FLIES} flies. No password.`);
});
