// Test-only entry for the second launch. The game still boots itself, runs its own clock and
// publishes the canvas. Software GL can spend many seconds on one draw, during which the
// regular two-second host stats just repeat the previous picture.
import { REMOTE_TOUCH_EVENT } from '@fly/contracts';
import type { RemoteTouch } from '@fly/contracts';
import type { Game } from '../../web/src/game.ts';
import type { SimulatorFrame } from '../../../scripts/tvosMeasurements.ts';
import type { InstrumentStep } from '../../../scripts/tvosSoak.ts';
import { native, Q } from '../runtime/native.ts';
import '../../web/src/main.ts';

const scope = globalThis as unknown as {
  __fly?: Game;
  __host: { commands(): number; key(type: string, key: string, code: string, repeat: boolean): void };
  __fliesHaptic: (cue: string, value: number) => void;
};
const canvas = document.getElementById('game') as HTMLCanvasElement;
const state = canvas.dataset;
const { instrument } = JSON.parse(native.config) as { instrument: InstrumentStep[] };
const mark = (message: string) => console.log(`drive: ${message}`);

// Observe the same messages an iPhone receives. The simulator has no tactile output.
const cues: SimulatorFrame['cues'] = [];
scope.__fliesHaptic = (event, value) => cues.push([event, value]);

let publication = 0;
let current: InstrumentStep | undefined;
let since = 0;
let resume: (() => void) | undefined;
const published = () => new Promise<void>((resolve) => { resume = resolve; });

async function observe(game: Game) {
  let previous = '', draws = scope.__host.commands();
  while (current) {
    await new Promise(requestAnimationFrame);
    // Include missing key-up and touch acknowledgements in the game-time deadline.
    // The outer process separately watches for a renderer that stops making progress.
    if (game.time - since > 30) throw Error(`timed out on ${JSON.stringify(current)}`);
    const count = scope.__host.commands();
    const drawsPerFrame = count - draws;
    draws = count;
    if (!state.drawn || state.drawn === previous) continue;
    previous = state.drawn;
    const { memMB } = JSON.parse(native.query(Q.frameStats, 0) as string);
    console.log(`frame ${JSON.stringify({ state, drawsPerFrame, memMB, cues })}`);
    cues.length = 0;
    publication++;
    resume?.();
    resume = undefined;
  }
}

// A real button-up is the acknowledgement that the next press can begin. The main thread
// might not have processed even the down event when the requested hold has elapsed.
function released(key: string) {
  return new Promise<void>((resolve) => {
    function up(event: KeyboardEvent) {
      if (event.key !== key) return;
      window.removeEventListener('keyup', up);
      resolve();
    }
    window.addEventListener('keyup', up);
  });
}

// The canvas publishes at most five times a second. With two draws in flight, the
// frame that wakes can go unpublished, then the following draw can take over eight
// seconds and hide the controls again. See the wake before resting a thumb on them.
async function woke(game: Game, key: string) {
  if (game.controlsVisible) throw Error(`controls already visible before ${key}`);
  do { await new Promise(requestAnimationFrame); } while (!game.controlsVisible || game.wallpaper);
  if (game.screen !== 'play') throw Error(`${key} left Play instead of waking the controls`);
  mark(`woke with ${key}`);
}

async function drive(game: Game) {
  // Start dry even if the launch forecast was wet. The bridge scene separately checks
  // drizzle. Watch deliberately waits for the fly to finish drinking.
  game.hands.setKind('weather', 'clear');
  game.stage.weather.choose('clear', true);
  game.stage.weather.wet = 0;
  let sent = -1;
  for (const step of instrument) {
    current = step;
    since = game.time;
    switch (step[0]) {
      case 'wait': {
        const want = step[1];
        // A few slow frames can span the longer settings too. Check the plate input
        // independently of how long the next idle picture takes to appear.
        if (want.wallpaper === 'true' && game.settings.wallpaperAfter !== 15) {
          throw Error(`expected the 15 s idle camera, got ${game.settings.wallpaperAfter} s`);
        }
        while (sent === publication || !Object.entries(want).every(([k, v]) => state[k] === v)) {
          await published();
        }
        mark(JSON.stringify(want));
        break;
      }
      case 'wake':
      case 'press': {
        sent = publication;
        const [, key, ms = 100] = step;
        // Back at the root is taken by tvOS, so the game will never see a keyup.
        const up = key === 'Escape' && state.atRoot === 'true' ? null : released(key);
        const shown = step[0] === 'wake' ? woke(game, key) : null;
        native.input('press', key, ms);
        await Promise.all([up, shown]);
        break;
      }
      case 'swipe': {
        sent = publication;
        const up = released(step[1]);
        native.input('swipe', step[1]);
        await up;
        break;
      }
      case 'touch': {
        sent = publication;
        const [, x, y, down] = step;
        await new Promise<void>((resolve) => {
          const received = (event: Event) => {
            const t = (event as CustomEvent<RemoteTouch>).detail;
            if (t.touching !== down || Math.abs(t.x - x) > 1e-6 || Math.abs(t.y - y) > 1e-6) return;
            window.removeEventListener(REMOTE_TOUCH_EVENT, received);
            resolve();
          };
          window.addEventListener(REMOTE_TOUCH_EVENT, received);
          native.input('touch', x, y, down);
        });
        break;
      }
      // Only the two long Select holds need separate edges. Use the runtime's key entry
      // point so the release follows observed contact/full air, even below one frame/s.
      case 'select':
        sent = publication;
        scope.__host.key(step[1] ? 'keydown' : 'keyup', 'Enter', 'Enter', false);
        break;
      case 'frames':
        for (let i = 0; i < step[1]; i++) await published();
        break;
      case 'log': mark(step[1]); break;
      case 'sleep': throw Error('simulator observations must use fresh frames');
    }
  }
  current = undefined;
  mark('done');
}

function start() {
  const game = scope.__fly;
  if (!game) { requestAnimationFrame(start); return; }
  void drive(game).catch(reportError);
  void observe(game).catch(reportError);
}
requestAnimationFrame(start);
