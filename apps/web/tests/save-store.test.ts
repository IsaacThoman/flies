import assert from "node:assert/strict";
import { test } from "node:test";
import { mergeDocument } from "../src/save-documents.ts";
import { SaveProgress } from "../src/save-progress.ts";
import { SaveStore } from "../src/save-store.ts";
import type { DocumentKey, SaveOpen, SaveRequest } from "../src/save-store.ts";
import { browserStorage } from "../src/settings.ts";

const pref = (value: unknown, counter = 0, replica = "device1") => JSON.stringify({ v: 1, counter, replica, value });

function storage(entries: readonly (readonly [string, string])[] = []) {
  const values = new Map(entries);
  return {
    values,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
    removeItem: (key: string) => void values.delete(key),
  };
}

function host(local = storage([["flies.icloud", "1"], ["flies.icloud.replica", "device1"]])) {
  const documents: Partial<Record<DocumentKey, string>> = {};
  const pending: Partial<Record<DocumentKey, string>> = {};
  const conflicts = new Set<DocumentKey>();
  const assets = new Map<DocumentKey, string>();
  const requests: SaveRequest[] = [];
  const eventTarget = new EventTarget();
  const remote = { replica: "device1", reject: false, rejectRead: false, enabled: true };
  const store = new SaveStore(local, async (text) => {
    const req = JSON.parse(text) as SaveRequest;
    requests.push(req);
    if (req.op === "open" || req.op === "refresh") {
      if (remote.rejectRead) throw new Error("bridge interrupted");
      const reply: SaveOpen = { ok: true, device: "TV", replica: remote.replica, enabled: req.active === true && remote.enabled, documents, pending, conflicts: [...conflicts] };
      return JSON.stringify(reply);
    }
    if (req.op === "write") {
      if (remote.reject) return JSON.stringify({ ok: false, error: "quota" });
      for (const { key, value, asset } of req.changes) {
        if (asset) assets.set(key, asset);
        pending[key] = value;
        conflicts.delete(key);
      }
    }
    if (req.op === "discard") for (const key of req.keys) {
      delete pending[key];
      conflicts.delete(key);
    }
    if (req.op === "asset") return JSON.stringify({ ok: true, asset: assets.get(req.key) });
    return JSON.stringify({ ok: true });
  }, eventTarget);
  return { store, local, documents, pending, conflicts, assets, requests, remote, eventTarget };
}

test("the local adapter preserves settings and rolls back a rejected multi-key import", () => {
  const local = storage([["flies.fly.0", "original"]]);
  const set = local.setItem;
  local.setItem = (key, value) => {
    if (key === "flies.fly.1") throw new Error("full");
    set(key, value);
  };
  const store = new SaveStore(local, undefined);
  const progress = new SaveProgress(store);
  const settings = progress.settings();
  settings.hints = false;
  progress.saveSettings(settings);
  assert.equal(JSON.parse(local.getItem("flies.settings")!).hints, false);
  assert.throws(() => store.writeLocal([{ key: "flies.fly.0", value: "replacement" }, { key: "flies.fly.1", value: "{}" }]), /full/);
  assert.equal(local.getItem("flies.fly.0"), "original");
});

test("a browser import verifies and rolls back only the current slots", () => {
  const local = storage([["flies.fly.0", "old"], ["flies.web.fly.1", "kept"]]);
  const store = new SaveStore(browserStorage(local));
  const set = local.setItem;
  local.setItem = (key, value) => {
    if (key !== "flies.web.fly.1") set(key, value);
  };
  assert.throws(() => store.writeLocal([{ key: "flies.fly.0", value: "replacement" }, { key: "flies.fly.1", value: "other" }]), /not saved/);
  assert.deepEqual(Object.fromEntries(local.values), { "flies.fly.0": "old", "flies.web.fly.1": "kept" });
  local.setItem = () => {};
  assert.throws(() => store.writeLocal([{ key: "flies.fly.0", value: "old" }]), /not saved/, "the identical old copy is not a receipt");
});

test("local single-fly settings leave the saved roster and unavailable places intact", () => {
  const kept = {
    displayRevision: 1, flies: 2, restingFlies: 1, followedFly: 1, visit: 1, wallpaperPlaces: "turns",
    pixels: "chunky", eyes: "low", place: "restaurant",
  };
  for (const edition of ["web", "tv", "full"] as const) {
    const local = storage([["flies.settings", JSON.stringify(kept)]]);
    const progress = new SaveProgress(new SaveStore(local, undefined), edition);
    const live = progress.settings();
    assert.equal(live.place, edition === "full" ? "restaurant" : "lab");
    assert.equal(live.flies, 1);
    assert.equal(live.visit, -1);
    assert.equal(live.eyes, "high");
    live.wallpaperAfter = 0;
    progress.saveSettings(live);
    const saved = JSON.parse(local.getItem("flies.settings")!);
    for (const [key, value] of Object.entries(kept)) assert.equal(saved[key], value, key);
    assert.equal(saved.wallpaperAfter, 0);
    assert.equal(live.flies, 1);
    progress.saveSettings(live, "lab");
    assert.equal(JSON.parse(local.getItem("flies.settings")!).place, "lab");
  }
});

test("a TV fallback leaves a phone's café alone until the Lab print is actually chosen", async () => {
  const { store, documents, pending } = host();
  documents["Pref:place"] = pref("restaurant", 6, "phone");
  await store.open();
  const progress = new SaveProgress(store, "tv");
  const live = progress.settings();
  assert.equal(live.place, "lab");
  live.wallpaperAfter = 0;
  progress.saveSettings(live);
  await new Promise<void>(resolve => setImmediate(resolve));
  assert.equal(pending["Pref:place"], undefined);
  documents["Pref:place"] = pref("restaurant", 8, "phone");
  await store.refresh();
  store.flushEvents();
  progress.saveSettings(live, "lab");
  await new Promise<void>(resolve => setImmediate(resolve));
  assert.deepEqual(JSON.parse(pending["Pref:place"]!), JSON.parse(pref("lab", 9)));
});

test("native use is explicit, and a local receipt survives an interrupted cache read", async () => {
  const { store, local, remote, requests } = host(storage());
  await store.open();
  assert.deepEqual(requests[0], { op: "open", active: false });
  const value = pref(false, 2);
  const change = { key: "Pref:hints", value } as const;
  assert.deepEqual(await store.write([change]), { ok: false, error: "account" });
  local.setItem("flies.icloud", "1");
  await store.refresh();
  assert.equal(store.bind(remote.replica), true);
  assert.deepEqual(await store.write([change]), { ok: true });
  remote.rejectRead = true;
  await store.refresh(false);
  assert.equal(store.snapshot.pending?.["Pref:hints"], value);
  assert.deepEqual(requests.at(-1), { op: "open", active: true });
});

test("preferences use logical revisions and preserve unsupported schema versions", () => {
  const a = pref("lively", 3, "a");
  const b = pref("natural", 3, "b");
  assert.equal(mergeDocument("Pref:pace", a, b), b);
  assert.equal(mergeDocument("Pref:pace", b, a), b);
  assert.equal(mergeDocument("Pref:pace", a, pref("bad", 4)), a);
  const future = JSON.stringify({ v: 2, counter: 1, replica: "b", value: "natural" });
  assert.equal(mergeDocument("Pref:pace", a, future), future);
});

test("legacy import retries local failures and keeps device-only keys private", async () => {
  const local = storage([
    ["flies.icloud", "1"],
    ["flies.icloud.replica", "device1"],
    ["flies.settings", JSON.stringify({ pace: "lively", hints: false, visit: 1, pixels: "classic" })],
    ["flies.table", JSON.stringify({ key: "local-room-secret", table: "example" })],
  ]);
  const { store, remote, documents, requests } = host(local);
  documents["Pref:pace"] = pref("natural", 2);
  await store.open();
  const progress = new SaveProgress(store);
  remote.reject = true;
  assert.equal(await progress.importLegacy(), false);
  assert.equal(local.getItem("flies.icloud.progress-import"), null);
  remote.reject = false;
  assert.equal(await progress.importLegacy(), true);
  assert.equal(progress.settings().pace, "natural");
  assert.equal(progress.settings().hints, false);
  assert.ok(!JSON.stringify(requests).includes("local-room-secret"));
});

test("refreshes apply pending merge results at a frame boundary and stop syncing on account change", async () => {
  const { store, documents, local, remote } = host();
  documents["Pref:hints"] = pref(false, 2);
  await store.open();
  const progress = new SaveProgress(store);
  assert.equal(progress.settings().hints, false);
  const updates: unknown[] = [];
  progress.onChanged((update) => updates.push(update));
  documents["Pref:hints"] = pref(true, 3);
  await store.refresh();
  assert.deepEqual(updates, []);
  store.flushEvents();
  assert.deepEqual(updates, [{ settings: { hints: true } }]);
  assert.equal(local.getItem("flies.settings"), null);
  remote.replica = "device2";
  await store.refresh();
  store.flushEvents();
  assert.equal(store.active, false);
  assert.equal(progress.synced, false);
  assert.equal(await progress.importLegacy(), false);
});

test("an iCloud mode change requires a durable choice before the game switches profiles", async () => {
  const { store, local, requests } = host();
  await store.open();
  assert.ok(store.active);
  const write = local.setItem;
  local.setItem = () => { throw new Error("quota"); };
  assert.equal(store.setCloudPreference(false), false);
  assert.ok(store.active);
  local.setItem = () => {};
  assert.equal(store.setCloudPreference(false), false);
  assert.ok(store.active);
  local.setItem = write;
  assert.ok(store.setCloudPreference(false));
  assert.equal(store.active, false);
  await store.deactivateAfter(undefined);
  assert.equal(requests.at(-1)?.op, "deactivate");
  assert.ok(store.setCloudPreference(true));
  assert.ok(store.active);
  assert.equal(new SaveStore(null).setCloudPreference(true), false);
});

test("an opt-in flag alone never assigns a fly to the next account that opens", async () => {
  for (const silent of [true, false]) {
    const local = storage([["flies.icloud", "1"]]);
    const { store, remote } = host(local);
    await store.open();
    assert.equal(store.active, false);
    const set = local.setItem;
    local.setItem = (key, value) => {
      if (key !== "flies.icloud.replica") return set(key, value);
      if (!silent) throw Error("quota");
    };
    assert.equal(store.bind("device1"), false);
    assert.equal(local.getItem("flies.icloud.replica"), null);
    local.setItem = set;
    remote.replica = "device2";
    await store.refresh();
    assert.equal(store.active, false);
    const { store: next, remote: account } = host(local);
    account.replica = "device2";
    await next.open();
    assert.equal(next.active, false);
    assert.equal(next.bind("device2"), true);
    assert.equal(next.ownsLegacy, false);
  }
});

test("a second account in the first refresh needs its own choice and cannot inherit the local fly", async () => {
  const local = storage();
  const target = new EventTarget();
  let replica = "first";
  let change = true;
  let resume!: () => void, reading!: () => void;
  const next = new Promise<void>(resolve => { resume = resolve; });
  const started = new Promise<void>(resolve => { reading = resolve; });
  const store = new SaveStore(local, async text => {
    const req = JSON.parse(text) as SaveRequest;
    if (req.op !== "refresh" && req.op !== "open") throw Error("unexpected write");
    const reply = JSON.stringify({ ok: true, enabled: req.active, replica, device: "TV", documents: {} });
    if (req.active && change) {
      change = false;
      replica = "second";
      target.dispatchEvent(new Event("flies-save-changed"));
    } else if (req.active) {
      reading();
      await next;
    }
    return reply;
  }, target);
  await store.open();
  assert.ok(store.setCloudPreference(true));
  const choosing = store.chooseAccount();
  await started;
  assert.equal(store.snapshot.replica, "first");
  assert.equal(store.active, false, "uploads wait until the account settles");
  assert.equal(await store.chooseAccount(), null, "a second press cannot replace an outstanding choice");
  resume();
  assert.equal(await choosing, "changed");
  assert.equal(store.snapshot.replica, "second");
  assert.equal(store.active, false);
  assert.equal(local.getItem("flies.icloud.replica"), "first");
  assert.equal(await store.chooseAccount(), "bound");
  assert.ok(store.active);
  assert.equal(store.ownsLegacy, false);
  replica = "first";
  assert.equal(await store.chooseAccount(), "changed", "a known account must still match the refresh");
  assert.equal(await store.chooseAccount(), "bound");
  assert.ok(store.ownsLegacy);
});

test("switching back to local cancels an outstanding account choice", async () => {
  const { store, local } = host(storage());
  await store.open();
  assert.ok(store.setCloudPreference(true));
  const choosing = store.chooseAccount();
  assert.ok(store.setCloudPreference(false));
  assert.equal(await choosing, null);
  assert.equal(store.active, false);
  assert.equal(local.getItem("flies.icloud.replica"), null);
  assert.equal(local.getItem("flies.icloud.legacy-owner"), null);
});

test("changing accounts cannot inherit the first account’s fly after a partial binding", async () => {
  const { store, local, remote } = host(storage([["flies.icloud", "1"]]));
  const set = local.setItem;
  local.setItem = (key, value) => {
    if (key === "flies.icloud.legacy-owner") throw Error("quota");
    set(key, value);
  };
  await store.open();
  assert.equal(store.bind("device1"), false);
  assert.equal(store.ownsLegacy, false);
  assert.equal(local.getItem("flies.icloud.replica"), "device1");
  assert.equal(store.active, false, "an incomplete binding cannot start a new cloud profile");
  remote.replica = "device2";
  await store.refresh();
  assert.equal(store.bind("device2"), false, "can't forget the previous account until ownership is durable");
  local.setItem = set;
  assert.ok(store.bind("device2"));
  assert.equal(store.ownsLegacy, false);
  remote.replica = "device1";
  await store.refresh();
  assert.ok(store.bind("device1"));
  assert.ok(store.ownsLegacy);
  local.setItem("flies.icloud.legacy-owner", "{");
  assert.equal(store.ownsLegacy, false, "an unreadable marker does not authorize an upload");
});

test("a silently rejected local replacement is reported before any profile change", () => {
  const local = storage([["flies.fly.0", "original"]]);
  const store = new SaveStore(local, undefined);
  local.setItem = () => {};
  assert.throws(() => store.writeLocal([{ key: "flies.fly.0", value: "replacement" }]), /not saved/);
  assert.equal(local.getItem("flies.fly.0"), "original");
});
