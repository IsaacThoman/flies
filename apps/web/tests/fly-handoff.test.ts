import { test } from "node:test";
import assert from "node:assert/strict";
import { SUMMER } from "@fly/body";
import { MEMORY } from "@fly/brain";
import { createPicnic } from "@fly/world";
import { FlyHandoff, LEASE_MS } from "../src/fly-handoff.ts";
import { FLY_VERSION, Remembered, flyPayload, toBase64 } from "../src/fly-record.ts";
import { Life } from "../src/life.ts";
import { SaveStore } from "../src/save-store.ts";
import type { SaveRequest, SavedCheckpoint } from "../src/save-store.ts";
import { smellMemoryMap } from "../src/smell-memory-map.ts";
import { decodeTransfer, encodeTransfer, TRANSFER_CODE_LIMIT } from "../src/transfer.ts";

type AuthorityRecord = { value: string; version: string; at: number };
const start = Date.UTC(2026, 0, 1);
const id = (n: number) => n.toString(16).padStart(16, "0");

class TwoDevices {
  readonly records = new Map<string, AuthorityRecord>();
  readonly offline = new Set<string>();
  readonly recovery = new Map<string, SavedCheckpoint>();
  readonly legacy = new Map<number, Record<string, unknown>>();
  readonly #versions = { record: 0, id: 1024 };
  failNextWrite?: "refuse" | "disconnect" | "lose reply";
  onRead?: () => void;
  beforeWrite?: (device: string) => void | Promise<void>;
  onWrite?: () => void;
  elapsed = 0;

  move(ms: number) { this.elapsed += ms; }
  fly(slot: number) {
    return { v: FLY_VERSION, id: id(slot + 1), born: start - 50_000, at: start - 25_000, futureNote: { blue: true } };
  }

  write(key: string, value: string) {
    const record = { value, version: String(++this.#versions.record), at: start + this.elapsed };
    this.records.set(key, record);
    return record;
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
        this.onRead?.();
        return JSON.stringify({ ok: true, records: Object.fromEntries(request.keys.map((key) => [key, this.records.get(key) ?? null])) });
      }
      assert.equal(request.op, "compareExchange");
      if (this.beforeWrite) await this.beforeWrite(name);
      const failure = this.failNextWrite;
      this.failNextWrite = undefined;
      if (failure === "refuse") return JSON.stringify({ ok: false, error: "offline" });
      if (failure === "disconnect") throw Error("offline");
      if (request.changes.some((change) => change.version !== (this.records.get(change.key)?.version ?? null))) {
        return JSON.stringify({ ok: false, error: "conflict" });
      }
      const records: Record<string, AuthorityRecord> = {};
      for (const { key, value } of request.changes) records[key] = this.write(key, value);
      this.onWrite?.();
      if (failure === "lose reply") throw Error("offline");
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

async function interruptedRelease(failure: TwoDevices["failNextWrite"], notify = false) {
  const cloud = new TwoDevices();
  const tv = cloud.device("Apple TV");
  const phone = cloud.device("iPhone");
  await tv.update();
  await phone.update();
  const fly = tv.record(0)!;
  tv.onCheckpoint = (slot) => {
    tv.checkpoint(slot, { ...fly, name: "June" });
    if (notify) tv.changed();
  };
  cloud.failNextWrite = failure;
  tv.changed();
  await tv.update();
  assert.equal(tv.epoch(0), null);
  assert.equal(tv.state, "offline");
  tv.checkpoint(0, { ...fly, name: "Too late" });
  return { cloud, tv, phone, key: "Fly:" + fly.id };
}

test("a failed outgoing grant retries its frozen checkpoint on schedule or notification", async () => {
  for (const when of ["timer", "during", "after", "reconnect"]) {
    const { cloud, tv, phone } = await interruptedRelease(when === "timer" ? "refuse" : "disconnect", when === "during");
    if (when === "reconnect") {
      cloud.offline.add("Apple TV");
      cloud.move(5_000);
      await tv.update();
      assert.equal(tv.epoch(0), null);
      cloud.offline.delete("Apple TV");
      tv.changed();
    }
    if (when === "timer") cloud.move(5_000);
    if (when === "after") tv.changed();
    await tv.update();
    phone.changed();
    await phone.update();
    assert.equal(phone.state, "here", when);
    assert.equal(phone.record(0)?.name, "June", when);
    assert.equal(tv.epoch(0), null);
  }
});

test("an uncertain release never reclaims or overwrites a superseding grant", async () => {
  for (const failure of ["lose reply", "disconnect"] as const) {
    const { cloud, tv, phone, key } = await interruptedRelease(failure);
    cloud.offline.add("Apple TV");
    cloud.move(5_000);
    await tv.update();
    assert.equal(tv.epoch(0), null);
    if (failure === "disconnect") cloud.move(LEASE_MS);
    await phone.update();
    assert.equal(phone.state, "here");
    const newer = cloud.records.get(key);
    cloud.offline.delete("Apple TV");
    tv.changed();
    await tv.update();
    assert.equal(tv.where, "iPhone");
    assert.equal(tv.epoch(0), null);
    assert.equal(cloud.records.get(key), newer);
  }
});

async function learningFly() {
  const cloud = new TwoDevices();
  const tv = cloud.device("Apple TV");
  const phone = cloud.device("iPhone");
  await tv.update();
  const { layoutHash, edgeCount, smells } = smellMemoryMap();
  const memory = new Uint8Array(MEMORY.header + MEMORY.entry);
  const view = new DataView(memory.buffer);
  [MEMORY.magic, MEMORY.version, layoutHash, edgeCount, 0, 1, smells[0].sweet[0]].forEach((n, i) => view.setUint32(4 * i, n, true));
  memory[MEMORY.header + 4] = 200;
  const life = new Life(createPicnic(), {
    status: "running", error: null, neurons: 0, connections: 0, eyes: null,
    regionRates: new Float32Array(), state: null, stateAt: 0, tick() {}, dispose() {},
    exportMemory: async () => memory.slice(),
  });
  const remembered = new Remembered(() => id(1), null);
  remembered.sync = tv;
  remembered.arrive(0, life, tv.time(), SUMMER, "picnic", true);
  await remembered.save(0, life, "picnic", tv.time());
  const previous = toBase64(memory);
  memory[MEMORY.header + 4] = 40;
  life.hunger.level = 0.4;
  tv.onCheckpoint = (slot) => remembered.checkpoint(slot, life, "picnic", tv.time());
  return { cloud, tv, phone, remembered, life, memory, previous, key: "Fly:" + tv.record(0)!.id };
}

for (const reason of ["live handoff", "sleep", "local opt-out"]) {
  test(`${reason} sends the brain's latest learned weight with the current body`, async () => {
    const { tv, phone, life, remembered, memory } = await learningFly();
    await phone.update();
    if (reason === "live handoff") {
      tv.changed();
      await tv.update();
    } else if (reason === "sleep") {
      void remembered.save(0, life, "picnic", tv.time());
      await tv.sleep();
    } else {
      await tv.sleep({ onStaged: () => { remembered.sync = undefined; } });
      assert.equal(remembered.sync, undefined);
    }
    phone.changed();
    await phone.update();
    assert.equal(phone.state, "here");
    assert.equal(phone.record(0)?.body?.hunger, 0.4);
    assert.equal(phone.record(0)?.learned?.data, toBase64(memory));
  });
}

test("a request racing the release write receives the staged checkpoint without another sender frame", async () => {
  for (const local of [false, true]) {
    const { cloud, tv, phone, remembered, memory, key } = await learningFly();
    remembered.get(0)!.metSmells = ["banana"];
    let attempts = 0;
    cloud.beforeWrite = async (device) => {
      if (device === "Apple TV" && ++attempts === 1) await phone.update();
    };
    await tv.sleep(local ? { onStaged: () => { remembered.sync = undefined; } } : {});
    assert.equal(attempts, 2);
    assert.equal(tv.epoch(0), null);
    assert.equal(tv.where, "iPhone");
    assert.equal(JSON.parse(cloud.records.get(key)!.value).sequence, 1);
    cloud.move(LEASE_MS + 5_000);
    await phone.update();
    assert.equal(phone.state, "here");
    assert.equal(phone.record(0)?.learned?.data, toBase64(memory));
    assert.deepEqual(phone.record(0)?.metSmells, ["banana"]);
    assert.equal(phone.record(0)?.body?.hunger, 0.4);
  }
});

test("a release conflict never writes through a different session, epoch or grant", async () => {
  for (const changed of ["session", "epoch", "grant"]) {
    const { cloud, tv, key } = await learningFly();
    let newer: AuthorityRecord | undefined;
    let attempts = 0;
    cloud.beforeWrite = () => {
      if (++attempts > 1) return;
      const next = JSON.parse(cloud.records.get(key)!.value);
      if (changed === "epoch") next.lease.epoch++;
      else next.lease.holder[changed] = id(123);
      next.payload.name = "June";
      newer = cloud.write(key, JSON.stringify(next));
    };
    await tv.sleep();
    assert.equal(attempts, 1, changed);
    assert.equal(tv.record(0)?.name, "June", changed);
    assert.equal(cloud.records.get(key), newer, changed);
    assert.equal(tv.epoch(0), null);
  }
});

test("repeated conflicts stop after three release attempts and only a live sender retries later", async () => {
  for (const live of [false, true]) {
    const { cloud, tv, phone, memory, key } = await learningFly();
    await phone.update();
    const before = cloud.records.get(key)!;
    let attempts = 0;
    cloud.beforeWrite = () => {
      if (++attempts <= 3) cloud.write(key, before.value);
    };
    tv.changed();
    await (live ? tv.update() : tv.sleep());
    assert.equal(attempts, 3);
    assert.equal(tv.epoch(0), null);
    assert.equal(tv.update(), undefined);
    cloud.beforeWrite = undefined;
    cloud.move(5_000);
    if (live) {
      await tv.update();
      phone.changed();
      await phone.update();
      assert.equal(phone.state, "here");
      assert.equal(phone.record(0)?.learned?.data, toBase64(memory));
    } else {
      tv.changed();
      assert.equal(tv.update(), undefined);
    }
  }
});

test("sleep does not retry offline or uncertain release writes", async () => {
  for (const failure of ["refuse", "disconnect", "lose reply"] as const) {
    const { cloud, tv } = await learningFly();
    let attempts = 0;
    cloud.beforeWrite = () => { attempts++; };
    cloud.failNextWrite = failure;
    await tv.sleep();
    assert.equal(attempts, 1, failure);
    assert.equal(tv.epoch(0), null);
    assert.equal(tv.update(), undefined);
  }
});

test("a local opt-out joining a pending sleep waits for the same export, then detaches before release I/O", async () => {
  const { cloud, tv, remembered, life, memory } = await learningFly();
  let answer!: (memory: Uint8Array) => void;
  let exports = 0, reads = 0;
  life.brain.exportMemory = () => new Promise((resolve) => { exports++; answer = resolve; });
  cloud.onRead = () => { reads++; };
  const sleep = tv.sleep();
  const local = tv.sleep({ onStaged: () => {
    assert.equal(tv.epoch(0), null);
    assert.equal(reads, 0);
    remembered.sync = undefined;
  } });
  tv.wake();
  assert.equal(exports, 1);
  assert.equal(remembered.sync, tv);
  answer(memory);
  await Promise.all([sleep, local]);
  assert.equal(remembered.sync, undefined);
  assert.equal(reads, 1);
  assert.equal(tv.record(0)?.learned?.data, toBase64(memory));
});

test("suspending and waking during local opt-out leaves staging and release intact", async () => {
  for (const away of [0, 8 * 3_600_000]) {
    const { cloud, tv, phone, remembered, life, memory } = await learningFly();
    let answer!: (memory: Uint8Array) => void;
    life.brain.exportMemory = () => new Promise((resolve) => { answer = resolve; });
    let writes = 0, staged = 0;
    cloud.onWrite = () => { writes++; };
    cloud.onRead = () => tv.wake();
    const local = tv.sleep({ onStaged: () => { staged++; remembered.sync = undefined; } });
    const background = tv.sleep({ suspended: true });
    tv.wake();
    assert.equal(tv.update(), undefined);
    answer(memory);
    await Promise.all([local, background]);
    assert.equal(staged, 1);
    assert.equal(writes, 1);
    assert.equal(tv.epoch(0), null);
    assert.equal(remembered.sync, undefined);
    cloud.onRead = undefined;
    cloud.move(away);
    await phone.update();
    assert.equal(phone.state, "here");
    assert.equal(phone.record(0)?.learned?.data, toBase64(memory));
    assert.equal(phone.record(0)?.body?.hunger, 0.4);
  }
});

test("sleep bounds the wait, skips it on TV suspension and ignores a late brain reply in a new epoch", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  for (const cause of ["timeout", "suspended", "suspended during sleep", "expiry"]) {
    const { cloud, tv, life, remembered, memory, previous } = await learningFly();
    const epoch = tv.epoch(0)!;
    if (cause === "expiry") cloud.move(LEASE_MS - 10);
    let answer!: (memory: Uint8Array) => void;
    life.brain.exportMemory = () => new Promise((resolve) => { answer = resolve; });
    let exportDone: Promise<unknown> | undefined;
    tv.onCheckpoint = (slot) => exportDone = remembered.checkpoint(slot, life, "picnic", tv.time());
    const sleep = tv.sleep({ suspended: cause === "suspended" });
    if (cause === "suspended during sleep") void tv.sleep({ suspended: true });
    if (cause.startsWith("suspended")) assert.equal(tv.epoch(0), null);
    else {
      const ms = cause === "expiry" ? 10 : 1_000;
      cloud.move(ms);
      t.mock.timers.tick(ms);
    }
    await sleep;
    assert.equal(tv.epoch(0), null);
    assert.equal(tv.record(0)?.body?.hunger, 0.4, cause);
    assert.equal(tv.record(0)?.learned?.data, previous, cause);
    tv.wake();
    await tv.update();
    assert.ok(tv.epoch(0)! > epoch);
    answer(memory);
    await exportDone;
    assert.equal(remembered.get(0)?.learned?.data, previous, cause);
    assert.equal(tv.epoch(0), epoch + 1);
  }
});

test("wake cancels ordinary sleep and account changes cancel even a local opt-out", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  for (const stopAtRead of [0, 1, 2]) {
    for (const cancel of ["wake", "accountChanged"] as const) {
      const { cloud, tv, life, key } = await learningFly();
      const before = cloud.records.get(key)!;
      const epoch = tv.epoch(0)!;
      let staged = 0, reads = 0, writes = 0;
      cloud.onRead = () => { if (++reads === stopAtRead) tv[cancel](); };
      cloud.beforeWrite = () => { if (++writes === 1 && stopAtRead === 2) cloud.write(key, before.value); };
      if (!stopAtRead) life.brain.exportMemory = () => new Promise(() => {});
      const sleep = tv.sleep(cancel === "wake" ? {} : { onStaged: () => { staged++; } });
      if (!stopAtRead) tv[cancel]();
      await sleep;
      cloud.onRead = cloud.beforeWrite = undefined;
      assert.equal(staged, cancel === "wake" ? 0 : 1);
      assert.equal(reads, stopAtRead);
      assert.equal(writes, stopAtRead === 2 ? 1 : 0);
      assert.equal(cloud.records.get(key)?.value, before.value);
      await tv.update();
      if (cancel === "wake") assert.equal(tv.epoch(0), epoch + 1);
      else {
        assert.equal(tv.state, "account");
        assert.equal(tv.epoch(0), null);
        assert.equal(cloud.records.get(key)?.value, before.value);
      }
    }
  }
});

async function pendingHandoff(elapsed = 0) {
  const cloud = new TwoDevices();
  const tv = cloud.device("Apple TV");
  const phone = cloud.device("iPhone");
  await tv.update();
  await phone.update();
  cloud.move(elapsed);
  const fly = tv.record(0)!;
  let answer!: () => void, fail!: (error: Error) => void;
  const reply = new Promise<void>((resolve, reject) => { answer = resolve; fail = reject; });
  const started = new Promise<void>((resolve) => {
    tv.onCheckpoint = async (slot) => {
      tv.checkpoint(slot, { ...fly, name: "June" });
      resolve();
      await reply;
      tv.checkpoint(slot, { ...fly, name: "Late" });
    };
  });
  tv.changed();
  const release = tv.update();
  await started;
  assert.notEqual(tv.epoch(0), null);
  return { cloud, tv, phone, key: "Fly:" + fly.id, release, answer, fail };
}

test("a stalled or failed export still hands off the staged save, and sleep never waits for another frame", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  for (const cause of ["timeout", "failure", "sleep"]) {
    const { cloud, tv, phone, release, answer, fail } = await pendingHandoff();
    if (cause === "timeout") {
      cloud.move(1_000);
      t.mock.timers.tick(1_000);
    } else if (cause === "failure") fail(Error("brain stopped"));
    else {
      const asleep = tv.sleep();
      assert.equal(tv.epoch(0), null);
      await asleep;
    }
    await release;
    assert.equal(tv.epoch(0), null, cause);
    answer();
    phone.changed();
    await phone.update();
    assert.equal(phone.state, "here", cause);
    assert.equal(phone.record(0)?.name, "June", cause);
  }
});

test("changing accounts cancels a pending export without releasing to the old account", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { cloud, tv, key, release, answer } = await pendingHandoff();
  const before = cloud.records.get(key);
  tv.accountChanged();
  await release;
  answer();
  await tv.update();
  assert.equal(tv.state, "account");
  assert.equal(tv.epoch(0), null);
  assert.equal(cloud.records.get(key), before);
});

test("waiting for a checkpoint stops at lease expiry without writing under the expired grant", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { cloud, tv, phone, key, release, answer } = await pendingHandoff(LEASE_MS - 10);
  const before = cloud.records.get(key);
  cloud.move(10);
  t.mock.timers.tick(10);
  await release;
  assert.equal(tv.epoch(0), null);
  assert.equal(cloud.records.get(key), before);
  cloud.move(5_000);
  await phone.update();
  assert.equal(phone.state, "here");
  answer();
  await tv.update();
  assert.equal(tv.epoch(0), null);
  assert.equal(tv.where, "iPhone");
});

test("renewal includes the brain's reply without extending the lease by the time spent waiting", async () => {
  const cloud = new TwoDevices();
  const tv = cloud.device("Apple TV");
  await tv.update();
  const fly = tv.record(0)!;
  cloud.move(LEASE_MS / 3);
  tv.onCheckpoint = async (slot) => {
    await Promise.resolve();
    cloud.move(250);
    tv.checkpoint(slot, { ...fly, name: "June" });
  };
  await tv.update();
  assert.equal(tv.record(0)?.name, "June");
  cloud.move(LEASE_MS - 250);
  assert.equal(tv.epoch(0), null);
});

test("losing a renewal reply does not end the live epoch or drop a newer checkpoint", async () => {
  const cloud = new TwoDevices();
  const tv = cloud.device("Apple TV");
  await tv.update();
  const epoch = tv.epoch(0);
  cloud.move(LEASE_MS / 3);
  cloud.failNextWrite = "lose reply";
  await tv.update();
  tv.checkpoint(0, { ...tv.record(0)!, name: "June" });
  cloud.move(5_000);
  await tv.update();
  assert.equal(tv.epoch(0), epoch);
  assert.equal(tv.record(0)?.name, "June");
});

test("a renewal reply after wake cannot revive the epoch that was put to sleep", async () => {
  const cloud = new TwoDevices();
  const tv = cloud.device("Apple TV");
  await tv.update();
  const epoch = tv.epoch(0)!;
  let sleep: Promise<void> | undefined;
  cloud.onWrite = () => {
    cloud.onWrite = undefined;
    sleep = tv.sleep();
    tv.wake();
  };
  cloud.move(LEASE_MS / 3);
  await tv.update();
  await sleep;
  assert.equal(tv.epoch(0), null);
  await tv.update();
  assert.equal(tv.epoch(0), epoch + 1);
});

test("a foreground opt-out can still collect the brain during a pending renewal", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { cloud, tv, life, remembered, memory } = await learningFly();
  let started!: () => void;
  const renewing = new Promise<void>((resolve) => { started = resolve; });
  const exportMemory = life.brain.exportMemory;
  life.brain.exportMemory = () => {
    started();
    return new Promise(() => {});
  };
  cloud.move(LEASE_MS / 3);
  const renewal = tv.update();
  await renewing;
  life.brain.exportMemory = exportMemory;
  await tv.sleep({ onStaged: () => { remembered.sync = undefined; } });
  await renewal;
  assert.equal(tv.record(0)?.learned?.data, toBase64(memory));
});

test("a request arriving during a renewal survives the delayed checkpoint", async () => {
  const cloud = new TwoDevices();
  const tv = cloud.device("Apple TV");
  const phone = cloud.device("iPhone");
  await tv.update();
  const fly = tv.record(0)!;
  tv.onCheckpoint = async (slot) => {
    await phone.update();
    tv.checkpoint(slot, { ...fly, name: "June" });
  };
  cloud.move(LEASE_MS / 3);
  await tv.update();
  assert.equal(tv.state, "here");
  assert.equal(phone.where, "Apple TV");
  cloud.move(5_000);
  await tv.update();
  phone.changed();
  await phone.update();
  assert.equal(tv.epoch(0), null);
  assert.equal(phone.state, "here");
  assert.equal(phone.record(0)?.name, "June");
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

test("sleep stages every body under one deadline even when another brain stalls or fails", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const cloud = new TwoDevices();
  const tv = cloud.device("Apple TV");
  tv.setCount(3);
  await tv.update();
  tv.onCheckpoint = async (slot) => {
    const fly = tv.record(slot)!;
    tv.checkpoint(slot, { ...fly, name: "June" });
    if (slot === 0) return new Promise(() => {});
    if (slot === 1) throw Error("brain stopped");
    await Promise.resolve();
    tv.checkpoint(slot, { ...fly, name: "Saffron" });
  };
  const sleep = tv.sleep();
  assert.equal(cloud.recovery.size, 3);
  cloud.move(1_000);
  t.mock.timers.tick(1_000);
  await sleep;
  assert.deepEqual([0, 1, 2].map((slot) => tv.record(slot)?.name), ["June", "June", "Saffron"]);
  assert.equal(tv.livingCount, 0);
});

test("a grant acquired as the TV suspends is released with the other slots", async () => {
  const cloud = new TwoDevices();
  const tv = cloud.device("Apple TV", new Map([[1, cloud.fly(1)]]));
  await tv.update();
  let sleep: Promise<void> | undefined;
  cloud.onWrite = () => {
    cloud.onWrite = undefined;
    sleep = tv.sleep({ suspended: true });
  };
  tv.setCount(2);
  await tv.update();
  await sleep;
  assert.equal(tv.livingCount, 0);
  for (const slot of [0, 1]) {
    const checkpoint = JSON.parse(cloud.records.get("Fly:" + tv.record(slot)!.id)!.value);
    assert.equal(checkpoint.lease.holder, null);
    assert.equal(checkpoint.lease.epoch, 1);
  }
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

test("transfer preserves compatible memory and rejects damaged, future and oversized codes", async () => {
  const fly = flyPayload({ id: id(5), name: "June", metSmells: ["fruit"], at: start, born: start - 500, body: null, where: null,
    learned: { v: 1, data: "AAECAw==" }, others: {} });
  const code = await encodeTransfer({ fly });
  const decoded = await decodeTransfer(code);
  assert.deepEqual(decoded.fly, fly);
  await assert.rejects(() => decodeTransfer(code.slice(0, 16) + (code[16] === "A" ? "B" : "A") + code.slice(17)));
  await assert.rejects(() => decodeTransfer("flies2." + code.slice(7)));
  await assert.rejects(() => decodeTransfer("A".repeat(TRANSFER_CODE_LIMIT + 1)));
  await assert.rejects(() => encodeTransfer({ fly: { ...fly, name: "😀".repeat(50_000) } }));
});
