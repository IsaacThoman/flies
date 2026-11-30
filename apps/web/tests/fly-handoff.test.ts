import { test } from "node:test";
import assert from "node:assert/strict";
import { FlyHandoff, LEASE_MS } from "../src/fly-handoff.ts";
import { FLY_VERSION, flyPayload } from "../src/fly-record.ts";
import { SaveStore } from "../src/save-store.ts";
import type { SaveRequest, SavedCheckpoint } from "../src/save-store.ts";
import { decodeTransfer, encodeTransfer, TRANSFER_CODE_LIMIT } from "../src/transfer.ts";
import { Notebook } from "../src/notebook/notebook.ts";

type AuthorityRecord = { value: string; version: string; at: number };
const start = Date.UTC(2026, 0, 1);
const id = (n: number) => n.toString(16).padStart(16, "0");

class TwoDevices {
  readonly records = new Map<string, AuthorityRecord>();
  readonly offline = new Set<string>();
  readonly recovery = new Map<string, SavedCheckpoint>();
  readonly legacy = new Map<number, Record<string, unknown>>();
  readonly #versions = { record: 0, id: 1024 };
  elapsed = 0;

  move(ms: number) { this.elapsed += ms; }
  fly(slot: number) {
    return { v: FLY_VERSION, id: id(slot + 1), born: start - 50_000, at: start - 25_000, futureNote: { blue: true } };
  }

  device(name: string, legacy = new Map<number, Record<string, unknown>>(), skew = 0) {
    const store = new SaveStore(null, async (text) => {
      const request = JSON.parse(text) as SaveRequest;
      if (request.op === "retainCheckpoint") {
        this.recovery.set(name + ":" + request.key, { value: request.value, epoch: request.epoch, grant: request.grant });
        return JSON.stringify({ ok: true });
      }
      if (this.offline.has(name)) return JSON.stringify({ ok: false, error: "offline" });
      if (request.op === "readAuthority") {
        return JSON.stringify({ ok: true, records: Object.fromEntries(request.keys.map((key) => [key, this.records.get(key) ?? null])) });
      }
      assert.equal(request.op, "compareExchange");
      if (request.changes.some((change) => change.version !== (this.records.get(change.key)?.version ?? null))) {
        return JSON.stringify({ ok: false, error: "conflict" });
      }
      const records: Record<string, AuthorityRecord> = {};
      for (const change of request.changes) {
        records[change.key] = { value: change.value, version: String(++this.#versions.record), at: start + this.elapsed };
        this.records.set(change.key, records[change.key]);
      }
      return JSON.stringify({ ok: true, records });
    });
    return new FlyHandoff(name, name, (request) => store.request(request), (slot) => legacy.get(slot) ?? null,
      () => this.elapsed, () => start + skew + this.elapsed, () => id(++this.#versions.id), (fly) => this.recovery.get(name + ":Fly:" + fly));
  }
}

test("existing slot IDs and forward fields survive migration, including slot four on the TV", async () => {
  const cloud = new TwoDevices();
  cloud.legacy.set(0, cloud.fly(0));
  cloud.legacy.set(3, cloud.fly(3));
  const tv = cloud.device("Apple TV", cloud.legacy);
  await tv.update();
  assert.equal(tv.state, "here");
  assert.deepEqual(JSON.parse(cloud.records.get("Roster:main")!.value).slots, [id(1), null, null, id(4)]);
  assert.deepEqual(tv.record(0)?.others.futureNote, { blue: true });
  assert.deepEqual(JSON.parse(cloud.records.get("Fly:" + id(4))!.value).payload, cloud.fly(3));
});

test("two devices hand off a checkpoint conditionally and use server time despite clock skew", async () => {
  const cloud = new TwoDevices();
  cloud.legacy.set(0, cloud.fly(0));
  const tv = cloud.device("Apple TV", cloud.legacy, 500_000_000);
  const phone = cloud.device("iPhone", undefined, -900_000_000);
  await tv.update();
  const epoch = tv.epoch(0)!;
  assert.equal(tv.time(), start);
  await phone.update();
  assert.equal(phone.where, "Apple TV");
  assert.equal(phone.epoch(0), null);
  cloud.move(1610);
  const state = tv.record(0)!;
  state.name = "Saffron";
  state.metSmells = ["banana"];
  state.body = { hunger: 0.4, fullness: 0.3, thirst: 0.5, sleep: null };
  tv.onCheckpoint = () => tv.checkpoint(0, state);
  tv.changed();
  await tv.update();
  assert.equal(tv.epoch(0), null);
  phone.changed();
  await phone.update();
  assert.ok(phone.epoch(0)! > epoch);
  assert.equal(phone.time(), start + 1610);
  assert.equal(phone.record(0)?.at, phone.time());
  assert.equal(phone.record(0)?.body?.hunger, 0.4);
  assert.equal(phone.record(0)?.name, "Saffron");
  assert.deepEqual(phone.record(0)?.metSmells, ["banana"]);
  state.body.hunger = 0.1;
  tv.checkpoint(0, state);
  tv.changed();
  await tv.update();
  assert.equal(phone.record(0)?.body?.hunger, 0.4);
  assert.equal(tv.epoch(0), null);
});

test("an offline holder stops at its last acknowledgement and a contender waits a full grant", async () => {
  const cloud = new TwoDevices();
  const tv = cloud.device("Apple TV");
  const phone = cloud.device("iPhone");
  await tv.update();
  cloud.offline.add("Apple TV");
  await phone.update();
  cloud.move(LEASE_MS - 1);
  await tv.update();
  await phone.update();
  assert.notEqual(tv.epoch(0), null);
  assert.equal(phone.epoch(0), null);
  cloud.move(1);
  assert.equal(tv.epoch(0), null);
  await tv.update();
  cloud.move(5000);
  await phone.update();
  assert.notEqual(phone.epoch(0), null);
  cloud.offline.delete("Apple TV");
  tv.changed();
  await tv.update();
  assert.equal(tv.epoch(0), null);
  assert.equal(tv.where, "iPhone");
});

test("racing initial imports retain the winner and require an explicit choice for different legacy flies", async () => {
  const cloud = new TwoDevices();
  const tv = cloud.device("Apple TV", new Map([[0, cloud.fly(0)]]));
  const phone = cloud.device("iPhone", new Map([[0, cloud.fly(1)]]));
  await Promise.all([tv.update(), phone.update()]);
  cloud.move(5100);
  await Promise.all([tv.update(), phone.update()]);
  const loser = tv.state === "choice" ? tv : phone;
  assert.equal(loser.state, "choice");
  assert.equal(loser.epoch(0), null);
  assert.equal(cloud.records.size, 2);
  loser.useCloud();
  await loser.update();
  assert.equal(loser.state, "away");
  assert.deepEqual(new Set(JSON.parse(cloud.records.get("Roster:main")!.value).slots.filter(Boolean)), new Set([id(1), id(2)]));
});

test("backgrounding releases every slot and foregrounding claims them again", async () => {
  const cloud = new TwoDevices();
  const tv = cloud.device("Apple TV");
  tv.setCount(3);
  await tv.update();
  assert.equal(tv.livingCount, 3);
  const epoch = tv.epoch(2)!;
  await tv.sleep();
  assert.equal(tv.livingCount, 0);
  tv.wake();
  await tv.update();
  assert.equal(tv.livingCount, 3);
  assert.ok(tv.epoch(2)! > epoch);
});

test("resting a middle slot gives up its lease while the third fly keeps its identity", async () => {
  const cloud = new TwoDevices();
  const tv = cloud.device("Apple TV");
  tv.setCount(3);
  await tv.update();
  const [resting, third] = [tv.record(1)!.id, tv.record(2)!.id];
  tv.setSlots(0b101);
  await tv.update();
  assert.equal(tv.livingCount, 2);
  assert.equal(tv.epoch(1), null);
  assert.equal(tv.record(2)?.id, third);
  assert.ok(tv.epoch(2) !== null);
  tv.setCount(3);
  await tv.update();
  assert.equal(tv.livingCount, 3);
  assert.equal(tv.record(1)?.id, resting);
});

test("a restarted device recovers a checkpoint only if the observed lease still matches", async () => {
  const cloud = new TwoDevices();
  const first = cloud.device("iPad");
  await first.update();
  const fly = first.record(0)!;
  const epoch = first.epoch(0);
  fly.body = { hunger: 0.42, fullness: 0.1, thirst: 0.5, sleep: null };
  first.checkpoint(0, fly);
  assert.equal(cloud.recovery.get("iPad:Fly:" + fly.id)?.epoch, epoch);
  const restarted = cloud.device("iPad");
  await restarted.update();
  assert.equal(restarted.epoch(0), null);
  cloud.move(LEASE_MS + 5000);
  await restarted.update();
  assert.equal(restarted.record(0)?.body?.hunger, 0.42);
  assert.ok(restarted.epoch(0)! > epoch!);
});

test("transfer preserves compatible memory and notebook progress, and rejects damaged, future and oversized codes", async () => {
  const fly = flyPayload({ id: id(5), name: "June", metSmells: ["fruit"], at: start, born: start - 500, body: null, where: null,
    learned: { v: 1, data: "AAECAw==" }, others: {} });
  const notebook = new Notebook(null, fly.id);
  notebook.unlock("kitchen");
  const code = await encodeTransfer({ fly, notebook: notebook.state });
  const decoded = await decodeTransfer(code);
  assert.deepEqual(decoded.fly, fly);
  assert.ok(decoded.notebook.unlocks.includes("kitchen"));
  await assert.rejects(() => decodeTransfer(code.slice(0, 16) + (code[16] === "A" ? "B" : "A") + code.slice(17)));
  await assert.rejects(() => decodeTransfer("flies2." + code.slice(7)));
  await assert.rejects(() => decodeTransfer("A".repeat(TRANSFER_CODE_LIMIT + 1)));
  await assert.rejects(() => encodeTransfer({ fly: { ...fly, name: "😀".repeat(50_000) }, notebook: notebook.state }));
});
