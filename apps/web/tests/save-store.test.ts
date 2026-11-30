import assert from "node:assert/strict";
import { test } from "node:test";
import type { PhotoAssessment } from "../src/journal/framing.ts";
import { encodeJpeg, jpegDataUrl } from "../src/journal/jpeg.ts";
import { Photos } from "../src/journal/photos.ts";
import { Journal, journalKey, memoryShelf } from "../src/journal/store.ts";
import { Notebook, NOTEBOOK_KEY, readNotebook } from "../src/notebook/notebook.ts";
import { makeAlbumEntry, mergeAlbum, mergeDocument, PHOTO_DELETED, pictureDigest, readAlbum, readBuild } from "../src/save-documents.ts";
import { SaveProgress } from "../src/save-progress.ts";
import { SaveStore } from "../src/save-store.ts";
import type { DocumentKey, SaveOpen, SaveRequest } from "../src/save-store.ts";

const fly = "112233445566";
const other = "66778899aabb";
const piece = ["wall", 100, 100, 0, 0];
const pref = (value: unknown, counter = 0, replica = "device1") => JSON.stringify({ v: 1, counter, replica, value });
const jpeg = (color: number) => jpegDataUrl(encodeJpeg(new Uint8Array([color, 80, 120, 255]), 1, 1));
const assessment: PhotoAssessment = {
  score: { stars: 3, inFrame: true, fill: 0.5, size: 1, facing: 1, visibility: 1, sharpness: 1 },
  matches: ["meal:sugar", "groom"],
};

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

test("the local adapter preserves the settings and build keys and rolls back a rejected import", async () => {
  const local = storage([["flies.fly.0", "original"]]);
  const set = local.setItem;
  local.setItem = (key, value) => {
    if (key === NOTEBOOK_KEY) throw new Error("full");
    set(key, value);
  };
  const store = new SaveStore(local, undefined);
  const progress = new SaveProgress(store);
  const settings = progress.settings();
  settings.hints = false;
  progress.saveSettings(settings);
  progress.saveBuilds({ picnic: [piece] });
  assert.equal(JSON.parse(local.getItem("flies.settings")!).hints, false);
  assert.deepEqual(JSON.parse(local.getItem("flies.builds")!), { picnic: [piece] });
  await assert.rejects(store.writeLocal([{ key: "flies.fly.0", value: "replacement" }, { key: NOTEBOOK_KEY, value: "{}" }]), /full/);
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

test("preferences and whole-place layouts use logical revisions, including clears", () => {
  const a = pref("lively", 3, "a");
  const b = pref("natural", 3, "b");
  assert.equal(mergeDocument("Pref:pace", a, b), b);
  assert.equal(mergeDocument("Pref:pace", b, a), b);
  assert.equal(mergeDocument("Pref:pace", a, pref("bad", 4)), a);
  const built = pref([piece], 4);
  const cleared = pref([], 5);
  assert.deepEqual(readBuild("picnic", built)?.value, [piece]);
  assert.equal(mergeDocument("Build:picnic", built, cleared), cleared);
  assert.equal(mergeDocument("Build:picnic", cleared, built), cleared);
});

test("notebook merge retains independent witnesses and fields, and ignores unsupported schema changes", () => {
  const first = new Notebook(null, fly);
  first.grant("place:picnic", 1, fly, "picnic");
  const second = new Notebook(null, other);
  second.grant("meal:sugar", 2, other, "picnic");
  const a = JSON.stringify({ ...first.state, futureA: 1 });
  const b = JSON.stringify({ ...second.state, futureB: 2 });
  const merged = mergeDocument("Notebook:main", a, b)!;
  assert.equal(mergeDocument("Notebook:main", b, a), merged);
  const doc = JSON.parse(merged);
  assert.deepEqual(Object.keys(readNotebook(doc)!.grants), ["meal:sugar", "place:picnic"]);
  assert.equal(doc.futureA + doc.futureB, 3);
  const future = JSON.stringify({ ...second.state, v: 2 });
  assert.equal(mergeDocument("Notebook:main", a, future), future);
});

test("deleting the winning photograph preserves the next candidate regardless of merge order", () => {
  const a = new Notebook(null, fly);
  const b = new Notebook(null, other);
  const removed = new Notebook(null, fly, () => true);
  for (const notebook of [a, b, removed]) notebook.grant("meal:sugar", 10, fly, "picnic");
  assert.ok(a.photograph("meal:sugar", "pictureA", 3));
  assert.ok(b.photograph("meal:sugar", "pictureB", 2));
  removed.forgetPhoto("pictureA");
  const key = "Notebook:main";
  const [first, second, deletion] = [a, b, removed].map((notebook) => JSON.stringify(notebook.state));
  const left = mergeDocument(key, mergeDocument(key, first, second), deletion);
  const right = mergeDocument(key, first, mergeDocument(key, second, deletion));
  assert.equal(left, right);
  assert.deepEqual(JSON.parse(left!).grants["meal:sugar"][4], ["pictureB", 2]);
});

test("album identities deduplicate old pictures and give new photos independent IDs", () => {
  const photo = { kind: "photo", key: "", label: "", place: "picnic", at: 10, picture: { url: jpeg(20), w: 1, h: 1 } } as const;
  assert.ok(pictureDigest(photo.picture.url, 1, 1));
  assert.equal(pictureDigest(photo.picture.url, 2, 1), null);
  assert.equal(pictureDigest("data:image/jpeg;base64,AAAAAAAAAAAA", 1, 1), null);
  const legacy = { fly, id: "photo" };
  const imported = makeAlbumEntry(photo, legacy)!.document;
  assert.deepEqual(makeAlbumEntry(photo, legacy)!.document, imported);
  const scored = makeAlbumEntry({ ...photo, assessment }, legacy)!.document;
  assert.deepEqual(readAlbum(JSON.stringify(scored), scored.entry.id), scored);
  assert.equal(mergeAlbum(imported, scored), scored);
  assert.equal(mergeAlbum(scored, imported), scored);
  assert.notEqual(makeAlbumEntry({ ...photo, picture: { ...photo.picture, url: jpeg(40) } }, legacy)!.document.entry.id, imported.entry.id);
  assert.notEqual(makeAlbumEntry(photo)!.document.entry.id, makeAlbumEntry(photo)!.document.entry.id);
  assert.equal(mergeAlbum(imported, PHOTO_DELETED), PHOTO_DELETED);
  assert.equal(mergeAlbum(PHOTO_DELETED, imported), PHOTO_DELETED);
  const moment = { ...photo, kind: "flight", key: "flight" } as const;
  const witnessed = makeAlbumEntry(moment)!.document;
  const bare = makeAlbumEntry({ ...moment, picture: null })!.document;
  assert.equal(mergeAlbum(witnessed, bare), witnessed);
  assert.equal(mergeAlbum(bare, witnessed), witnessed);
  const earlier = makeAlbumEntry({ ...moment, at: 9, picture: null })!.document;
  assert.equal(earlier.entry.id, witnessed.entry.id);
  assert.equal(mergeAlbum(witnessed, earlier), earlier);
});

test("legacy import retries local failures, preserves original assets and never resurrects a photo tombstone", async () => {
  const key = journalKey(fly);
  const url = jpeg(20);
  const photo = { id: "p1", kind: "photo", key: "", label: "", place: "picnic", at: 40, w: 1, h: 1, size: url.length, assessment };
  const first = { ...photo, id: "f1", kind: "meal", key: "meal:sugar" };
  const shelf = memoryShelf(new Map([[key, JSON.stringify([photo, first])], [`${key}/p1`, url], [`${key}/f1`, url]]));
  const local = storage([
    ["flies.icloud", "1"],
    ["flies.settings", JSON.stringify({ pace: "lively", hints: false, visit: 1, pixels: "classic" })],
    ["flies.table", JSON.stringify({ key: "local-room-secret", table: "example" })],
    ["flies.builds", JSON.stringify({ picnic: [piece] })],
  ]);
  const { store, remote, pending, assets, documents, requests } = host(local);
  const legacyNotebook = new Notebook(local, fly);
  legacyNotebook.grant("groom", 10, fly, "picnic");
  legacyNotebook.photograph("groom", "p1", 3);
  const original = local.getItem(NOTEBOOK_KEY);
  assert.ok(original);
  documents["Pref:pace"] = pref("natural", 2);
  await store.open();
  const progress = new SaveProgress(store);
  remote.reject = true;
  assert.equal(await progress.importLegacy([shelf]), false);
  assert.equal(local.getItem("flies.icloud.progress-import"), null);
  remote.reject = false;
  assert.equal(await progress.importLegacy([shelf]), true);
  assert.equal(await shelf.get(`${key}/p1`), url);
  assert.equal(local.getItem(NOTEBOOK_KEY), original);
  assert.equal(progress.settings().pace, "natural");
  assert.equal(progress.settings().hints, false);
  assert.deepEqual(progress.builds(), { picnic: [piece] });
  const albumKeys = Object.keys(pending).filter((key) => key.startsWith("AlbumEntry:")) as DocumentKey[];
  assert.equal(albumKeys.length, 2);
  assert.equal(assets.size, 2);
  const notebook = readNotebook(JSON.parse(pending["Notebook:main"]!));
  assert.equal(notebook?.grants["meal:sugar"]?.[0], 40);
  assert.ok(!JSON.stringify(requests).includes("local-room-secret"));
  const where = await progress.journal(fly);
  assert.ok("album" in where);
  const journal = Journal.openAlbum(where.album, fly, where.keeping.budget);
  const savedPhoto = journal.entries.find((row) => row.kind === "photo")!;
  assert.deepEqual(savedPhoto.assessment, assessment);
  assert.deepEqual(notebook?.grants.groom[4], [savedPhoto.id, 3]);
  assert.equal(await journal.picture(savedPhoto), url);
  await journal.remove(savedPhoto);
  assert.equal(journal.entries.length, 1);
  local.removeItem("flies.icloud.progress-import");
  assert.equal(await progress.importLegacy([shelf]), true);
  const removedKey = `AlbumEntry:${fly}:${savedPhoto.id}` as const;
  assert.deepEqual(readAlbum(pending[removedKey], savedPhoto.id), PHOTO_DELETED);
});

test("attaching a synced photo waits for durable notebook storage", async () => {
  const { store, remote, documents, pending } = host();
  const original = new Notebook(null, fly);
  original.grant("meal:sugar", 1, fly, "picnic");
  documents["Notebook:main"] = JSON.stringify(original.state);
  await store.open();
  const progress = new SaveProgress(store);
  const notebook = progress.notebook(fly);
  const photos = new Photos(progress.journal(fly), fly, { notebook });
  await new Promise<void>((resolve) => setImmediate(resolve));
  const saved = await photos.journal?.add({
    kind: "photo", key: "", label: "", place: "picnic", at: 40, assessment,
    picture: { url: jpeg(20), w: 1, h: 1 },
  });
  assert.ok(saved);
  remote.reject = true;
  assert.equal(await photos.attach("meal:sugar", saved.id), false);
  assert.equal(notebook.state.grants["meal:sugar"][4], undefined);
  remote.reject = false;
  assert.equal(await photos.attach("meal:sugar", saved.id), true);
  assert.deepEqual(readNotebook(JSON.parse(pending["Notebook:main"]!))?.grants["meal:sugar"][4], [saved.id, 3]);
});

test("a durable album removal clears a leftover notebook link when the web game reopens", async () => {
  const { store, documents, pending } = host();
  const original = new Notebook(null, fly);
  original.grant("meal:sugar", 1, fly, "picnic");
  assert.ok(original.photograph("meal:sugar", "oldphoto", 3));
  documents["Notebook:main"] = JSON.stringify(original.state);
  pending[`AlbumEntry:${fly}:oldphoto`] = JSON.stringify(PHOTO_DELETED);
  await store.open();
  const progress = new SaveProgress(store);
  const notebook = progress.notebook(fly);
  assert.equal(notebook.hasPhoto("oldphoto"), false);
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.deepEqual(JSON.parse(pending["Notebook:main"]!).removedPhotos, ["oldphoto"]);
});

test("refreshes apply pending merge results at a frame boundary and keep original device progress private", async () => {
  const { store, documents, pending, conflicts, local, remote } = host();
  documents["Pref:hints"] = pref(false, 2);
  documents["Build:picnic"] = pref([], 4);
  pending["Build:picnic"] = pref([piece], 3);
  conflicts.add("Build:picnic");
  await store.open();
  const progress = new SaveProgress(store);
  assert.equal(progress.settings().hints, false);
  assert.deepEqual(progress.builds(), { picnic: [] });
  const updates: unknown[] = [];
  progress.onChanged((update) => updates.push(update));
  documents["Pref:hints"] = pref(true, 3);
  await store.refresh();
  assert.deepEqual(updates, []);
  store.flushEvents();
  assert.deepEqual(updates, [{ settings: { hints: true } }]);
  assert.equal(local.getItem("flies.settings"), null);
  assert.deepEqual(JSON.parse(local.getItem("flies.build.recovery.picnic")!).value, [piece]);
  remote.replica = "device2";
  await store.refresh();
  store.flushEvents();
  assert.equal(store.active, false);
  assert.equal(progress.synced, false);
  assert.equal(await progress.importLegacy([]), false);
});
