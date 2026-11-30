import assert from "node:assert/strict";
import { test } from "node:test";
import { FRESH, PICTURE_WAIT, RewardQueue, STAMP_WAIT } from "../src/ui/rewards/queue.ts";

const picture = { width: 4, height: 3 } as HTMLImageElement;
const moment = (sighting: string, stamps: string[] = [], unlocks: string[] = []) => ({ sighting, stamps, unlocks });

test("a print waits for its snapshot, but not for long", () => {
  const queue = new RewardQueue();
  queue.add(moment("meal:sugar"), false, 0);
  assert.equal(queue.next(1), null);
  queue.awaitPicture("meal:sugar")!(picture);
  assert.deepEqual(queue.next(1.5), { kind: "print", sighting: "meal:sugar", at: 0, picture, stamp: null, more: 0 });

  queue.add(moment("meal:honey"), false, 10);
  assert.equal(queue.next(10 + PICTURE_WAIT - 0.1), null);
  const late = queue.next(10 + PICTURE_WAIT);
  assert.equal(late?.kind === "print" && late.picture, null);
});

test("a print too old for its moment is let go; its unlock still comes", () => {
  const queue = new RewardQueue();
  queue.add(moment("meal:honey", [], ["jam"]), false, 0);
  queue.awaitPicture("meal:honey")!(null);
  assert.deepEqual(queue.next(FRESH + 1), { kind: "unlock", ids: ["jam"], at: 0 });
  assert.equal(queue.pending, false);
});

test("a late snapshot cannot attach to a replacement print for the same sighting", () => {
  const queue = new RewardQueue();
  const reward = moment("meal:sugar");
  queue.add(reward, false, 0);
  const stale = queue.awaitPicture(reward.sighting)!;
  queue.prune(FRESH + 1);
  assert.equal(queue.awaitPicture(reward.sighting), undefined);

  queue.add(reward, false, FRESH + 1);
  stale(picture);
  assert.equal(queue.next(FRESH + 2), null);
  queue.awaitPicture(reward.sighting)!(null);
  const next = queue.next(FRESH + 2);
  assert.equal(next?.kind === "print" && next.picture, null);
});

test("quiet sightings make no print; their stamp waits for the next print, or lands alone", () => {
  const queue = new RewardQueue();
  queue.add(moment("walk", ["first"]), true, 0);
  assert.equal(queue.next(1), null);
  queue.add(moment("feather:face"), false, 2);
  queue.awaitPicture("feather:face")!(null);
  const print = queue.next(3);
  assert.equal(print?.kind === "print" && print.stamp, "first");

  queue.add(moment("rest", ["entries:10"]), true, 10);
  assert.equal(queue.next(10 + STAMP_WAIT - 1), null);
  assert.deepEqual(queue.next(10 + STAMP_WAIT), { kind: "stamp", stamp: "entries:10", at: 10 });
});

test("prints from the same few seconds collapse into one stack", () => {
  const queue = new RewardQueue();
  queue.add(moment("escape"), false, 0);
  queue.add(moment("takeoff:backward"), false, 0.5);
  queue.add(moment("swoop"), false, 0.6);
  for (const id of ["escape", "takeoff:backward", "swoop"]) queue.awaitPicture(id)!(null);
  const print = queue.next(1);
  assert.equal(print?.kind === "print" && print.more, 2);
  assert.equal(queue.pending, false);
});

test("the arrival's first meal is its one print; the notebook opened lets the rest go", () => {
  const queue = new RewardQueue();
  queue.add(moment("bubble", ["first"]), false, 0);
  queue.add(moment("meal:sugar"), false, 5);
  queue.lead("meal:sugar");
  assert.ok(queue.awaits("meal:sugar"));
  assert.equal(queue.awaits("bubble"), false);
  queue.awaitPicture("meal:sugar")!(null);
  const print = queue.next(6);
  assert.equal(print?.kind === "print" && `${print.sighting} ${print.stamp}`, "meal:sugar first");

  queue.add(moment("feather:face", ["entries:10"], ["kitchen"]), false, 20);
  queue.seen();
  assert.deepEqual(queue.next(21), { kind: "unlock", ids: ["kitchen"], at: 20 });
});

test("what couldn't be shown goes back first, its stamp kept", () => {
  const queue = new RewardQueue();
  queue.add(moment("feather:face", ["first"], ["jam"]), false, 0);
  queue.awaitPicture("feather:face")!(null);
  const print = queue.next(1)!;
  queue.putBack(print);
  const again = queue.next(2);
  assert.equal(again?.kind === "print" && again.stamp, "first");
  assert.deepEqual(queue.next(3), { kind: "unlock", ids: ["jam"], at: 0 });
});

test("what one moment unlocks shares an envelope; a place already gone to needs none", () => {
  const queue = new RewardQueue();
  queue.add(moment("meal:peach juice", [], ["windowsill", "blueprint-path"]), true, 0);
  queue.add(moment("meal:jam", [], ["kitchen"]), true, 1);
  queue.forget("kitchen");
  assert.deepEqual(queue.next(2), { kind: "unlock", ids: ["windowsill", "blueprint-path"], at: 0 });
  assert.equal(queue.pending, false);
});

test("a chapter finished by a quiet sighting is kept in the book, not pressed", () => {
  const queue = new RewardQueue();
  queue.add(moment("memory:changed", ["chapter:Memories"]), true, 0);
  assert.equal(queue.pending, false);
});
