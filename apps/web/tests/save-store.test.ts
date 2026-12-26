import assert from "node:assert/strict";
import { test } from "node:test";
import { mergeDocument } from "../src/save-documents.ts";
import { SaveProgress } from "../src/save-progress.ts";
import { SaveStore } from "../src/save-store.ts";
import type { DocumentKey, SaveOpen, SaveRequest } from "../src/save-store.ts";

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

function host(local = storage([["flies.icloud", "1"]])) {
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

test("the local adapter preserves settings and rolls back a rejected multi-key import", async () => {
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
  await assert.rejects(store.writeLocal([{ key: "flies.fly.0", value: "replacement" }, { key: "flies.fly.1", value: "{}" }]), /full/);
  assert.equal(local.getItem("flies.fly.0"), "original");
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
