import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate as flush } from "node:timers/promises";
import type { BrainRequest, BrainResponse, BrainSenses, BrainState } from "@fly/brain";
import { MEMORY, REGION_RATE_NAMES, RESTING_SENSES, createBrain, loadConnectome } from "@fly/brain";
import { SUMMER } from "@fly/body";
import { COMMAND_ORDER, SENSE_ORDER, STATE_STATS } from "@fly/contracts";
import type { BrainStatus, NativeBrainBridge } from "@fly/contracts";
import { MAX_OWN } from "@fly/net";
import { createPicnic } from "@fly/world";
import { MushroomBody } from "../../../packages/brain/src/learning.ts";
import { syntheticConnectome } from "../../../packages/brain/src/test-helpers.ts";
import { InTurn, NATIVE_MOST, createBrains, workerEngine } from "../src/brain/create.ts";
import { createBrainHost } from "../src/brain/host.ts";
import { BrainMeter } from "../src/brain/meter.ts";
import { NativeBrainDriver } from "../src/brain/native-driver.ts";
import { ATTEMPTS, BrainDownload, BrainLoadError } from "../src/brain/download.ts";
import { LOAD_TIMEOUT_MS, MAX_TICK_MS, MAX_WAIT_STEP_MS, STALL_MS, WorkerBrainDriver } from "../src/brain/worker-driver.ts";
import { LEARNED_VERSION, Remembered, loadFly, saveFly, toBase64 } from "../src/fly-record.ts";
import { Life } from "../src/life.ts";

const ready = { type: "ready", neurons: 1, connections: 1, eyes: null, engine: "typescript" } as const;
const state = (walk = 0.5): BrainState => ({ command: { walk, turn: 0, back: 0, escape: 0, wings: 0, groom: 0, feed: 0, sing: 0, lean: 0 }, stats: { simMs: 10, wallMs: 1, spikes: 500, active: 100, rates: {} } });

function fakeWorker(afterMessages = (check: () => void) => check()) {
  const sent: { request: BrainRequest; transfer?: Transferable[] }[] = [];
  let onMessage: (response: BrainResponse) => void = () => {};
  let onError: (message: string) => void = () => {};
  let terminated = false;
  return {
    sent,
    get imports() {
      return sent.flatMap(({ request }) => request.type === "remember" ? [[...new Uint8Array(request.memory)]] : []);
    },
    get terminated() {
      return terminated;
    },
    reply: (response: BrainResponse) => onMessage(response),
    crash: (message: string) => onError(message),
    factory: (m: typeof onMessage, e: typeof onError) => {
      onMessage = m;
      onError = e;
      return { post: (request: BrainRequest, transfer?: Transferable[]) => sent.push({ request: request.type === "tick" ? structuredClone(request) : request, transfer }), terminate: () => void (terminated = true), afterMessages };
    },
  };
}

/** A source that hands over the connectome `load` gives (and `module`, the WebAssembly brain, if any), or fails as it says. */
function fakeSource(load: () => Promise<ArrayBuffer>, module: ArrayBuffer | null = null) {
  const source = {
    received: 0,
    total: 100,
    from: "network" as "cache" | "network" | null,
    storageFull: false,
    loads: 0,
    discarded: 0,
    load: async (onProgress: () => void) => {
      source.loads++;
      source.received = 50;
      onProgress();
      return { data: await load(), module };
    },
    discard: async () => void source.discarded++,
  };
  return source;
}

function preload(fetch: typeof globalThis.fetch, signal?: AbortSignal) {
  const file = { bytes: 1, parts: [{ url: "brain/part.bin", bytes: 1, sha256: "" }] };
  return new InTurn(new BrainDownload(file, "fly://bundle/", { fetch, signal, online: () => false, wait: async () => {} }), null);
}

test("the first driver takes the download already in flight and a second waits for its turn", async () => {
  let release!: (response: Response) => void;
  const held = new Promise<Response>((resolve) => { release = resolve; });
  let requests = 0;
  const source = preload(async () => ++requests === 1 ? held : new Response(Uint8Array.of(2)));
  assert.equal(requests, 1, "started before there was a driver");
  const first = fakeWorker(), second = fakeWorker();
  const a = new WorkerBrainDriver({ source, createWorker: first.factory });
  const b = new WorkerBrainDriver({ source, createWorker: second.factory });
  await flush();
  assert.equal(requests, 1, "no duplicate request while the first is in flight");
  release(new Response(Uint8Array.of(1)));
  await flush();
  assert.equal(requests, 2, "each worker needs its own transferable buffer without a cache");
  assert.deepEqual(first.sent[0].request, { type: "init", data: Uint8Array.of(1).buffer });
  assert.deepEqual(second.sent[0].request, { type: "init", data: Uint8Array.of(2).buffer });
  a.dispose();
  b.dispose();
});

test("an early offline failure reaches the first driver once and preserves saved learning across retry", async () => {
  let requests = 0;
  const source = preload(async () => {
    if (++requests <= ATTEMPTS) throw new TypeError("offline");
    return new Response(Uint8Array.of(1));
  });
  await flush();
  assert.equal(requests, ATTEMPTS);
  const worker = fakeWorker();
  const driver = new WorkerBrainDriver({ source, createWorker: worker.factory });
  const imported = driver.importMemory(Uint8Array.of(7));
  await flush();
  assert.equal(driver.failure, "offline");
  assert.equal(await imported, false);
  assert.equal(requests, ATTEMPTS, "attaching the driver didn't repeat the failed load");
  driver.retry();
  await flush();
  assert.equal(requests, ATTEMPTS + 1);
  worker.reply(ready);
  assert.deepEqual(worker.imports, [[7]]);
  worker.reply({ type: "remembered", refused: null });
  assert.equal(driver.status, "running");
  driver.dispose();
});

test("failed graphics cancel an active request and prevent a finished preload from starting a worker", async () => {
  for (const finished of [false, true]) {
    const boot = new AbortController();
    let requests = 0, workers = 0, cancelled = false;
    const source = preload(async (_url, init) => {
      requests++;
      if (finished) return new Response(Uint8Array.of(1));
      return new Promise<Response>((_resolve, reject) => init!.signal!.addEventListener("abort", () => {
        cancelled = true;
        reject(new Error("cancelled"));
      }));
    }, boot.signal);
    await flush();
    const worker = fakeWorker();
    const driver = new WorkerBrainDriver({ source, createWorker: (...args) => { workers++; return worker.factory(...args); } });
    boot.abort();
    driver.dispose();
    await flush();
    assert.equal(cancelled, !finished);
    assert.equal(requests, 1);
    assert.equal(workers, 0);
  }
});

test("the worker driver loads the connectome, transfers it and runs once the worker is ready", async () => {
  const worker = fakeWorker();
  let now = 0;
  const data = new ArrayBuffer(16);
  const source = fakeSource(async () => data);
  const driver = new WorkerBrainDriver({ createWorker: worker.factory, source, now: () => now });
  assert.equal(driver.status, "loading");
  assert.equal(driver.progress, 0.5, "half the bytes are in");
  await flush();
  assert.equal(driver.phase, "build");
  assert.equal(driver.progress, 1);
  assert.equal(worker.sent[0].request.type, "init");
  assert.deepEqual(worker.sent[0].transfer, [data]);
  worker.reply({ type: "ready", neurons: 166700, connections: 6, eyes: null, engine: "typescript" });
  assert.equal(driver.status, "running");
  assert.equal(driver.neurons, 166700);
  assert.equal(driver.engine, "typescript");
  driver.tick(16, RESTING_SENSES);
  assert.equal(worker.sent.length, 2);
  now = 5;
  const regions = driver.regionRates;
  assert.equal(regions.length, REGION_RATE_NAMES.length);
  const answer = state();
  answer.stats.rates["region.mouthparts"] = 12.5;
  worker.reply({ type: "state", state: answer });
  assert.equal(driver.state?.command.walk, 0.5);
  assert.equal(driver.stateAt, 5);
  assert.equal(driver.regionRates, regions, "filled in place");
  assert.equal(regions[REGION_RATE_NAMES.indexOf("region.mouthparts")], 12.5);
  assert.equal(regions.reduce((sum, x) => sum + x, 0), 12.5, "a region the brain doesn't report reads 0");
});

const running = async (now: () => number = () => 0, worker = fakeWorker()) => {
  const driver = new WorkerBrainDriver({ createWorker: worker.factory, source: fakeSource(async () => new ArrayBuffer(8)), now });
  await flush();
  worker.reply(ready);
  return { worker, driver };
};

test("given the WebAssembly brain, the worker driver transfers it with the connectome", async () => {
  const worker = fakeWorker();
  const data = new ArrayBuffer(16);
  const module = new ArrayBuffer(8);
  const driver = new WorkerBrainDriver({ createWorker: worker.factory, source: fakeSource(async () => data, module) });
  await flush();
  assert.deepEqual(worker.sent[0].request, { type: "init", data, module });
  assert.deepEqual(worker.sent[0].transfer, [data, module]);
  worker.reply({ type: "ready", neurons: 1, connections: 1, eyes: null, engine: "wasm" });
  assert.equal(driver.engine, "wasm");
});

test("one tick at a time: time spent waiting goes out with the next, up to a cap", async () => {
  const { worker, driver } = await running();
  driver.tick(16, RESTING_SENSES);
  for (let i = 0; i < 20; i++) driver.tick(16, RESTING_SENSES);
  assert.equal(worker.sent.length, 2, "busy: nothing more sent");
  worker.reply({ type: "state", state: state() });
  driver.tick(16, RESTING_SENSES);
  const last = worker.sent.at(-1)!.request as { type: "tick"; dtMs: number };
  assert.equal(last.dtMs, MAX_TICK_MS);
});

test("the senses are copied, light arrays included, so the caller can reuse them", async () => {
  const { worker, driver } = await running();
  const left = new Float32Array([0.1, 0.2]);
  const senses: BrainSenses = { ...RESTING_SENSES, sweet: 1, light: { left, right: new Float32Array([0.3]) } };
  driver.tick(16, senses);
  left[0] = 9;
  senses.sweet = 0;
  const sent = (worker.sent.at(-1)!.request as { senses: BrainSenses }).senses;
  assert.equal(sent.sweet, 1);
  assert.ok(Math.abs(sent.light!.left[0] - 0.1) < 1e-6);
});

test("successive ticks keep independent snapshots of a caller's reused senses", async () => {
  const { worker, driver } = await running();
  const left = new Float32Array([0.25]);
  const right = new Float32Array([0.5]);
  const senses: BrainSenses = { ...RESTING_SENSES, sweet: 1, light: { left, right } };
  driver.tick(16, senses);
  worker.reply({ type: "state", state: state() });
  left[0] = 0.75;
  right[0] = 1;
  senses.sweet = 0;
  driver.tick(32, senses);
  const ticks = worker.sent.map(s => s.request).filter(r => r.type === "tick");
  assert.equal(ticks[0].dtMs, 16);
  assert.equal(ticks[1].dtMs, 32);
  assert.equal(ticks[0].senses.light!.left[0], 0.25);
  assert.equal(ticks[0].senses.light!.right[0], 0.5);
  assert.equal(ticks[0].senses.sweet, 1);
  assert.equal(ticks[1].senses.light!.left[0], 0.75);
  assert.equal(ticks[1].senses.sweet, 0);
});

test("eye inputs retain Float32 rounding and compact, unshared snapshots", async () => {
  for (const left of [[1 / 3], new Float64Array([1 / 3]), new Float32Array(new ArrayBuffer(64), 8, 1), new Float32Array(new SharedArrayBuffer(4))]) {
    left[0] = 1 / 3;
    const { worker, driver } = await running();
    driver.tick(16, { ...RESTING_SENSES, light: { left, right: new Float32Array([0.5]) } });
    const request = worker.sent.at(-1)!.request;
    assert.equal(request.type, "tick");
    if (request.type !== "tick") throw Error("not a tick");
    const sent = request.senses.light!.left as Float32Array;
    left[0] = 9;
    assert.equal(sent[0], Math.fround(1 / 3));
    assert.ok(sent instanceof Float32Array);
    assert.ok(sent.buffer instanceof ArrayBuffer);
    assert.equal(sent.buffer.byteLength, Float32Array.BYTES_PER_ELEMENT);
    driver.dispose();
  }
});

test("a brain that stops answering while the game runs fails; a page asleep for an hour doesn't count", async () => {
  let now = 0;
  const { worker, driver } = await running(() => now);
  driver.tick(16, RESTING_SENSES);
  now += 3_600_000;
  driver.tick(16, RESTING_SENSES);
  assert.equal(driver.status, "running", "the gap was the page asleep, not the brain");
  for (let t = 0; t <= STALL_MS + MAX_WAIT_STEP_MS; t += 16) {
    now += 16;
    driver.tick(16, RESTING_SENSES);
  }
  assert.equal(driver.status, "failed");
  assert.equal(driver.failure, "brain");
  assert.equal(worker.terminated, true);
});

test("a frame-driven timeout gives a queued worker reply a turn before declaring a stall", async () => {
  let now = 0;
  const checks: (() => void)[] = [];
  const { worker, driver } = await running(() => now, fakeWorker((check) => { checks.push(check); }));
  driver.tick(16, RESTING_SENSES);
  for (let t = 0; t <= STALL_MS + MAX_WAIT_STEP_MS; t += 16) {
    now += 16;
    driver.tick(16, RESTING_SENSES);
  }
  assert.equal(checks.length, 1, "only one check queues even while frames continue");
  worker.reply({ type: "state", state: state() });
  driver.tick(16, RESTING_SENSES);
  checks[0]();
  assert.equal(driver.status, "running", "the old watchdog does not stop the new tick");
});

test("a crash, a missing or damaged connectome and a slow build each fail as what they are", async () => {
  const crash = fakeWorker();
  const crashing = new WorkerBrainDriver({ createWorker: crash.factory, source: fakeSource(async () => new ArrayBuffer(8)) });
  await flush();
  crash.crash("boom");
  assert.equal(crashing.status, "failed");
  assert.equal(crashing.error, "boom");
  assert.equal(crashing.failure, "brain");

  const missing = new WorkerBrainDriver({ createWorker: fakeWorker().factory, source: fakeSource(() => Promise.reject(new BrainLoadError("missing", "not here"))) });
  await flush();
  assert.equal(missing.status, "failed");
  assert.equal(missing.error, "not here");
  assert.equal(missing.failure, "missing");

  const damaged = fakeWorker();
  const unpacking = new WorkerBrainDriver({ createWorker: damaged.factory, source: fakeSource(async () => new ArrayBuffer(8)) });
  await flush();
  damaged.reply({ type: "error", message: "The fly's brain arrived damaged (it doesn't unzip)." });
  assert.equal(unpacking.failure, "damaged");

  const noWorkers = new WorkerBrainDriver({
    createWorker: () => {
      throw new Error("Worker is not defined");
    },
    source: fakeSource(async () => new ArrayBuffer(8)),
  });
  await flush();
  assert.equal(noWorkers.failure, "unsupported");

  const noModule = fakeWorker();
  const compiling = new WorkerBrainDriver({ createWorker: noModule.factory, source: fakeSource(async () => new ArrayBuffer(8), new ArrayBuffer(8)) });
  await flush();
  noModule.reply({ type: "error", message: "WebAssembly.compile(): invalid opcode 0x1f" });
  assert.equal(compiling.failure, "unsupported", "a browser that can't compile the WebAssembly brain");

  const slow = fakeWorker();
  let t = 0;
  const slowDriver = new WorkerBrainDriver({ createWorker: slow.factory, source: fakeSource(async () => new ArrayBuffer(8)), now: () => t });
  await flush();
  for (let ms = 0; ms <= LOAD_TIMEOUT_MS + MAX_WAIT_STEP_MS; ms += 100) {
    t += 100;
    slowDriver.tick(16, RESTING_SENSES);
  }
  assert.equal(slowDriver.status, "failed");
});

test("trying again loads again, and a kept copy the brain couldn't be built from is forgotten first", async () => {
  let fail = true;
  const source = fakeSource(() => (fail ? Promise.reject(new BrainLoadError("offline", "You're offline.")) : Promise.resolve(new ArrayBuffer(8))));
  const worker = fakeWorker();
  const driver = new WorkerBrainDriver({ createWorker: worker.factory, source });
  await flush();
  assert.equal(driver.failure, "offline");
  fail = false;
  driver.retry();
  assert.equal(driver.status, "loading");
  await flush();
  assert.equal(source.loads, 2);
  worker.reply({ type: "error", message: "Corrupt connectome: ptr does not span the connections" });
  assert.equal(driver.failure, "damaged");
  source.from = "cache";
  driver.retry();
  await flush();
  await flush();
  assert.equal(source.discarded, 1);
  assert.equal(source.loads, 3);
  worker.reply(ready);
  assert.equal(driver.status, "running");
});

test("the worker host builds the brain once and answers every tick", async () => {
  const posted: BrainResponse[] = [];
  const brain = { neurons: 3, connections: 2, eyes: null, tick: () => state(0.25), memory: () => new Uint8Array([1, 2]), remember: () => {} };
  const host = createBrainHost(async () => ({ brain, engine: "wasm" }), (r) => posted.push(r));
  host({ type: "tick", dtMs: 10, senses: RESTING_SENSES });
  assert.equal(posted[0].type, "error");
  host({ type: "init", data: new ArrayBuffer(1) });
  host({ type: "init", data: new ArrayBuffer(1) });
  assert.equal(posted[1].type, "error", "already being built");
  await flush();
  assert.deepEqual(posted[2], { type: "ready", neurons: 3, connections: 2, eyes: null, engine: "wasm" });
  host({ type: "tick", dtMs: 10, senses: RESTING_SENSES });
  assert.equal(posted[3].type, "state");
  host({ type: "init", data: new ArrayBuffer(1) });
  assert.equal(posted[4].type, "error");

  const failing: BrainResponse[] = [];
  createBrainHost(() => Promise.reject(new Error("Corrupt connectome: x")), (r) => failing.push(r))({ type: "init", data: new ArrayBuffer(1) });
  await flush();
  assert.deepEqual(failing, [{ type: "error", message: "Corrupt connectome: x" }]);
});

test("the worker host hands over the brain's memory, and a memory it refuses is a refusal, not a failure", async () => {
  const posted: BrainResponse[] = [];
  let kept = new Uint8Array([7, 7]);
  const brain = {
    neurons: 3,
    connections: 2,
    eyes: null,
    tick: () => state(),
    memory: () => kept,
    remember: (memory: Uint8Array) => {
      if (memory[0] !== 7) throw new Error("This memory is another brain's");
      kept = memory.slice();
    },
  };
  const host = createBrainHost(async () => ({ brain, engine: "typescript" }), (r) => posted.push(r));
  host({ type: "memory" });
  assert.equal(posted[0].type, "error", "not loaded yet");
  host({ type: "init", data: new ArrayBuffer(1) });
  await flush();
  host({ type: "remember", memory: new Uint8Array([7, 1, 2]).buffer });
  host({ type: "remember", memory: new Uint8Array([9]).buffer });
  host({ type: "memory" });
  assert.deepEqual(posted.slice(2, 4), [{ type: "remembered", refused: null }, { type: "remembered", refused: "This memory is another brain's" }]);
  const answer = posted[4] as Extract<BrainResponse, { type: "memory" }>;
  assert.deepEqual([...new Uint8Array(answer.memory)], [7, 1, 2]);
});

test("the worker driver answers memory requests in turn and settles unanswered calls when it fails", async () => {
  const worker = fakeWorker();
  const driver = new WorkerBrainDriver({ createWorker: worker.factory, source: fakeSource(async () => new ArrayBuffer(8)) });
  assert.equal(await driver.exportMemory(), null, "nothing to ask while loading");
  const early = driver.importMemory(new Uint8Array([1, 2, 3]));
  await flush();
  worker.reply(ready);
  const remember = worker.sent.find((each) => each.request.type === "remember")!;
  assert.deepEqual([...new Uint8Array((remember.request as Extract<BrainRequest, { type: "remember" }>).memory)], [1, 2, 3]);
  assert.equal(remember.transfer?.length, 1, "a copy, transferred");
  worker.reply({ type: "remembered", refused: null });
  assert.equal(await early, true);
  const refused = driver.importMemory(new Uint8Array([4]));
  worker.reply({ type: "remembered", refused: "This memory is damaged: its length is wrong" });
  assert.equal(await refused, false);
  assert.equal(driver.status, "running", "a refusal isn't a failure");
  const first = driver.exportMemory();
  const second = driver.exportMemory();
  worker.reply({ type: "memory", memory: new Uint8Array([5]).buffer });
  worker.reply({ type: "memory", memory: new Uint8Array([6]).buffer });
  assert.deepEqual([...(await first)!], [5]);
  assert.deepEqual([...(await second)!], [6]);
  const lost = driver.exportMemory();
  const unanswered = driver.importMemory(new Uint8Array([8]));
  worker.crash("gone");
  assert.equal(await lost, null);
  assert.equal(await unanswered, false);
  assert.equal(await driver.importMemory(new Uint8Array([8])), false, "nothing taken while failed");
});

test("a short meal saves what the worker learns after the first bite even if pagehide gets no answer", async () => {
  const brain = createBrain(syntheticConnectome().bytes.slice().buffer, { seed: 1 });
  let now = 0, exports = 0, leaving = false;
  const driver = new WorkerBrainDriver({
    source: fakeSource(async () => new ArrayBuffer(0)), now: () => now,
    createWorker(onMessage) {
      const host = createBrainHost(async () => ({ brain, engine: "typescript" }), (reply) => {
        if (reply.type === "memory") {
          exports++;
          if (leaving) return;
        }
        queueMicrotask(() => onMessage(reply));
      });
      return { post: host, terminate() {}, afterMessages: queueMicrotask };
    },
  });
  const saved = new Map<string, string>();
  const store = { getItem: (key: string) => saved.get(key) ?? null, setItem: (key: string, value: string) => saved.set(key, value) };
  const make = () => "00000001";
  const life = new Life(createPicnic(), driver), remembered = new Remembered(make, store);
  remembered.arrive(0, life, now, SUMMER, "picnic", true);
  await flush();
  const step = async () => {
    now += 100;
    life.step(0.1, now);
    remembered.saveMeal(life, "picnic", now);
    await flush();
  };
  const { x, y, z } = life.body.position;
  life.pantry.drop("honey", x, z, y);
  await step();
  assert.equal(exports, 0, "taste alone isn't a bite");
  await step();
  assert.ok(life.sweetBite);
  assert.equal(exports, 1);
  assert.equal(brain.memory().length, MEMORY.header, "the first export was still naive");

  // In the synthetic connectome a left loom activates the Kenyon cells.
  driver.tick(100, { ...RESTING_SENSES, loomLeft: 1 });
  await flush();
  for (let i = 0; i < 3; i++) await step();
  life.pantry.reset([]);
  for (let i = 0; i < 40; i++) await step();
  const learned = brain.memory();
  assert.ok(learned.length > MEMORY.header);
  assert.equal(exports, 2, "one follow-up after the meal, then no polling");
  assert.equal(loadFly(0, now, make, store).learned?.data, toBase64(learned));

  leaving = true;
  const last = remembered.save(0, life, "picnic", now);
  driver.dispose();
  await last;
  const back = loadFly(0, now, make, store);
  assert.ok(back.body!.fullness > 0);
  assert.deepEqual(back.mealSmells, remembered.get(0)?.mealSmells);
  assert.equal(back.learned?.data, toBase64(learned));
});

test("saving after repeated download failures keeps the fly's learned synapse", async () => {
  const { bytes } = syntheticConnectome();
  const before = new MushroomBody(loadConnectome(bytes.slice().buffer));
  assert.equal(before.memory().length, MEMORY.header);
  before.factors[0] = 0.25;
  const learned = before.memory();
  assert.equal(learned.length, MEMORY.header + MEMORY.entry);

  const saved = new Map<string, string>();
  const store = { getItem: (key: string) => saved.get(key) ?? null, setItem: (key: string, value: string) => saved.set(key, value) };
  const make = () => "00000001";
  const fly = loadFly(0, 0, make, store);
  fly.learned = { v: LEARNED_VERSION, data: toBase64(learned) };
  saveFly(0, fly, store);

  let offline = true;
  const source = fakeSource(async () => {
    if (offline) throw new BrainLoadError("offline", "You're offline.");
    return bytes.slice().buffer;
  });
  const driver = new WorkerBrainDriver({
    source,
    createWorker(onMessage) {
      const host = createBrainHost(async ({ data }) => ({ brain: createBrain(data), engine: "typescript" }), onMessage);
      return { post: (request, transfer) => host(structuredClone(request, { transfer })), terminate() {}, afterMessages: queueMicrotask };
    },
  });
  const life = new Life(createPicnic(), driver);
  const remembered = new Remembered(make, store);
  remembered.arrive(0, life, 0, SUMMER, "picnic", true);
  await flush();
  assert.equal(driver.failure, "offline");
  driver.retry();
  await flush();
  assert.equal(driver.failure, "offline");
  await remembered.save(0, life, "picnic", 1);
  offline = false;
  driver.retry();
  await flush();
  assert.equal(driver.status, "running");
  await remembered.save(0, life, "picnic", 2);
  assert.deepEqual(loadFly(0, 2, make, store).learned, fly.learned);
  assert.deepEqual(await driver.exportMemory(), learned);
  driver.dispose();
});

test("a replacement worker waits for its own memory acknowledgement before the first tick or save", async () => {
  const first = fakeWorker(), next = fakeWorker();
  const workers = [first, next];
  const driver = new WorkerBrainDriver({ createWorker: (...args) => workers.shift()!.factory(...args), source: fakeSource(async () => new ArrayBuffer(8)) });
  const bytes = Uint8Array.of(1, 2);
  const pending = driver.importMemory(bytes);
  bytes.fill(0);
  await flush();
  first.reply(ready);
  assert.deepEqual(first.imports, [[1, 2]]);
  first.crash("gone before acknowledging the memory");
  assert.equal(await pending, false);
  driver.retry();
  await flush();
  next.reply(ready);
  first.reply({ type: "remembered", refused: null });
  assert.equal(driver.status, "loading");
  driver.tick(16, RESTING_SENSES);
  assert.equal(await driver.exportMemory(), null);
  assert.deepEqual(next.sent.map(({ request }) => request.type), ["init", "remember"]);
  assert.deepEqual(next.imports, [[1, 2]]);
  next.reply({ type: "remembered", refused: null });
  assert.equal(driver.status, "running");
  driver.tick(16, RESTING_SENSES);
  assert.equal(next.sent.at(-1)?.request.type, "tick");
  driver.dispose();
});

test("a retry restores the latest confirmed snapshot before trying any unanswered imports", async () => {
  const { driver, worker } = await running();
  const initial = driver.importMemory(Uint8Array.of(1));
  worker.reply({ type: "remembered", refused: null });
  assert.equal(await initial, true);
  const newer = driver.exportMemory();
  worker.reply({ type: "memory", memory: Uint8Array.of(2).buffer });
  (await newer)!.fill(0);
  const pending = driver.importMemory(Uint8Array.of(3));
  worker.crash("gone");
  assert.equal(await pending, false);

  worker.sent.length = 0;
  driver.retry();
  const refused = driver.importMemory(Uint8Array.of(4));
  await flush();
  worker.reply(ready);
  worker.reply({ type: "remembered", refused: null });
  worker.reply({ type: "remembered", refused: null });
  worker.reply({ type: "remembered", refused: "This memory is damaged" });
  assert.equal(await refused, false);
  assert.equal(driver.status, "running");
  assert.deepEqual(worker.imports, [[2], [3], [4]]);

  worker.crash("gone again");
  worker.sent.length = 0;
  driver.retry();
  await flush();
  worker.reply(ready);
  assert.deepEqual(worker.imports, [[3]], "a refusal kept the last accepted memory");
  worker.reply({ type: "remembered", refused: null });
  assert.equal(driver.status, "running", "only the last accepted memory needed restoring");
  driver.dispose();
});

test("disposal during a damaged download's retry stops restoration and the next load", async () => {
  const worker = fakeWorker();
  const source = fakeSource(async () => new ArrayBuffer(8));
  const driver = new WorkerBrainDriver({ createWorker: worker.factory, source });
  const pending = driver.importMemory(Uint8Array.of(1));
  await flush();
  worker.reply({ type: "error", message: "Corrupt connectome" });
  assert.equal(await pending, false);
  driver.retry();
  worker.reply(ready);
  const replacement = driver.importMemory(Uint8Array.of(2));
  driver.dispose();
  assert.equal(await replacement, false);
  await flush();
  assert.equal(source.loads, 1);
  assert.deepEqual(worker.imports, []);
  assert.equal(await driver.exportMemory(), null);
});

function fakeBridge() {
  let status: BrainStatus = "loading";
  let count = 0;
  const submitted: { dt: number; scalars: number[]; left: Float32Array | null }[] = [];
  // Two regions, not in the catalog's order: the driver finds them by name.
  const rates = ["DNg100", "MN9", "region.mouthparts", "region.retina-left"];
  const values = new Float32Array(COMMAND_ORDER.length + STATE_STATS.length + rates.length);
  let memoryRequests = 0;
  let memoryAnswered = 0;
  const remembering: number[] = [];
  const remembered: string[] = [];
  const bridge: NativeBrainBridge = {
    start: () => {},
    status: () => status,
    error: () => (status === "failed" ? "native trouble" : ""),
    neurons: () => 166700,
    connections: () => 6242118,
    eyeDirections: (side) => (side === 0 ? new Float32Array([1, 0, 0, 0, 1, 0]) : new Float32Array([-1, 0, 0])),
    eyeAcceptance: () => 0.05,
    rateNames: () => rates,
    submit: (dt, scalars, left) => void submitted.push({ dt, scalars: [...scalars], left: left ? Float32Array.from(left) : null }),
    read: (out) => {
      out.set(values);
      return count;
    },
    // The brain thread answers what it is asked when the test says so.
    requestMemory: () => ++memoryRequests,
    memory: (request) => (request <= memoryAnswered ? Uint8Array.of(request) : null),
    remember: (memory) => {
      remembering.push(memory[0]);
      return remembering.length;
    },
    remembered: (request) => (request <= remembered.length ? remembered[request - 1] : null),
  };
  return {
    bridge,
    submitted,
    remembering,
    answerMemory: () => void (memoryAnswered = memoryRequests),
    answerRemember: (refusal: string) => void remembered.push(refusal),
    setStatus: (s: BrainStatus) => void (status = s),
    produce: (walk: number) => {
      values[0] = walk;
      values[COMMAND_ORDER.length + 2] = 1234;
      values[COMMAND_ORDER.length + STATE_STATS.length] = 33;
      values[COMMAND_ORDER.length + STATE_STATS.length + 2] = walk * 10;
      values[COMMAND_ORDER.length + STATE_STATS.length + 3] = 7;
      count++;
    },
  };
}

test("the native driver waits for the host, then packs senses in order and decodes states in place", () => {
  const fake = fakeBridge();
  let now = 100;
  const driver = new NativeBrainDriver(fake.bridge, { now: () => now });
  driver.tick(16, RESTING_SENSES);
  assert.equal(driver.status, "loading");
  assert.equal(fake.submitted.length, 0);
  fake.setStatus("running");
  const senses: BrainSenses = { ...RESTING_SENSES, sweet: 0.75, bumpLeft: 0.5, grounded: false, temperatureLeft: 31 };
  driver.tick(16, senses);
  assert.equal(driver.status, "running");
  assert.equal(driver.neurons, 166700);
  assert.equal(driver.eyes?.left.directions.length, 6);
  const sent = fake.submitted[0];
  assert.equal(sent.scalars[SENSE_ORDER.indexOf("sweet")], 0.75);
  assert.equal(sent.scalars[SENSE_ORDER.indexOf("bumpLeft")], 0.5);
  assert.equal(sent.scalars[SENSE_ORDER.indexOf("grounded")], 0);
  assert.equal(sent.scalars[SENSE_ORDER.indexOf("temperatureLeft")], 31);
  assert.ok(Number.isNaN(sent.scalars[SENSE_ORDER.indexOf("temperatureRight")]), "a temperature left out is none felt");
  const latest = (): BrainState | null => driver.state;
  assert.equal(latest(), null, "no state yet");
  fake.produce(0.6);
  now = 120;
  driver.tick(16, senses);
  const first = latest();
  assert.ok(first);
  assert.ok(Math.abs(first.command.walk - 0.6) < 1e-6);
  assert.equal(first.stats.spikes, 1234);
  assert.equal(first.stats.rates.DNg100, 33);
  assert.equal(driver.stateAt, 120);
  const regions = driver.regionRates;
  const mouthparts = REGION_RATE_NAMES.indexOf("region.mouthparts");
  assert.ok(Math.abs(regions[mouthparts] - 6) < 1e-5);
  assert.equal(regions[REGION_RATE_NAMES.indexOf("region.retina-left")], 7);
  assert.ok(Math.abs(regions.reduce((sum, x) => sum + x, 0) - 13) < 1e-5, "a region the brain doesn't report reads 0");
  now = 140;
  driver.tick(16, senses);
  assert.equal(driver.stateAt, 120, "the same state isn't new");
  fake.produce(0.2);
  driver.tick(16, senses);
  assert.equal(latest(), first, "decoded into the same object");
  assert.ok(Math.abs(first.command.walk - 0.2) < 1e-6);
  assert.equal(driver.regionRates, regions, "and the regions into the same array");
  assert.ok(Math.abs(regions[mouthparts] - 2) < 1e-5);
});

test("the native driver passes the eyes' light through its own arrays, and reports a failing host", () => {
  const fake = fakeBridge();
  fake.setStatus("running");
  const driver = new NativeBrainDriver(fake.bridge);
  driver.tick(16, { ...RESTING_SENSES, light: { left: [0.5, 0.25], right: [1] } });
  assert.deepEqual([...fake.submitted.at(-1)!.left!], [0.5, 0.25]);
  fake.setStatus("failed");
  driver.tick(16, RESTING_SENSES);
  assert.equal(driver.status, "failed");
  assert.equal(driver.error, "native trouble");
});

test("the native driver appends odor strengths and clears absent odor", () => {
  const fake = fakeBridge();
  fake.setStatus("running");
  const driver = new NativeBrainDriver(fake.bridge);
  driver.tick(16, { ...RESTING_SENSES, odor: { left: [0.3, Number.NaN, -1, 2], right: [0, 1] } });
  assert.deepEqual(fake.submitted.at(-1)!.scalars.slice(SENSE_ORDER.length), [Math.fround(0.3), Number.NaN, -1, 2, 0, 0, 1, 0, 0, 0]);
  driver.tick(16, RESTING_SENSES);
  assert.deepEqual(fake.submitted.at(-1)!.scalars.slice(SENSE_ORDER.length), Array(10).fill(0));
});

test("the meter measures spikes per second of fly time", () => {
  const meter = new BrainMeter();
  const driver = { status: "running", state: state(), stateAt: 0 } as unknown as WorkerBrainDriver;
  for (let t = 0; t <= 1100; t += 10) {
    (driver as { stateAt: number }).stateAt = t;
    meter.update(driver, t);
  }
  // 500 spikes per 10 ms of fly time.
  assert.ok(Math.abs(meter.spikesPerSecond - 50_000) < 1);
  assert.ok(meter.speed > 0.9 && meter.speed < 1.1);
});

test("the meter excludes a voluntary slowdown from picture quality until a full normal window", () => {
  const meter = new BrainMeter();
  const driver = { status: "running", state: state(), stateAt: 0 } as WorkerBrainDriver;
  for (let t = 0; t <= 2_000; t += 10) {
    driver.stateAt = t;
    meter.update(driver, t, t <= 500);
    if (t < 2_000) assert.equal(meter.qualitySpeed, -1);
  }
  assert.equal(meter.qualitySpeed, 1);
  meter.update(driver, 2_010, true);
  assert.equal(meter.qualitySpeed, -1, "pause is immediate, even with no new brain reply");
});

test("the worker runs the WebAssembly brain where the browser can, and ?brain= picks one", () => {
  assert.equal(workerEngine("", true), "wasm");
  assert.equal(workerEngine("", false), "typescript");
  assert.equal(workerEngine("?brain=typescript", true), "typescript");
  assert.equal(workerEngine("?x=1&brain=wasm", false), "wasm", "forced, even where it will fail: for tests");
  assert.equal(workerEngine("?brain=fast", true), "wasm");
});

test("an Apple TV lives at most NATIVE_MOST flies, and one where its host can't spawn another brain", () => {
  const started: number[] = [];
  const bridge = (spawn: boolean): NativeBrainBridge => ({
    start: (seed: number) => void started.push(seed),
    ...(spawn ? { spawn: () => bridge(false) } : {}),
  }) as unknown as NativeBrainBridge;
  const host = globalThis as { __native?: { brain?: NativeBrainBridge } };
  try {
    host.__native = { brain: bridge(true) };
    const brains = createBrains();
    assert.equal(brains.most, NATIVE_MOST);
    assert.ok(NATIVE_MOST > 1 && NATIVE_MOST < MAX_OWN, "fewer than a table lets a device bring, as measured on the TV");
    assert.ok(brains.another);
    host.__native = { brain: bridge(false) };
    const one = createBrains();
    assert.equal(one.another, null);
    assert.equal(one.most, 1);
  } finally {
    delete host.__native;
  }
});

test("the native driver hands memories to the brain thread, even while it loads, and settles each as the thread answers", async () => {
  const fake = fakeBridge();
  const driver = new NativeBrainDriver(fake.bridge);
  const early = driver.importMemory(Uint8Array.of(3));
  assert.deepEqual(fake.remembering, [3], "handed over at once, for the thread to take as it starts");
  assert.equal(await driver.exportMemory(), null, "nothing to ask while loading");
  fake.setStatus("running");
  driver.tick(16, RESTING_SENSES);
  const memory = driver.exportMemory();
  let settled = false;
  void early.then(() => (settled = true));
  await flush();
  assert.equal(settled, false, "not until the thread has answered");
  fake.answerRemember("");
  fake.answerMemory();
  driver.tick(16, RESTING_SENSES);
  assert.equal(await early, true);
  assert.deepEqual([...(await memory)!], [1]);
  const refused = driver.importMemory(Uint8Array.of(4));
  fake.answerRemember("This memory is another brain's");
  driver.tick(16, RESTING_SENSES);
  assert.equal(await refused, false);
  assert.equal(driver.status, "running");
  const lost = driver.exportMemory();
  fake.setStatus("failed");
  driver.tick(16, RESTING_SENSES);
  assert.equal(await lost, null);
  const bare = new NativeBrainDriver({ ...fakeBridge().bridge, requestMemory: undefined, memory: undefined, remember: undefined, remembered: undefined });
  assert.equal(await bare.importMemory(Uint8Array.of(1)), false, "a host from before the brain learned");
});
