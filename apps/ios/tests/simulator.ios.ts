// Builds the app and tests, runs them on a fresh simulator and removes it afterwards.
// The UI journey uses the bundled game and brain. Keep screenshots and both
// launch reports with the test results outside the checkout.
//
//   node apps/ios/tests/simulator.ios.ts [--no-build] [--device iPad-Pro-11-inch-M5-12GB] [--runtime iOS-27-0]
//
// The simulator runs the page's JavaScript on the Mac's cores and draws with its GPU, so this
// checks that the app works. Its speeds reflect the Mac.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { BUNDLE_ID, derivedData } from '../../../scripts/ios.ts';
import { startup } from './startup.ts';

const root = path.join(import.meta.dirname, '../../..');
const args = process.argv.slice(2);
const option = (name: string, fallback: string) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const runtime = option('--runtime', 'iOS-27-0');
const device = option('--device', 'iPhone-18-Pro');
const TIMEOUT_MS = 15 * 60_000;

function xcrun(...a: string[]) {
  const r = spawnSync('xcrun', a, { encoding: 'utf8' });
  if (r.status !== 0) throw Error(`xcrun ${a.join(' ')}: ${r.stderr}`);
  return r.stdout.trim();
}

/** The largest footprint seen of the app and each of WebKit's processes in this simulator, MB. */
const peaks = new Map<string, number>();
function sampleMemory(udid: string) {
  const ps = spawnSync('ps', ['-Ao', 'pid=,ppid=,command='], { encoding: 'utf8' }).stdout.split('\n');
  const launchd = ps.find((l) => l.includes('launchd_sim') && l.includes(udid))?.trim().split(/\s+/)[0];
  if (!launchd) return;
  for (const line of ps) {
    const [pid, ppid] = line.trim().split(/\s+/);
    const name = /\/(Flies|com\.apple\.WebKit\.\w+)(\s|$)/.exec(line)?.[1];
    if (ppid !== launchd || !name) continue;
    const out = spawnSync('footprint', ['-p', pid], { encoding: 'utf8' }).stdout ?? '';
    const m = /phys_footprint:\s*([\d.]+)\s*(KB|MB|GB)/.exec(out);
    if (!m) continue;
    const mb = Number(m[1]) * (m[2] === 'GB' ? 1024 : m[2] === 'KB' ? 1 / 1024 : 1);
    peaks.set(name, Math.max(peaks.get(name) ?? 0, mb));
  }
}

if (!args.includes('--no-build')) {
  const r = spawnSync('node', ['scripts/ios.ts', 'build', '--sim', '--for-testing'], { cwd: root, stdio: 'inherit' });
  assert.equal(r.status, 0, 'build the app and its tests');
}

const started = Date.now();
const evidence = mkdtempSync(path.join(tmpdir(), 'flies-ios-'));
const screenshot = path.join(evidence, 'simulator.png');
const brain = path.join(evidence, 'brain.png');
const shelf = path.join(evidence, 'shelf.png');
const rewind = path.join(evidence, 'rewind.png');
let passed = 0;
let check: string | undefined;
let sampler: ReturnType<typeof setInterval> | null = null;
const udid = xcrun('simctl', 'create', 'flies-ios-check', `com.apple.CoreSimulator.SimDeviceType.${device}`, `com.apple.CoreSimulator.SimRuntime.${runtime}`);
try {
  console.log(`Using simulator ${udid} (${device}, ${runtime}). Saving results in ${evidence}`);
  xcrun('simctl', 'boot', udid);
  xcrun('simctl', 'bootstatus', udid, '-b');
  sampler = setInterval(() => sampleMemory(udid), 3000);
  const test = spawn('xcodebuild', [
    'test-without-building', '-project', 'apps/ios/Flies.xcodeproj', '-scheme', 'Flies', '-configuration', 'Debug',
    '-destination', `id=${udid}`, '-derivedDataPath', derivedData, '-resultBundlePath', path.join(evidence, 'result.xcresult'),
  ], {
    cwd: root,
    timeout: TIMEOUT_MS,
    env: {
      ...process.env, TEST_RUNNER_FLY_SCREENSHOT: screenshot, TEST_RUNNER_FLY_BRAIN_SCREENSHOT: brain,
      TEST_RUNNER_FLY_SHELF_SCREENSHOT: shelf, TEST_RUNNER_FLY_REWIND_SCREENSHOT: rewind,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  // A single JSON sample can span more than one pipe read.
  for (const input of [test.stdout, test.stderr]) {
    createInterface({ input }).on('line', (line) => {
      if (!line.trim()) return;
      if (/^Test Case .* passed/.test(line)) passed++;
      check ??= /check: (\{.*\})$/.exec(line)?.[1];
      if (/^(Test Case|Test Suite|check:|\s*\S+\.swift:\d+: error)|error:|\*\* TEST/.test(line)) console.log(line.length > 400 ? `${line.slice(0, 400)}…` : line);
    });
  }
  const status = await new Promise<number | null>((resolve, reject) => {
    test.once('error', reject);
    test.once('close', resolve);
  });
  clearInterval(sampler);
  sampler = null;
  // Keep every available log, including an interrupted first launch.
  const container = xcrun('simctl', 'get_app_container', udid, BUNDLE_ID, 'data');
  const logs = ['report-first.log', 'report-relaunch.log'];
  for (const name of logs) {
    const source = path.join(container, 'Library/Caches', name);
    if (existsSync(source)) copyFileSync(source, path.join(evidence, name));
  }
  assert.equal(status, 0, test.killed ? 'xcodebuild timed out' : 'the tests passed (their failures are above)');
  assert.ok(check, 'the UI test reported its measurements');
  const m = JSON.parse(check) as {
    firstXCTestS: number; relaunchXCTestS: number; fps: number; speed: number; brainLoad: number; spikesPerSecond: number;
    frameMs: number; quality: number; engine: string; keyboard: boolean; hiddenMs: number;
  };
  const [first, relaunch] = logs.map((name) => startup(readFileSync(path.join(evidence, name), 'utf8')));
  assert.ok(first.trayMs !== undefined, 'the first Tray tap changed the selection');
  assert.ok(first.placement, 'the first successful Sugar or Bitter drop was timed');

  console.log(`\nAll ${passed} tests passed in ${Math.round((Date.now() - started) / 1000)} s.`);
  console.log('App timings start when reporting begins, before page load. XCTest times include launch and polling for Play with the brain running.');
  for (const [name, timing, wait] of [['First launch', first, m.firstXCTestS], ['Relaunch', relaunch, m.relaunchXCTestS]] as const) {
    console.log(`${name} began revealing the page at ${timing.revealMs} ms (${timing.reason}) and removed the splash at ${timing.removedMs} ms. Play controls were observed at ${timing.controlsMs} ms, the running brain at ${timing.runningMs} ms and its first reply at ${timing.replyMs} ms. XCTest waited ${wait.toFixed(1)} s.`);
  }
  console.log(`The page observed the first Tray selection change ${first.trayMs} ms after touch release.`);
  const { tool, shadowMs, landingMs } = first.placement;
  const shadow = shadowMs === undefined ? '' : `the drop shadow at ${shadowMs} ms and `;
  console.log(`For the first ${tool} placement the page observed ${shadow}the landing at ${landingMs} ms after touch release.`);
  console.log(`In Play the game drew ${m.fps.toFixed(0)} fps at quality ${m.quality}, taking ${m.frameMs} ms of JavaScript per frame. The ${m.engine} brain ran at ${m.speed.toFixed(2)}x real time with ${m.spikesPerSecond} spikes per second. Its steps took ${(m.brainLoad * 100).toFixed(0)}% of the time simulated.`);
  console.log(`The game paused for ${(m.hiddenMs / 1000).toFixed(1)} s while hidden. Hardware keyboard input ${m.keyboard ? 'reached the page' : 'was not detected'}.`);
  console.log(`Peak memory was ${[...peaks].map(([name, mb]) => `${name.replace('com.apple.WebKit.', 'WebKit ')} ${mb.toFixed(0)} MB`).join(', ') || 'not sampled'}.`);
  console.log(`Saved ${[screenshot, brain, shelf, rewind].filter(existsSync).length} screenshots with the test results in ${evidence}`);
} finally {
  if (sampler) clearInterval(sampler);
  spawnSync('xcrun', ['simctl', 'shutdown', udid], { stdio: 'ignore' });
  spawnSync('xcrun', ['simctl', 'delete', udid], { stdio: 'ignore' });
}
