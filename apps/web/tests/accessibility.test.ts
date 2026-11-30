import assert from "node:assert/strict";
import { test } from "node:test";
import { MenuAccess, projectItem } from "../src/accessibility/model.ts";
import type { Game } from "../src/game.ts";
import { MAX_FLIES } from "@fly/net";
import { Menu } from "@fly/ui";
import { accessibilityEnabled } from "../src/accessibility/browser.ts";

test("room semantics carry the meaning of dots, occupancy and the lock", () => {
  assert.deepEqual(projectItem({ id: "room:abc", kind: "action", label: "Garden", description: "Picnic", count: [3, 8], locked: true }).name, "Garden, Picnic, 3 of 8 flies, Password required");
  assert.equal(projectItem({ id: "page", kind: "choice", label: "", options: [{ label: "Display", value: "display" }], index: 0 }).name, "Settings page");
});

test("focusing a navigation button never activates it", () => {
  let back = 0, retries = 0;
  const access = new MenuAccess({ nameCard: { isOpen: false }, accessInput() {}, back() { back++; }, retryBrain() { retries++; } } as unknown as Game);
  access.send({ id: "back", action: "focus" });
  access.send({ id: "retry", action: "focus" });
  assert.equal(back + retries, 0);
  access.send({ id: "back", action: "activate" });
  assert.equal(back, 1);
});

test("stale and disabled semantic actions cannot activate a different menu row", () => {
  let actions = 0;
  const access = new MenuAccess({
    nameCard: { isOpen: false }, screen: "online", accessInput() {}, menuChanged() {},
    screens: { online: { menu: new Menu([{ id: "room:locked", label: "Locked", kind: "action", disabled: true }]), access() { actions++; } } },
  } as unknown as Game);
  access.send({ id: "room:locked", action: "activate" });
  access.send({ id: "room:gone", action: "activate" });
  assert.equal(actions, 0);
});


test("a failed brain is never announced as awake on Home", () => {
  const game = { nameCard: { isOpen: false }, loading: false, screen: "home", brain: { status: "failed" }, screens: { home: { focusedId: "", accessItems: () => [] }, online: { view: "rooms" } }, rooms: [], table: null } as unknown as Game;
  assert.equal(new MenuAccess(game).read().status, "Its brain could not wake");
});


test("semantic DOM is enabled only by an explicit opt-in", () => {
  assert.equal(accessibilityEnabled(""), false);
  assert.equal(accessibilityEnabled("?accessibility=0"), false);
  assert.equal(accessibilityEnabled("?accessibility=true"), false);
  assert.equal(accessibilityEnabled("?accessibility=1"), true);
});


test("everyone rooms and multi-fly devices retain meaningful semantics", () => {
  assert.equal(projectItem({ id: "room:all", kind: "action", label: "Everyone", swatch: ["red", "blue"], everyone: true, count: [8, 8] }).name, "Everyone, 8 of 8 flies, Open to everyone");
  const game = {
    nameCard: { isOpen: false }, loading: false, screen: "online", here: "picnic", rooms: [],
    screens: { online: { view: "room", heading: "Garden", menu: new Menu([]) } },
    table: { joined: true, name: "Garden", code: "abcdefghjk", others: [{ id: 2, colours: ["red", "blue", "green"] }] },
    online: { place: "picnic", room: { locked: false }, mine: [{}, {}], others: { list: [{}, {}, {}] } },
  } as unknown as Game;
  assert.equal(new MenuAccess(game).read().body, `Picnic table, 5 of ${MAX_FLIES} flies, No password`);
});

test("the name card is the screen while it asks: the name as a field, and Keep", () => {
  let kept = 0, changed = 0;
  const card = { isOpen: true, name: "Pip", rename(value: string) { this.name = value; }, keep() { kept++; } };
  const access = new MenuAccess({ nameCard: card, loading: true, brain: { status: "loading" }, accessInput() {}, menuChanged() { changed++; } } as unknown as Game);
  const screen = access.read();
  assert.equal(screen.key, "name");
  assert.deepEqual(screen.items.map((i) => [i.id, i.kind, i.value ?? ""]), [["name", "field", "Pip"], ["name-keep", "action", ""]]);
  access.send({ id: "name", action: "value", value: "Bean" });
  assert.equal(access.read().items[1].name, "Keep Bean");
  access.send({ id: "name-keep", action: "activate" });
  assert.equal(kept, 1);
  assert.equal(changed, 2);
});
