import assert from "node:assert/strict";
import { test } from "node:test";
import { CATALOG, ENTRY_BY_ID } from "../src/notebook/catalog.ts";
import { dayAfter, merge, nextSeals, NOTEBOOK_KEY, Notebook, observationSlots, pickSightings, sealOf, SIGHTINGS, STARTER_UNLOCKS, UNLOCKS } from "../src/notebook/notebook.ts";
import type { NotebookDocument } from "../src/notebook/notebook.ts";
import { PLACES } from "../src/places/catalog.ts";

const id = "0".repeat(32);
const other = "1".repeat(32);
const picnic = { place: "picnic", period: "day" } as const;
const day = "2026-11-30";
const later = "2026-12-01";
const tied = new Set(UNLOCKS.flatMap((rule) => rule.after ?? []));
/** Sightings that count towards unlocks and open none by themselves. */
const ordinary = CATALOG.filter((entry) => entry.rarity !== "rare" && !entry.quiet && !tied.has(entry.id));
const quiet = CATALOG.filter((entry) => entry.quiet);
const rare = CATALOG.find((entry) => entry.rarity === "rare" && !tied.has(entry.id))!;

function storage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
  };
}

test("notebook unlocks count every sighting but the quiet ones, keep legacy inventory, and notify once", () => {
  const store = storage();
  const book = new Notebook(store, id);
  const events: string[] = [];
  const off = book.onUnlock((unlocked) => {
    events.push(unlocked);
    assert.equal(book.isUnlocked(unlocked), true);
    assert.equal(new Notebook(store, id).isUnlocked(unlocked), true);
  });
  for (const unlock of STARTER_UNLOCKS) assert.ok(book.isUnlocked(unlock));
  book.grant(quiet[0].id, 1, id, "picnic");
  book.grant(rare.id, 1, id, "picnic");
  book.grant(ordinary[1].id, 3, id, "picnic");
  assert.equal(book.count, 2);
  assert.equal(book.isUnlocked("jam"), false);
  assert.equal(book.grant(ordinary[1].id, 4, id, "picnic"), false);
  assert.deepEqual(events, []);

  book.grant(ordinary[0].id, 2, id, "picnic");
  book.unlock("wall");
  book.unlock("wall");
  off();
  book.grant(ordinary[3].id, 6, id, "picnic");
  book.grant(ordinary[4].id, 7, id, "picnic");
  assert.deepEqual(events, ["jam", "wall"]);
  assert.ok(book.isUnlocked("dish-blue"));
  assert.equal(book.latest, ordinary[4].id);
  assert.equal(book.count, 5);
  const loaded = new Notebook(store, other);
  assert.equal(loaded.state.seed, id);
  assert.equal(loaded.count, 5);
  assert.equal(loaded.latest, book.latest);
  assert.deepEqual(loaded.state.unlocks, book.state.unlocks);
});

test("sightings are deterministic, local and plausible, and completing three earns a dated stamp", () => {
  const store = storage();
  const book = new Notebook(store, id);
  const [known] = ordinary;
  book.grant(known.id, 50, id, "picnic");
  const selected = pickSightings(book.state, day, picnic);
  assert.equal(selected.length, 3);
  assert.equal(new Set(selected).size, 3);
  assert.deepEqual(selected, pickSightings(book.state, day, picnic));
  for (const place of ["picnic", "lab", "kitchen"] as const) {
    for (const period of ["day", "night"] as const) {
      for (const choice of pickSightings(book.state, day, { place, period })) {
        const entry = ENTRY_BY_ID[choice];
        assert.ok(entry);
        assert.notEqual(entry.rarity, "rare");
        assert.notEqual(entry.daily, false);
        assert.notEqual(entry.id, known.id);
        assert.notEqual(entry.chapter, "Together");
        assert.ok(!entry.places || entry.places.includes(place));
        assert.ok(!entry.needs || book.isUnlocked(entry.needs));
        assert.ok(!entry.day || entry.day === period);
      }
    }
  }

  book.watchDay(day, picnic, 100);
  book.grant(selected[0], 101, id, "picnic");
  book.grant(selected[1], 102, id, "picnic");
  assert.ok(!book.state.stamps.includes(`day:${day}`));
  const loaded = new Notebook(store, other);
  loaded.watchDay(day, { place: "lab", period: "night" }, 103);
  assert.deepEqual(loaded.state.today?.entries, selected);
  assert.equal(loaded.todayText, selected.join(","));
  let press;
  loaded.onReward(({ day }) => { press = day; });
  loaded.grant(selected[2], 104, id, "picnic");
  assert.deepEqual(press, { stamp: `day:${day}`, entries: selected });
  assert.ok(loaded.state.stamps.includes(`day:${day}`));
  loaded.watchDay(later, { place: "lab", period: "night" }, 200);
  assert.equal(loaded.state.today?.date, later);
  assert.ok(loaded.state.today?.entries.every((id) => !selected.includes(id)));
  assert.ok(loaded.state.stamps.includes(`day:${day}`));
});

test("an unlock follows the moment that leads to it; quiet sightings count for nothing", () => {
  for (const rule of UNLOCKS) for (const after of rule.after ?? []) assert.ok(ENTRY_BY_ID[after], after);
  const book = new Notebook(null, id);
  for (const entry of CATALOG.filter((e) => e.quiet)) book.grant(entry.id, 1, id, "picnic");
  assert.equal(book.count, 0);
  assert.equal(book.isUnlocked("jam"), false);
  // Honey you gave it: the next food. Jam it ate: the kitchen. Arriving there: a first lesson.
  book.grant("meal:honey", 2, id, "picnic");
  assert.ok(book.isUnlocked("jam"));
  assert.equal(book.isUnlocked("kitchen"), false);
  book.grant("meal:jam", 3, id, "picnic");
  assert.ok(book.isUnlocked("kitchen"));
  book.grant("place:kitchen", 4, id, "kitchen");
  assert.ok(book.isUnlocked("scent-drops"));
  // A piece it walked over: the next piece.
  book.grant("kit:tile", 5, id, "picnic");
  assert.ok(book.isUnlocked("dish-blue"));
  assert.equal(book.isUnlocked("leaf"), false);
});

test("a day's three come from different chapters and never from what every fly does by itself", () => {
  const book = new Notebook(null, id);
  for (const date of ["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03"]) {
    const picks = pickSightings(book.state, date, { ...picnic, building: true, company: false });
    assert.equal(picks.length, 3);
    assert.equal(new Set(picks.map((pick) => ENTRY_BY_ID[pick]!.chapter)).size, 3, picks.join());
    for (const pick of picks) assert.ok(!ENTRY_BY_ID[pick]!.quiet && !ENTRY_BY_ID[pick]!.name.startsWith("First"), pick);
  }
});

test("no missing daily slots are filled from another place, time or rarity", () => {
  const book = new Notebook(null, id);
  const remaining = new Set(["meal:fig flesh", "sleep", "backing", "kit:tile", rare.id]);
  for (const entry of CATALOG) if (!remaining.has(entry.id)) book.grant(entry.id, 50, id, "picnic");
  const dayWithoutKit = { ...picnic, building: false };
  const nightWithoutKit = { place: "picnic", period: "night", building: false } as const;
  assert.deepEqual(pickSightings(book.state, day, dayWithoutKit), ["backing"]);
  assert.deepEqual(pickSightings(book.state, day, nightWithoutKit), ["sleep"]);
  const greenhouse = { ...nightWithoutKit, place: "greenhouse" } as const;
  assert.deepEqual(new Set(pickSightings(book.state, day, greenhouse)), new Set(["meal:fig flesh", "sleep"]));
  assert.deepEqual(pickSightings(book.state, day, { ...greenhouse, meals: false }), ["sleep"]);
  book.watchDay(day, dayWithoutKit, 100);
  book.grant("backing", 101, id, "picnic");
  assert.ok(!book.state.stamps.includes(`day:${day}`));
});

test("all journal facts fit in a few KB and complete chapters, places and milestones", () => {
  const store = storage();
  const book = new Notebook(store, id);
  let at = 1_795_990_000_000;
  for (const entry of CATALOG) {
    const place = entry.stampPlaces?.[0] ?? entry.places?.[0] ?? "picnic";
    book.grant(entry.id, at++, id, place, [id, "m36m1b4f06"]);
  }
  assert.equal(book.count, SIGHTINGS);
  assert.equal(SIGHTINGS, CATALOG.length - quiet.length);
  for (const stamp of ["first", "entries:10", "entries:25", "entries:50", "chapter:Meals", "place:picnic"]) {
    assert.ok(book.state.stamps.includes(stamp), stamp);
  }
  for (const rule of UNLOCKS) for (const unlock of rule.ids) assert.ok(book.isUnlocked(unlock), unlock);
  assert.deepEqual(pickSightings(book.state, day, picnic), []);
  const bytes = store.getItem(NOTEBOOK_KEY)!.length;
  assert.ok(bytes < 7_500, `notebook takes ${bytes} bytes`);
  const reopened = new Notebook(store, other);
  assert.deepEqual(reopened.state, book.state);
});

test("a journal migration preserves the original witness and an eligible player photo", () => {
  const store = storage();
  const book = new Notebook(store, id);
  const entry = ordinary[0].id;
  book.grant(entry, 20, id, "picnic");
  assert.ok(book.photograph(entry, "player3", 3));
  assert.equal(book.photograph(entry, "player1", 1), false);
  book.importGrant(entry, 10, other, "lab");
  book.importGrant(entry, -100, id, "picnic");
  book.linkPicture(entry, id, 20, [id, "newpic"]);
  assert.deepEqual(book.state.grants[entry], [10, other, "lab", null, ["player3", 3]]);
  book.linkPicture(entry, other, 10, [id, "oldpic"]);
  assert.deepEqual(book.state.grants[entry], [10, other, "lab", [id, "oldpic"], ["player3", 3]]);
  assert.equal(book.state.migrated, false);
  book.finishMigration();
  const reopened = new Notebook(store, id);
  assert.deepEqual(reopened.state.grants[entry], book.state.grants[entry]);
  assert.ok(reopened.state.migrated);
  assert.ok(merge(new Notebook(null, id).state, reopened.state).migrated);
});

test("an attachment that cannot be saved leaves the best photo and emits no change", () => {
  const store = storage();
  const book = new Notebook(store, id);
  const entry = ordinary[0].id;
  book.grant(entry, 20, id, "picnic");
  assert.ok(book.photograph(entry, "first", 1));
  const events: unknown[] = [];
  book.onPhotograph((event) => events.push(event));
  store.setItem = () => { throw new Error("storage full"); };
  assert.equal(book.photograph(entry, "better", 3), false);
  assert.deepEqual(book.state.grants[entry][4], ["first", 1]);
  assert.deepEqual(new Notebook(store, id).state.grants[entry], book.state.grants[entry]);
  assert.deepEqual(events, []);
});

test("merge is a pure union with deterministic firsts, photos and daily selection", () => {
  const [one, two, three] = ordinary.map((entry) => entry.id);
  const a = new Notebook(null, id);
  const b = new Notebook(null, other);
  const c = new Notebook(null, id);
  a.watchDay(day, picnic, 10);
  b.watchDay(day, { place: "lab", period: "night" }, 11);
  a.grant(one, 30, id, "picnic", [id, "apic"]);
  a.grant(two, 40, id, "picnic");
  b.grant(one, 20, other, "lab");
  b.grant(three, 35, other, "lab");
  a.photograph(one, "best", 3);
  b.photograph(one, "good", 2);
  c.grant(one, 20, other, "lab", [id, "cpic"]);
  c.unlock("wall");
  const before = [a, b, c].map((book) => JSON.stringify(book.state));

  const ab = merge(a.state, b.state);
  assert.deepEqual(ab, merge(b.state, a.state));
  assert.deepEqual(ab.grants[one], [20, other, "lab", null, ["best", 3]]);
  assert.deepEqual(ab.today, a.state.today);
  assert.ok(ab.unlocks.includes("jam"));
  const joined = merge(ab, c.state);
  assert.deepEqual(joined, merge(a.state, merge(c.state, b.state)));
  assert.deepEqual(joined, merge(joined, joined));
  assert.deepEqual(joined.grants[one], [20, other, "lab", [id, "cpic"], ["best", 3]]);
  assert.ok(joined.unlocks.includes("wall"));
  assert.deepEqual([a, b, c].map((book) => JSON.stringify(book.state)), before);
});

test("daily stamps merge split assignments even after the day rolls over", () => {
  const a = new Notebook(null, id);
  const b = new Notebook(null, id);
  const c = new Notebook(null, id);
  a.watchDay(day, picnic, 100);
  b.watchDay(day, picnic, 100);
  const [one, two, three] = a.state.today!.entries;
  assert.deepEqual(a.state.today, b.state.today);
  a.grant(one, 101, id, "picnic");
  a.grant(two, 102, id, "picnic");
  b.grant(three, 103, other, "picnic");
  c.watchDay(later, { place: "lab", period: "night" }, 200);
  assert.ok(!a.state.stamps.includes(`day:${day}`));
  assert.ok(!b.state.stamps.includes(`day:${day}`));
  const left = merge(merge(a.state, b.state), c.state);
  assert.deepEqual(left, merge(a.state, merge(b.state, c.state)));
  assert.ok(left.stamps.includes(`day:${day}`));
  assert.equal(left.today?.date, later);
  assert.deepEqual(Object.keys(left.dailyProgress), []);
});

test("loading keeps readable facts and preserves future versions in storage", () => {
  const store = storage();
  const entry = ordinary[0].id;
  const document: NotebookDocument = { v: 1, seed: id, migrated: false, grants: { [entry]: [10, id, "picnic"] }, stamps: ["first"], unlocks: ["wall"], today: null, dailyProgress: {} };
  store.setItem(NOTEBOOK_KEY, JSON.stringify({ ...document, grants: { ...document.grants, [ordinary[1].id]: [NaN, other, "lab"] } }));
  const book = new Notebook(store, other);
  assert.equal(book.count, 1);
  assert.equal(book.isUnlocked("wall"), true);
  const future = JSON.stringify({ ...document, v: 2 });
  store.setItem(NOTEBOOK_KEY, future);
  const old = new Notebook(store, id);
  old.watchDay(day, picnic, 50);
  old.grant(entry, 51, id, "picnic");
  assert.equal(store.getItem(NOTEBOOK_KEY), future);
});


test("observation slots merge distinct visits and keep the three-star evidence when a representative changes", async () => {
  const store = storage();
  const book = new Notebook(store, id);
  const entry = "rest";
  book.observe(entry, "kitchen", true);
  assert.deepEqual(observationSlots(book.state, entry), [false, false, false]);
  book.grant(entry, 20, id, "picnic");
  book.observe(entry, "picnic", false);
  assert.deepEqual(observationSlots(book.state, entry), [true, false, false]);
  book.observe(entry, "picnic", true);
  assert.deepEqual(observationSlots(book.state, entry), [true, true, false]);
  assert.equal(book.photograph(entry, "three", 3), true);
  assert.equal(await book.photographKept(entry, "favourite", 2, true), true);
  const restored = new Notebook(store, id);
  assert.deepEqual(restored.state.grants[entry][4], ["favourite", 2]);
  assert.deepEqual(observationSlots(restored.state, entry), [true, true, true]);
  const across = new Notebook(null, other);
  across.grant(entry, 40, other, "kitchen");
  assert.deepEqual(merge(restored.state, across.state), merge(across.state, restored.state));
  assert.deepEqual(merge(restored.state, across.state).grants[entry][4], ["favourite", 2]);
  assert.deepEqual(observationSlots(merge(restored.state, across.state), entry), [true, true, true]);
  restored.forgetPhoto("favourite");
  assert.deepEqual(restored.state.grants[entry][4], ["three", 3]);
  restored.forgetPhoto("three");
  assert.deepEqual(observationSlots(restored.state, entry), [true, true, false]);
});

test("a seal shows the first moment still to come that opens it, and the one count's progress", () => {
  const book = new Notebook(null, id);
  for (const unlock of new Set(UNLOCKS.flatMap((rule) => rule.ids))) {
    const seal = sealOf(book.state, unlock)!;
    assert.ok(seal, unlock);
    assert.equal(seal.have, 0);
    const rule = UNLOCKS.find((r) => r.ids.includes(unlock))!;
    assert.equal(seal.count, rule.count);
    assert.equal(seal.moment?.id, rule.after?.[0], unlock);
  }
  assert.equal(sealOf(book.state, "sugar"), undefined, "a starter is never sealed");
  book.grant("meal:honey", 1, id, "picnic");
  assert.equal(sealOf(book.state, "jam"), undefined);
  assert.equal(sealOf(book.state, "kitchen")?.have, 1);
  // The first moment seen elsewhere, the seal shows the next one that would still open it.
  const raspberry = new Notebook(null, id);
  raspberry.grant("meal:lemonade", 1, id, "picnic");
  assert.ok(raspberry.isUnlocked("berry"));
  const seals = nextSeals(book.state, 3);
  assert.deepEqual(seals.map(({ id }) => id), ["dish-blue", "kitchen", "scent-drops"]);
  // The road is paced: the count route rises at every bend, and every place after the kitchen opens on a landmark of the one before.
  for (let i = 1; i < UNLOCKS.length; i++) assert.ok(UNLOCKS[i].count >= UNLOCKS[i - 1].count, UNLOCKS[i].ids.join());
  for (const rule of UNLOCKS) assert.ok(rule.after?.length, `${rule.ids.join()} has a moment`);
});

test("a day's three done, the next day's three are promised and kept, never lost", () => {
  const store = storage();
  const book = new Notebook(store, id);
  book.watchDay(day, picnic, 100);
  const today = book.state.today!.entries;
  assert.equal(book.upcoming, undefined);
  book.grant(today[0], 101, id, "picnic");
  book.grant(today[1], 102, id, "picnic");
  assert.equal(book.upcoming, undefined);
  book.grant(today[2], 103, id, "picnic");
  const promised = book.upcoming!;
  assert.equal(promised.date, later);
  assert.equal(promised.entries.length, 3);
  assert.ok(promised.entries.every((entry) => !today.includes(entry)));
  // Seen meanwhile, a promised sighting gives its place to another.
  book.grant(promised.entries[0], 104, id, "picnic");
  const reopened = new Notebook(store, other);
  assert.deepEqual(reopened.upcoming, promised);
  reopened.watchDay(later, { place: "lab", period: "night" }, 200);
  const next = reopened.state.today!.entries;
  assert.deepEqual(next.slice(0, 2), promised.entries.slice(1));
  assert.equal(next.length, 3);
  assert.equal(reopened.upcoming, undefined);
  // A day missed loses nothing: the promise simply waits for no day, and the next day is picked afresh.
  const skipped = new Notebook(null, id);
  skipped.watchDay(day, picnic, 100);
  for (const entry of skipped.state.today!.entries) skipped.grant(entry, 101, id, "picnic");
  skipped.watchDay(dayAfter(later), picnic, 300);
  assert.equal(skipped.state.today!.entries.length, 3);
  assert.ok(skipped.state.stamps.includes(`day:${day}`));
  assert.equal(dayAfter("2026-12-31"), "2027-01-01");
  assert.equal(dayAfter("2028-02-28"), "2028-02-29");
});

test("tomorrow's three are chosen with what the completing sighting opened", () => {
  // Across many seeds, the last of the three opening something (a piece walked on opens the next) must not leave tomorrow's pick behind.
  for (let n = 0; n < 40; n++) {
    const book = new Notebook(null, n.toString(16).padStart(32, "0"));
    book.watchDay(day, { ...picnic, building: true }, 100);
    for (const entry of book.state.today!.entries) book.grant(entry, 101, id, "picnic");
    assert.deepEqual(book.upcoming?.entries, pickSightings(book.state, later, picnic));
  }
});

test("a player who only watches has a way to every place: a moment at home seen without a hand", () => {
  const places = UNLOCKS.filter((rule) => rule.ids.some((id) => PLACES.some((place) => place.id === id)));
  for (const rule of places) {
    assert.ok(rule.watching?.length, `${rule.ids.join()} opens for a watcher`);
    for (const id of rule.watching!) {
      const entry = ENTRY_BY_ID[id]!;
      assert.ok(entry, id);
      // Seen at home, needing nothing in the hand, and counted like any other: never a quiet one.
      assert.ok(!entry.quiet, id);
      assert.ok(!entry.places || entry.places.includes("picnic"), id);
      assert.ok(!entry.needs && entry.detector.kind !== "piece" && entry.chapter !== "Your hand" && entry.chapter !== "Meals", id);
    }
  }
  const book = new Notebook(null, id);
  const seal = sealOf(book.state, "kitchen")!;
  assert.equal(seal.moment?.id, "meal:jam");
  assert.equal(seal.watching?.id, "sleep");
  book.grant("sleep", 1, id, "picnic");
  assert.ok(book.isUnlocked("kitchen"), "its first sleep while watched opens the kitchen");
  assert.equal(book.isUnlocked("windowsill"), false);
  book.grant("rain", 2, id, "picnic");
  assert.ok(book.isUnlocked("windowsill"));
});
