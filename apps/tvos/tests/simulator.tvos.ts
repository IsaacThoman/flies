// Checks the Apple TV app in a tvOS simulator with its test scene (tests/scene.ts), the
// stand-in brain and the stand-in weather service: builds it (unless --no-build), boots a fresh
// simulator, launches the app with scripted remote input (the launch config's "drive"), and
// checks what the scene saw, its socket against an echo server run here and its keyboard
// answered by the launch config. Then the real game, with the soak's controls checked against
// fresh frames (tests/instrument.ts). Screenshots and the log stay outside the repository.
//
// The simulator draws OpenGL ES in software. Only a detached device run can qualify for C1.
//
// With --weatherkit it builds the real weather service instead (TVOS_WEATHERKIT=1), grants the
// app location and sets the simulator's, and checks the service locates, asks WeatherKit, and
// either answers or says plainly why not: unsigned, as simulator builds are, it can't have the
// entitlement, so "unauthorised" is the expected answer until a signed build has the capability.
//
//   node apps/tvos/tests/simulator.tvos.ts [--no-build] [--runtime tvOS-27-0] [--weatherkit]
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, openSync, readSync, closeSync, writeSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { WebSocketServer } from 'ws';
import type { OutsideConditions, WeatherAttribution } from '@fly/contracts';
import { BUNDLE_ID, appPath } from '../../../scripts/tvos.ts';
import { instrumentDrive } from '../../../scripts/tvosSoak.ts';
import { checkSimulatorInstrument, showsBrain, STATS_SECONDS } from '../../../scripts/tvosMeasurements.ts';
import type { Sample, SimulatorFrame } from '../../../scripts/tvosMeasurements.ts';

const root = path.join(import.meta.dirname, '../../..');
const args = process.argv.slice(2);
const runtime = args.includes('--runtime') ? args[args.indexOf('--runtime') + 1] : 'tvOS-27-0';
// A single shader compile can span many empty stats windows on a busy Mac.
const STALL_MS = 5 * 60_000;
const weatherkit = args.includes('--weatherkit');

const drive = [
  ['wait', { ready: 'true' }, 180_000],
  ['press', 'ArrowRight', 650],
  ['press', 'Enter', 100],
  ['swipe', 'ArrowUp'],
  ['touch', 0.5, -0.25, true],
  ['touch', 0.6, -0.2, true],
  ['touch', 0.6, -0.2, false],
  ['press', 'Escape', 100],
  // Play/Pause puts the scene at its root, so this Back press belongs to tvOS.
  ['press', 'MediaPlayPause', 100],
  ['wait', { atRoot: 'true' }],
  ['press', 'Escape', 100],
  ['wait', { brain: 'running' }, 180_000],
  // Left asks twice; Down comes while the keyboard is up, so it is the keyboard's; Up after it.
  ['press', 'ArrowLeft', 100],
  ['wait', { keyboard: 'asking' }],
  ['press', 'ArrowDown', 100],
  ['wait', { keyboard: 'answered' }, 20_000],
  ['press', 'ArrowUp', 100],
];
/** What the scene's keyboard is answered with, as if typed. */
const TYPED = 'k2m3n4p5q6';

function xcrun(...a: string[]) {
  const r = spawnSync('xcrun', a, { encoding: 'utf8' });
  if (r.status !== 0) throw Error(`xcrun ${a.join(' ')}: ${r.stderr}`);
  return r.stdout.trim();
}

/** The neuron and connection counts in the bundled connectome's header. */
function connectomeCounts() {
  const fd = openSync(path.join(root, 'packages/brain/data/connectome.bin'), 'r');
  const head = Buffer.alloc(4096);
  readSync(fd, head, 0, head.length, 0);
  closeSync(fd);
  const header = head.subarray(12).toString('utf8');
  const number = (key: string) => Number(new RegExp(`"${key}":(\\d+)`).exec(header)?.[1]);
  return { neurons: number('neurons'), connections: number('connections') };
}

type Report = {
  frames: number; keys: string[]; touches: number; lastTouch: { x: number; y: number; touching: boolean } | null;
  text: { width: number; inked: number } | null;
  canvasUpload: { cropped: boolean; flipped: boolean; whole: boolean } | null;
  readback: { ok: boolean; reads: number; meanMs: number; maxMs: number; frameMs: number; plainFrameMs: number } | null;
  readbackAsync: { ok: boolean; reads: number; meanMs: number; meanFrames: number; frameMs: number } | null;
  layers: { target: boolean; screen: boolean } | null;
  worldAa: { max: number; samples: number; layers: boolean; mixed: number; error: number } | null;
  clipping: { renderer: string; wrong: number; pixels: number } | null;
  halfFloat: boolean | null;
  storage: boolean | null; fetched: string | null;
  brain: { neurons?: number; connections?: number; facets?: number[]; rates?: string[]; states?: number; command?: Record<string, number>; maxSimMsAfterBurst?: number; rateCount?: number; lastRate?: number; error?: string; memory?: { first?: string; taken?: string; refused?: string; after?: string } } | null;
  weather: { error?: string; statuses: string[]; version: number; conditions: OutsideConditions | null; attribution: WeatherAttribution | null; failure: { status: string; error: string } | null; stopped: string | null } | null;
  socket: { error?: string; notASocket?: unknown[]; nowhere?: unknown[]; text?: string; bytes?: number[]; idleFrameUs?: number; tooBig?: unknown[]; forgotten?: boolean; fellBehind?: unknown[]; serverClosed?: unknown[] } | null;
  keyboard: { answers: (string | null)[]; framesWhileUp: number } | null;
};
const complete = (r: Report) => !!(r.readbackAsync && r.fetched && (r.brain?.states ?? 0) > 2 && r.brain?.memory?.after && (r.weather?.stopped || r.weather?.error) &&
  (r.socket?.serverClosed || r.socket?.error) && r.keyboard?.answers.length === 2 && r.keys.at(-1) === 'ArrowUp^');

/**
 * A WebSocket server for the scene's socket checks: it echoes what it is sent, and answers "big"
 * with more bytes than the game's buffer holds, "flood" with more messages than a line keeps
 * waiting, and "bye" with some last words and a close of its own.
 */
async function echoServer() {
  const wss = new WebSocketServer({ port: 0, host: '127.0.0.1' });
  await new Promise((resolve, reject) => wss.once('error', reject).once('listening', resolve));
  wss.on('connection', (ws) => ws.on('message', (data, binary) => {
    const said = binary ? '' : data.toString();
    if (said === 'big') ws.send(new Uint8Array(70_000));
    else if (said === 'flood') for (let i = 0; i < 300; i++) ws.send(`flood ${i}`);
    else if (said === 'bye') {
      ws.send('last words');
      ws.close(4321, 'server says');
    } else ws.send(data, { binary });
  }));
  return {
    url: `ws://127.0.0.1:${(wss.address() as { port: number }).port}/`,
    close: () => new Promise((resolve) => {
      // On a failed check the app can still be holding the socket open.
      for (const client of wss.clients) client.terminate();
      wss.close(resolve);
    }),
  };
}

if (!args.includes('--no-build')) {
  // The socket bridge's echo server is on this Mac, over plain ws://.
  const r = spawnSync(process.execPath, ['scripts/tvos.ts', 'build', '--sim', '--test-scene', '--stand-in-brain', '--local-rooms', ...(weatherkit ? [] : ['--stand-in-weather'])], {
    cwd: root, stdio: 'inherit',
    env: { ...process.env, TVOS_ENTRY: path.join(import.meta.dirname, 'instrument.ts'), FLIES_ICLOUD: '0', TVOS_WEATHERKIT: weatherkit ? '1' : '' },
  });
  assert.equal(r.status, 0, 'build the app');
}

const started = Date.now();
const udid = xcrun('simctl', 'create', 'flies-check', 'com.apple.CoreSimulator.SimDeviceType.Apple-TV-4K-3rd-generation-1080p', `com.apple.CoreSimulator.SimRuntime.${runtime}`);
console.log(`simulator ${udid} (${runtime})`);
const output: string[] = [];
let app: ReturnType<typeof spawn> | null = null;
let echo: Awaited<ReturnType<typeof echoServer>> | undefined;
let failure: Error | undefined;
const interrupt = () => { failure = Error('Simulator check interrupted'); };
process.once('SIGINT', interrupt);
process.once('SIGTERM', interrupt);

async function stopConsole() {
  const child = app;
  app = null;
  if (!child?.pid || child.exitCode !== null || child.signalCode !== null) return;
  const closed = new Promise<void>((resolve) => child.once('close', () => resolve()));
  child.kill();
  const force = setTimeout(() => child.kill('SIGKILL'), 5000);
  await closed;
  clearTimeout(force);
}

try {
  echo = await echoServer();
  const shots = mkdtempSync(path.join(tmpdir(), 'flies-'));
  xcrun('simctl', 'boot', udid);
  xcrun('simctl', 'bootstatus', udid, '-b');
  xcrun('simctl', 'install', udid, appPath(true));
  if (weatherkit) {
    // As if the owner had allowed it, somewhere with weather: tvOS would otherwise ask, and nobody is there to answer.
    xcrun('simctl', 'privacy', udid, 'grant', 'location', BUNDLE_ID);
    xcrun('simctl', 'location', udid, 'set', '51.5072,-0.1276');
  }
  // The test scene reads back through the device's deferred path (docs/apple-tv.md, "Reading pixels back"), which the simulator otherwise leaves off.
  const config = { script: 'game.js', url: `http://fly.local/?echo=${echo.url}&alone`, fit: 'fill', pixelated: true, storage: 'bridge', stats: STATS_SECONDS, drive, typed: [TYPED], deferReads: true };
  let latest: Report | null = null, lastStats: Sample | null = null, done = false;
  let log: number | undefined;
  let progress = Date.now(), inside = 0, brain = 0, paused = 0;
  const handle = (line: string) => {
    if (!line.trim()) return;
    output.push(line);
    if (log !== undefined) writeSync(log, line + '\n');
    const m = /report (\{.*\})$/.exec(line);
    const stats = /stats (\{.*\})$/.exec(line);
    const frame = /\] frame (\{.*\})$/.exec(line);
    if (m) latest = JSON.parse(m[1]) as Report;
    else if (stats) lastStats = JSON.parse(stats[1]) as Sample;
    else if (frame) {
      progress = Date.now();
      const { state } = JSON.parse(frame[1]) as SimulatorFrame;
      if (state.stroking === 'true' && state.view === 'inside' && state.xray === '1.00') inside++;
      if (showsBrain(state)) brain++;
      if (state.rewind === 'true' && state.whyPlaying === 'false') paused++;
    } else console.log(line.length > 300 ? `${line.slice(0, 300)}…` : line);
    if (line.includes('drive: timed out') || line.includes('] error:')) failure = Error(line);
    if (line.includes('drive: done')) done = true;
  };
  // A chunk can end partway through a line (the console's pseudo-terminal hands it over a
  // kilobyte or so at a time), so the rest of it waits for the next chunk.
  const reader = () => {
    let partial = '';
    return (chunk: string) => {
      const lines = (partial + chunk).split(/\r?\n/);
      partial = lines.pop() ?? '';
      try { lines.forEach(handle); } catch (error) { failure = error as Error; }
    };
  };
  const launch = (config: object) => {
    progress = Date.now();
    done = false;
    output.length = 0;
    const child = spawn('xcrun', ['simctl', 'launch', '--console-pty', '--terminate-running-process', udid, BUNDLE_ID, '--config', JSON.stringify(config)], { stdio: ['ignore', 'pipe', 'pipe'] });
    app = child;
    child.on('error', (error) => { failure = error; });
    child.stdout.setEncoding('utf8').on('data', reader());
    child.stderr.setEncoding('utf8').on('data', reader());
  };
  const waitUntil = (complete: () => boolean) => new Promise<void>((resolve, reject) => {
    const poll = setInterval(() => {
      if (failure || Date.now() - progress > STALL_MS || app?.exitCode != null || app?.signalCode != null) {
        clearInterval(poll);
        reject(failure ?? new Error(`drive stopped; last output ${output.at(-1)}`));
      } else if (complete()) { clearInterval(poll); resolve(); }
    }, 100);
  });
  launch(config);
  await waitUntil(() => !!(done && latest && complete(latest)));
  const shot = path.join(shots, 'simulator.png');
  xcrun('simctl', 'io', udid, 'screenshot', shot);
  const r = latest as unknown as Report;
  console.log(`\nreport ${JSON.stringify(r, null, 2)}\n`);

  // The remote: a held button repeats after 400 ms then every 100 ms; Back at the root isn't the game's.
  const repeats = r.keys.filter((k) => k === 'ArrowRight+').length;
  assert.ok(repeats >= 2 && repeats <= 4, `ArrowRight held 650 ms repeated ${repeats} times (expected about 3)`);
  assert.deepEqual(r.keys.filter((k) => k !== 'ArrowRight+'), [
    'ArrowRight', 'ArrowRight^', 'Enter', 'Enter^', 'ArrowUp', 'ArrowUp^', 'Escape', 'Escape^', 'MediaPlayPause', 'MediaPlayPause^',
    // Left let go as the keyboard came up; Down went to the keyboard; Up came after it.
    'ArrowLeft', 'ArrowLeft^', 'ArrowUp', 'ArrowUp^',
  ], 'the keys the scene saw');
  assert.ok(output.some((l) => l.includes('input: ArrowDown goes to the keyboard, not the game')), 'a press while the keyboard was up went to it');
  assert.ok(output.some((l) => l.includes('Back at the root goes to tvOS')), 'Back at the root went to tvOS');
  assert.equal(r.touches, 3, 'three remotetouch events');
  const t = r.lastTouch;
  assert.ok(t && Math.abs(t.x - 0.6) < 1e-6 && Math.abs(t.y + 0.2) < 1e-6 && !t.touching, `the finger lifted where it was: ${JSON.stringify(t)}`);
  // Text on a 2D canvas.
  assert.ok(r.text && r.text.width > 50 && r.text.inked > 100, `canvas text measured and drawn: ${JSON.stringify(r.text)}`);
  assert.deepEqual(r.canvasUpload, { cropped: true, flipped: true, whole: true }, 'canvas texture uploads preserve the crop and whole-source overload');
  // The eye's readback, both ways.
  assert.ok(r.readback?.ok && r.readback.reads > 0, `readRenderTargetPixels: ${JSON.stringify(r.readback)}`);
  assert.ok(r.readbackAsync?.ok, `readRenderTargetPixelsAsync: ${JSON.stringify(r.readbackAsync)}`);
  // The game's two passes: the depth clear between them, on a render target and on the screen.
  assert.deepEqual(r.layers, { target: true, screen: true }, 'the table pass draws over the backdrop pass');
  if (r.worldAa) {
    assert.ok(r.worldAa.layers && r.worldAa.mixed > 0 && r.worldAa.error === 0, `multisampled world passes: ${JSON.stringify(r.worldAa)}`);
  }
  assert.equal(r.halfFloat, true, 'an RGBA16F render target (reflections) renders and keeps values over 1');
  // Clipping is the GPU's. Apple's software renderer, which the simulator draws with, loses some
  // of the triangles it clips; any other renderer must get every pixel.
  const c = r.clipping;
  assert.ok(c && c.pixels > 0, 'the clipping check ran');
  const softwareClipping = /Apple Software Renderer/.test(c.renderer);
  if (!softwareClipping) assert.equal(c.wrong, 0, `clipping on ${c.renderer}: ${c.wrong} of ${c.pixels} table pixels wrong`);
  // Storage and files.
  assert.equal(r.storage, true, 'localStorage');
  assert.equal(r.fetched, 'game.js', 'fetch of a bundled file');
  // The brain bridge, against the stand-in (tests/brain-stand-in/stand_in_brain.cpp).
  const b = r.brain ?? {};
  assert.equal(b.error, undefined, `brain error: ${b.error}`);
  assert.deepEqual({ neurons: b.neurons, connections: b.connections }, connectomeCounts(), 'the connectome arrived whole');
  assert.deepEqual(b.facets, [8, 8], 'eye facets');
  assert.deepEqual(b.rates, ['standin.ticks', 'standin.simulatedMs', 'standin.rate83'], 'rate names');
  assert.equal(b.rateCount, 84, 'as many rates as the real brain reports');
  // Memory goes through the brain thread both ways, and one it refuses is refused, saying why, without stopping it.
  assert.deepEqual(b.memory, { first: 'SI', taken: '', refused: "not the stand-in's memory", after: 'STV' });
  assert.equal(b.lastRate, 83, 'the last rate arrived');
  assert.ok(Math.abs((b.command?.turn ?? 0) - 0.6) < 1e-3, `turn follows the light (right 0.8, left 0.2): ${b.command?.turn}`);
  assert.equal(b.command?.walk, 0.8, 'walk');
  assert.equal(b.command?.feed, 0.5, 'feed follows sweet');
  assert.equal(b.command?.sing, 0.25, 'sing follows the taste of a male, the last sense');
  assert.equal(b.command?.escape, 0, 'grounded');
  assert.ok((b.maxSimMsAfterBurst ?? 0) > 0 && (b.maxSimMsAfterBurst ?? 0) <= 100, `a step simulates at most 100 ms: ${b.maxSimMsAfterBurst}`);
  // The weather bridge: only what the game needs crosses into JavaScript, and never where.
  const wx = r.weather;
  assert.ok(wx && !wx.error, `weather: ${wx?.error}`);
  assert.equal(wx.stopped, 'idle', 'stopped, it says so');
  const keys = ['cloudCover', 'condition', 'daylight', 'noon', 'observedAt', 'precipitation', 'source', 'sunrise', 'sunset', 'visibility', 'wind'];
  const outside = wx.conditions;
  if (weatherkit) {
    // The real service, unsigned: it must locate (a fix can come between two looks, but WeatherKit is only asked after one), ask WeatherKit, and answer or say why not.
    assert.ok(wx.statuses.includes('fetching'), `weather statuses ${wx.statuses.join(' > ')}`);
    if (outside) {
      assert.deepEqual(Object.keys(outside).sort(), keys, 'what crosses into JavaScript');
      assert.equal(outside.source, 'weatherkit');
      console.log(`WeatherKit answered: ${JSON.stringify(outside)}; attribution ${JSON.stringify(wx.attribution)}`);
    } else {
      assert.ok(wx.failure, 'an answer or a reason');
      console.log(`WeatherKit didn't answer: ${wx.failure.status} (${wx.failure.error}) after ${wx.statuses.join(' > ')}`);
      assert.equal(wx.failure.status, 'unauthorised', 'an unsigned build is refused for want of the capability, and says so');
    }
  } else {
    // Against the stand-in (tests/weather-stand-in/Service.swift).
    assert.ok(wx.statuses.includes('fetching') && wx.statuses.includes('ok'), `weather statuses ${wx.statuses.join(' > ')}`);
    assert.equal(wx.version, 1, 'one answer');
    assert.ok(outside, 'conditions');
    assert.deepEqual(Object.keys(outside).sort(), keys, 'what crosses into JavaScript');
    assert.deepEqual({ ...outside, observedAt: 0 }, { source: 'stand-in', observedAt: 0, cloudCover: 0.62, precipitation: 0.4, visibility: 2400, wind: 5.5, condition: 'drizzle', daylight: true, sunrise: 7.25, sunset: 16.75, noon: 12 }, 'the stand-in\'s conditions arrived as sent');
    const minutesOld = (Date.now() - outside.observedAt) / 60_000;
    assert.ok(minutesOld > 4 && minutesOld < 15, `observed ${minutesOld.toFixed(1)} min before`);
    assert.equal(wx.attribution?.service, 'Stand-in weather', 'the attribution');
  }

  // The keyboard: the first question answered with null by the second, which is answered as typed; frames went on meanwhile.
  const k = r.keyboard;
  assert.deepEqual(k?.answers, [null, TYPED], 'the keyboard\'s answers');
  assert.ok((k?.framesWhileUp ?? 0) > 30, `frames went on while the keyboard was up: ${k?.framesWhileUp}`);
  // The socket, against the echo server.
  const sk = r.socket ?? {};
  assert.equal(sk.error, undefined, `socket: ${sk.error}`);
  assert.deepEqual(sk.notASocket, [2, 1006, ''], 'a URL that is no WebSocket\'s gives a line already closed, as a browser\'s fails');
  assert.deepEqual(sk.nowhere, [1006, ''], 'a line that can\'t connect closes with 1006 and no reason');
  assert.equal(sk.text, 'hello', 'a text both ways');
  assert.deepEqual(sk.bytes, [4, 1, 2, 3, 250], 'the bytes of a view both ways, copied into the game\'s buffer');
  assert.deepEqual(sk.tooBig, [1009, ''], 'a message bigger than the game\'s buffer closes the line');
  assert.equal(sk.forgotten, true, 'a line the game closed is forgotten');
  assert.deepEqual(sk.fellBehind, [1000, 'line fell behind', 0], 'a line too far behind closes, its backlog dropped');
  assert.deepEqual(sk.serverClosed, ['last words', 4321, 'server says'], 'what came before the server\'s close, then its code and reason');
  if (softwareClipping) console.log(`Clipping: ${c.wrong} of ${c.pixels} table pixels wrong, as expected of ${c.renderer} (docs/apple-tv.md, "The simulator's renderer"); not checked here`);
  console.log(`Bridge checks passed in ${Math.round((Date.now() - started) / 1000)} s (${r.frames} frames).`);
  console.log(`readPixels on a ${32}x${16} target (simulator, software GL): sync ${r.readback?.meanMs} ms mean, ${r.readback?.maxMs} ms max; ` +
    `frame ${r.readback?.frameMs} ms with it, ${r.readback?.plainFrameMs} ms without; async resolves in ${r.readbackAsync?.meanFrames} frames (${r.readbackAsync?.meanMs} ms), frame ${r.readbackAsync?.frameMs} ms`);
  const s = lastStats as Sample | null;
  assert.ok(s && s.fps > 0, 'the host logs frame stats');
  assert.ok((s.nativeDrawn ?? 0) > 1 && (s.nativeJsMs ?? 0) > 0, 'successful presentations carry their cumulative JS cost');
  assert.ok(s.nativeDrawnAt && s.nativeDrawnAt > 0 && s.nativeDrawnAt <= s.atMs + 0.5, 'the presentation uses the native stats clock');
  console.log(`Frame stats: ${s.fps} fps, ${s.jsMs.mean} ms JavaScript and ${s.execMs.mean} ms GL a frame, ${s.drawsPerFrame} draws`);
  console.log(`The socket bridge: a frame with nothing new costs ${sk.idleFrameUs} µs of native calls`);
  console.log(`Screenshot: ${shot}`);

  await stopConsole();
  await echo.close();
  echo = undefined;

  // The scene and the game have separate profiles, even on this disposable simulator.
  const gameConfig = { script: 'real-game.js', url: 'http://fly.local/?alone', storage: 'instrument', instrument: instrumentDrive('simulator') };
  // Keep the latest frame available even if a long software draw stalls the next checkpoint.
  log = openSync(path.join(shots, 'instrument.log'), 'w');
  console.log(`Instrument log and screenshots: ${shots}`);
  try {
    launch(gameConfig);
    // The threaded renderer can be two frames behind the game.
    await waitUntil(() => inside >= 3 || done);
    assert.ok(inside >= 3, 'three published frames of Feather contact Inside');
    xcrun('simctl', 'io', udid, 'screenshot', path.join(shots, 'inside.png'));
    await waitUntil(() => brain >= 3 || done);
    assert.ok(brain >= 3, 'three published frames of Brain through glass');
    xcrun('simctl', 'io', udid, 'screenshot', path.join(shots, 'brain.png'));
    await waitUntil(() => paused >= 3 || done);
    assert.ok(paused >= 3, 'three published frames of paused Rewind');
    xcrun('simctl', 'io', udid, 'screenshot', path.join(shots, 'rewind.png'));
    await waitUntil(() => done);
  } finally {
    closeSync(log);
    log = undefined;
  }
  assert.ok(output.some((l) => l.includes('drive: {"ready":"true"}')), 'the game published readiness');
  const result = checkSimulatorInstrument(output.join('\n'));
  console.log(`Instrument checks passed in the simulator. ${JSON.stringify(result)}`);
} finally {
  await stopConsole();
  await echo?.close();
  spawnSync('xcrun', ['simctl', 'terminate', udid, BUNDLE_ID], { stdio: 'ignore' });
  spawnSync('xcrun', ['simctl', 'shutdown', udid], { stdio: 'ignore' });
  xcrun('simctl', 'delete', udid);
  assert.ok(!xcrun('simctl', 'list', 'devices', 'booted').includes(udid), `simulator ${udid} left booted`);
}
