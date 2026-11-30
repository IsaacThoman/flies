import assert from "node:assert/strict";
import { test } from "node:test";
import type { Entry } from "../src/journal/store.ts";
import { migrateNotebook } from "../src/notebook/migration.ts";
import { Notebook } from "../src/notebook/notebook.ts";

test("the notebook keeps historical witnesses, pictures and pieces once", () => {
  const album = "1a2b3c4d";
  const saved = new Map<string, string>([
    ["flies.fly.1", JSON.stringify({
      id: "b1c2d3e4", v: 1, at: 200, born: 70, where: { place: "lab", x: 0, y: 0, z: 0, yaw: 0 },
    })],
    ["flies.builds", JSON.stringify({ picnic: [["wall", 100, 100, 0, 0], ["dish-yellow", 9000, 9000, 0, 0]] })],
  ]);
  const store = {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, value: string) => { saved.set(key, value); },
  };
  const rows: Entry[] = [
    { kind: "meal", key: "meal:spilt sugar", id: "sugar", label: "spilt sugar", at: 110, place: "picnic", w: 192, h: 108, size: 80 },
    { kind: "place", key: "place:kitchen", id: "visit", label: "kitchen", at: 180, place: "kitchen", w: 0, h: 0, size: 0 },
  ];
  const notebook = new Notebook(store, album);
  migrateNotebook(notebook, rows, album, store, 300);
  assert.deepEqual(notebook.state.grants["meal:sugar"], [110, album, "picnic", [album, "sugar"]]);
  assert.deepEqual(notebook.state.grants["place:lab"], [200, "b1c2d3e4", "lab"]);
  assert.deepEqual(notebook.state.grants["place:kitchen"], [180, album, "kitchen"]);
  assert.equal(notebook.isUnlocked("kitchen"), true);
  assert.equal(notebook.isUnlocked("lab"), true);
  assert.equal(notebook.isUnlocked("wall"), true);
  assert.equal(notebook.isUnlocked("dish-yellow"), false, "the damaged piece save is ignored");
  assert.equal(notebook.state.grants["kit:wall"], undefined, "building something is not a witnessed fly sighting");

  const reopened = new Notebook(store, album);
  assert.ok(reopened.grant("place:greenhouse", 310, album, "greenhouse"));
  migrateNotebook(reopened, [
    ...rows,
    { kind: "place", key: "place:greenhouse", id: "later", label: "greenhouse", at: 310, place: "greenhouse", w: 0, h: 0, size: 0 },
  ], album, store, 400);
  assert.equal(reopened.isUnlocked("greenhouse"), false, "new visits do not bypass progression after relaunch");
});
