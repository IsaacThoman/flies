// The iPhone shell receives contact as it happens. Rumble on a game pad
// (dual rumble) or Android (vibrate) has its own patterns and switch.
// Nothing here reaches the fly.

import type { Device } from "./input.ts";
import type { Life } from "./life.ts";
import type { Hands } from "./tools/hands.ts";
export { regionAt } from "./nerves/region-at.ts";

type DualRumble = { startDelay: number; duration: number; weakMagnitude: number; strongMagnitude: number };
type PadLike = { connected: boolean; vibrationActuator?: { playEffect?: (type: "dual-rumble", params: DualRumble) => Promise<unknown> } | null };
type Vibrate = (pattern: number | number[]) => boolean;
type Cue = "tool" | "stop" | "end";
type Hum = "air" | "hum";
type Direct = (event: Cue | Hum | "land" | "takeoff" | "feather" | "tick" | "quiet", value: number) => void;

export type Feel = "drop" | "land" | "swoop" | "blocked" | "takeoff" | "shutter";

/** Each one-off feel: the pad's low (strong) and high (weak) motors, 0 to 1, for how long (ms), twice if `again` (ms after the first starts). A phone vibrates for the same time. */
export const FEELS: Readonly<Record<Feel, { strong: number; weak: number; ms: number; again?: number }>> = {
  drop: { strong: 0, weak: 0.35, ms: 30 },
  land: { strong: 0, weak: 0.2, ms: 20 },
  swoop: { strong: 0.35, weak: 0.3, ms: 260 },
  blocked: { strong: 0.25, weak: 0, ms: 35, again: 90 },
  takeoff: { strong: 0.6, weak: 0.2, ms: 70 },
  shutter: { strong: 0.15, weak: 0.3, ms: 25 },
};

/** A held tool is felt as short pulses this often (ms), each a little longer, so they run together on a pad and brush on a phone. */
export const HOLD_EVERY = 140;

export class Haptics {
  /** Game pads and Android. The iPhone switch lives in the app's Settings. */
  enabled = true;
  #holdIn = 0;
  readonly #direct?: Direct;
  #playing = false;
  #featherIn = 0;
  #region = -1;
  #phase = 0;
  #hum: Hum | null = null;
  #humIn = 0;
  readonly #devices: { readonly current: Device };
  readonly #pads: () => readonly (PadLike | null)[];
  readonly #vibrate: Vibrate | null;
  /** Reused for every effect: nothing is made per pulse but the effect's own promise. */
  readonly #effect: DualRumble = { startDelay: 0, duration: 0, weakMagnitude: 0, strongMagnitude: 0 };
  readonly #twice: number[] = [0, 0, 0];
  #again = { strong: 0, weak: 0, ms: 0 };
  readonly #playAgain = () => this.#play(this.#again.strong, this.#again.weak, this.#again.ms);

  constructor(devices: { readonly current: Device }, pads: () => readonly (PadLike | null)[], vibrate: Vibrate | null,
    direct = (globalThis as { __fliesHaptic?: Direct }).__fliesHaptic) {
    this.#devices = devices;
    this.#pads = pads;
    this.#vibrate = vibrate;
    if (direct) this.#direct = (event, value) => {
      // The page can outlive its host's message handler during a reload.
      try { direct(event, value); } catch { /* Optional feedback. */ }
    };
  }

  /** Only a user crossing a stop, hitting an end or changing the tool calls this. */
  cue(event: Cue) {
    if (this.#playing) this.#direct?.(event, 1);
  }

  /** After the body's step, before clearing the hand's events. A rest Inside takes precedence over a tool. */
  contact(dt: number, playing: boolean, hands: Hands, life: Life, region = -1) {
    const send = this.#direct;
    if (!send) return;
    // Inside deliberately puts the tools away while a finger reads a region.
    this.#playing = playing;
    if (!this.#playing) {
      this.#sustain(null, 0, 0);
      this.#featherIn = this.#phase = 0;
      this.#region = -1;
      return;
    }
    if (hands.events.landed !== null) send("land", 1);
    if (life.body.events.jumped) send("takeoff", 1);

    if (region !== this.#region) {
      this.#phase = this.#humIn = 0;
      this.#region = region;
    }
    if (region >= 0) {
      this.#featherIn = 0;
      // The same side-corrected regional mean as the X-ray, in Hz before its
      // display envelope. Accumulate fractional cycles, never a backlog of ticks.
      const hz = life.brain.regionRates[region];
      const active = life.brain.status === "running" && Number.isFinite(hz) && hz > 0;
      this.#sustain(active && hz > 20 ? "hum" : null, hz, dt);
      if (!active || hz > 20) this.#phase = 0;
      else {
        this.#phase += hz * dt;
        if (this.#phase >= 1 - 1e-8) {
          this.#phase = Math.max(0, this.#phase - 1) % 1;
          send("tick", 1);
        }
      }
      return;
    }
    this.#sustain(hands.blowing && hands.puffSpeed > 0 ? "air" : null, hands.puffSpeed, dt);
    // The aggregate includes rain and other hands and eases out after release.
    // Bound it by the force of this hand, which falls to zero on leaving the fly.
    const touch = Math.min(hands.stroke, life.senses.touched);
    if (!(touch > 0)) this.#featherIn = 0;
    else if ((this.#featherIn -= dt) <= 0) {
      send("feather", touch);
      this.#featherIn = HOLD_EVERY / 1000;
    }
  }

  #sustain(kind: Hum | null, value: number, dt: number) {
    if (kind === null) {
      if (this.#hum) this.#direct!("quiet", 0);
    } else if (kind !== this.#hum || (this.#humIn -= dt) <= 0) {
      // Native stops a stale hum even if WebKit disappears before sending quiet.
      this.#direct!(kind, value);
      this.#humIn = 1 / 15;
    }
    this.#hum = kind;
  }

  feel(kind: Feel) {
    const f = FEELS[kind];
    this.#play(f.strong, f.weak, f.ms, f.again);
  }

  /**
   * Once a frame while playing: the feather on the fly (0, 0.4 resting, 1
   * stroking) and the air blown (0, or up to 1 for hard). Nothing between pulses.
   */
  held(feather: number, blow: number, dt: number) {
    const amount = Math.max(feather, blow);
    if (!this.enabled || amount <= 0) {
      this.#holdIn = 0;
      return;
    }
    this.#holdIn -= dt * 1000;
    if (this.#holdIn > 0) return;
    this.#holdIn = HOLD_EVERY;
    // The feather is felt high and light, the air low.
    if (feather >= blow) this.#play(0, 0.25 * feather, feather >= 1 ? 50 : 25);
    else this.#play(0.3 * blow, 0.1 * blow, HOLD_EVERY + 40);
  }

  #play(strong: number, weak: number, ms: number, again?: number) {
    if (!this.enabled) return;
    const device = this.#devices.current;
    if (device === "pad") {
      const pads = this.#pads();
      for (let i = 0; i < pads.length; i++) {
        const actuator = pads[i]?.connected ? pads[i]!.vibrationActuator : null;
        if (!actuator?.playEffect) continue;
        const e = this.#effect;
        e.duration = ms;
        e.strongMagnitude = strong;
        e.weakMagnitude = weak;
        void actuator.playEffect("dual-rumble", e).catch(() => {});
        // A new effect cuts the one playing short, so the second knock waits for its turn.
        if (again !== undefined) {
          this.#again = { strong, weak, ms };
          setTimeout(this.#playAgain, again);
        }
        return;
      }
    } else if (device === "touch" && this.#vibrate) {
      // A phone's motor has one strength: a weak feel is a shorter buzz.
      const buzz = Math.max(8, Math.round(ms * Math.min(1, 0.4 + Math.max(strong, weak))));
      if (again === undefined) this.#vibrate(buzz);
      else {
        this.#twice[0] = buzz;
        this.#twice[1] = Math.max(0, again - buzz);
        this.#twice[2] = buzz;
        this.#vibrate(this.#twice);
      }
    }
  }
}
