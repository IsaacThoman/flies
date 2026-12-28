// The play camera follows the fly at the player's yaw, pitch and distance.
// Keeping that orbit through scenery makes turning and zooming predictable.

import * as THREE from "three";
import { uiPreferences } from "@fly/ui";
import { FLY_LENGTH } from "@fly/body";
import type { FlyBody } from "@fly/body";
import type { SceneCamera } from "./places/types.ts";
import { fieldOfView } from "./display.ts";
import { FLY_DISTANCE, depthAfterZoom, depthDistance } from "./depth.ts";
import { BRAIN, EYES } from "./instrument.ts";

export type View = "close" | "follow" | "wide" | "table" | "above";
export const VIEWS: readonly View[] = ["close", "follow", "wide", "table", "above"];
export const VIEW_NAMES: Record<View, string> = { close: "Close up", follow: "Follow", wide: "Wide", table: "Whole table", above: "From above" };

/** The views round the fly: how far out (mm from its middle) and how far up (radians). Whole table uses the place's own shot. */
export const PRESETS: Record<Exclude<View, "table">, { distance: number; pitch: number }> = {
  close: { distance: 6.3, pitch: 0.14 },
  follow: { distance: FLY_DISTANCE, pitch: 0.14 },
  wide: { distance: 30.6, pitch: 0.2 },
  above: { distance: 13.4, pitch: 1.4 },
};

/** The vertical field of view in play, degrees, framed for the TV's 16:9 (fieldOfView). */
export const PLAY_FOV = 30;
/** The nearest the camera comes to the fly's middle when zoomed (mm): the fly fills the picture. */
export const NEAREST = 2.4;
/** How far up the camera can be turned: from just above level to nearly overhead (radians). */
export const PITCH = [0.08, 1.45] as const;
/** Seconds a drag's turn, a zoom and a chosen view take to arrive (the time constant of each). */
const TURN_EASE = 0.04;
const ZOOM_EASE = 0.1;
const VIEW_EASE = 0.35;
/** Seconds the point it circles takes to follow the fly's middle: enough to smooth a stride, too little to lose a flight. */
const FOLLOW_EASE = 0.08;
/** The fly's middle, above its feet, mm. */
const MIDDLE = 0.3 * FLY_LENGTH;
/** The camera must be still before the first facets leave the eyes. */
const EYES_TURN = 0.35;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** One step of an exponential ease from `x` toward `goal`, arriving exactly once it is next to nothing away. */
function ease(x: number, goal: number, seconds: number, dt: number) {
  const gap = goal - x;
  if (Math.abs(gap) < 1e-7) return goal;
  return x + gap * (1 - Math.exp(-dt / seconds));
}

export class OrbitRig {
  /** The named view the camera is at or nearest (the View tool shows it). */
  view: View = "follow";
  /** What it circles: the fly's middle, lightly smoothed. */
  readonly #target = new THREE.Vector3();
  readonly #camera: THREE.PerspectiveCamera;
  #scene: SceneCamera;
  /** The farthest out it goes in this place, mm: as much of it as its whole-place shot shows. */
  #farthest = 800;
  /** Where the player has put the camera: yaw, pitch, distance. */
  readonly #goal = { yaw: 0, pitch: PRESETS.follow.pitch, distance: PRESETS.follow.distance };
  /** The player's own orbit while a place just arrived at is shown whole. */
  #beforeWhole: { yaw: number; pitch: number; distance: number; view: View; behind: boolean; depth: number } | null = null;
  /** Where it is, on its way there, and how quickly each is going (the time constant of its ease, s). */
  #yaw = 0;
  #pitch = PRESETS.follow.pitch;
  #distance = PRESETS.follow.distance;
  #turnEase = TURN_EASE;
  #distanceEase = ZOOM_EASE;
  /** From above is chosen: behind the fly as it is when the camera next moves. */
  #behind = false;
  /** How far off the fly Watch aimed, and its field of view, both easing away. */
  readonly #aimOff = new THREE.Vector3();
  #fov = PLAY_FOV;
  #started = false;
  readonly #aim = new THREE.Vector3();
  #depth = 0;
  #placeDistance = 0;
  #placeTurn = 0;
  #placeRise = 0;
  #place = 0;
  #eyes = 0;
  #eyesTurn = 0;
  #eyesOpen = false;
  #eyesFallback = false;
  readonly #eyesFocus = new THREE.Vector3();

  constructor(camera: THREE.PerspectiveCamera, scene: SceneCamera) {
    this.#camera = camera;
    this.#scene = scene;
    this.useScene(scene);
  }

  /** The player's yaw, pitch and distance: where the camera is going. */
  get yaw() {
    return wrap(this.#goal.yaw);
  }

  get pitch() {
    return this.#goal.pitch;
  }

  get distance() {
    return this.#goal.distance;
  }

  get currentDistance() {
    return this.#distance;
  }

  get focus() {
    return this.#aim;
  }

  get depth() {
    return this.#depth;
  }

  /** Progress of the camera part of Eyes, independent of the maps. */
  get eyes() {
    return this.#eyes;
  }

  get eyesFallback() {
    return this.#eyesFallback;
  }

  depthAfterZoom(depth: number, factor: number) {
    return depthAfterZoom(depth, factor, this.#placeDistance);
  }

  /** The Fader is already animated. A second camera ease would let a drag,
   *  the glass and the facets all get ahead of the picture. */
  setDepth(depth: number) {
    if (!Number.isFinite(depth)) return;
    depth = clamp(depth, 1, EYES);
    if (this.#beforeWhole) {
      this.#beforeWhole.depth = depth;
      return;
    }
    if (this.#depth === depth) return;
    if (depth < 2 && (!this.#depth || this.#depth >= 2)) {
      const whole = this.#scene.whole;
      this.#placeTurn = wrap(whole.side - this.#goal.yaw);
      this.#placeRise = Math.atan2(whole.height, whole.distance) - this.#goal.pitch;
    }
    this.#depth = depth;
    this.#distance = this.#goal.distance = depthDistance(depth, this.#placeDistance);
    this.#place = THREE.MathUtils.smoothstep(2 - depth, 0, 1);
    if (depth <= BRAIN) this.#endEyes();
  }

  #endEyes() {
    this.#eyesOpen = this.#eyesFallback = false;
    this.#eyes = 0;
  }

  /** Position of the zoom control across the orbit's multiplicative range. */
  get zoomFraction() {
    return Math.log(this.#farthest / this.#goal.distance) / Math.log(this.#farthest / NEAREST);
  }

  /** A new place: as far out as it goes there, starting afresh. */
  useScene(scene: SceneCamera) {
    this.#scene = scene;
    const whole = scene.whole;
    this.#placeDistance = Math.hypot(whole.distance, whole.height);
    this.#farthest = this.#placeDistance * (Math.tan((whole.fov * Math.PI) / 360) / Math.tan((PLAY_FOV * Math.PI) / 360));
    this.#goal.distance = this.view === "table" ? this.#farthest : Math.min(this.#goal.distance, this.#farthest);
    this.#started = false;
    this.#depth = this.#place = 0;
    this.#endEyes();
  }

  /** Turns the camera round the fly (radians round, and up), exactly that much. */
  turnBy(yaw: number, pitch: number) {
    if (this.#depth > BRAIN) return;
    const goal = this.#goal;
    goal.yaw += yaw;
    // However far a long session turns it, the same multiple of a turn off both, so neither notices.
    if (Math.abs(goal.yaw) > 64 * Math.PI) {
      const turns = Math.round(goal.yaw / (2 * Math.PI)) * 2 * Math.PI;
      goal.yaw -= turns;
      this.#yaw -= turns;
    }
    goal.pitch = clamp(goal.pitch + pitch, PITCH[0], PITCH[1]);
    this.#turnEase = TURN_EASE;
    this.#behind = false;
  }

  /** Brings the camera in (under 1) or takes it out, by this factor; the View tool's name follows it. */
  zoomBy(factor: number) {
    const goal = this.#goal;
    goal.distance = clamp(goal.distance * factor, NEAREST, this.#farthest);
    this.#distanceEase = ZOOM_EASE;
    this.view = this.#nearest();
  }

  /** Takes the camera to one of the named views: its distance and pitch (and for some, a yaw), over a moment. */
  setView(view: View) {
    this.#depth = this.#place = 0;
    this.#endEyes();
    this.view = view;
    const goal = this.#goal;
    this.#behind = view === "above";
    if (view === "table") {
      const whole = this.#scene.whole;
      goal.distance = this.#farthest;
      goal.pitch = clamp(Math.atan2(whole.height, whole.distance), PITCH[0], PITCH[1]);
      // From the place's own side of it, the way round the screensaver films it.
      goal.yaw = this.#yaw + wrap(whole.side - this.#yaw);
    } else {
      goal.distance = Math.min(PRESETS[view].distance, this.#farthest);
      goal.pitch = PRESETS[view].pitch;
      goal.yaw = this.#yaw + wrap(goal.yaw - this.#yaw);
    }
    this.#turnEase = this.#distanceEase = VIEW_EASE;
  }

  /** Eases round the fly to look from this yaw, over about `seconds`, keeping the distance and pitch. */
  lookFrom(yaw: number, seconds: number) {
    this.#goal.yaw = this.#yaw + wrap(yaw - this.#yaw);
    this.#turnEase = seconds;
    this.#behind = false;
  }

  /** Shows the whole place (arriving somewhere), keeping the player's own orbit (its distance, height and side) to come back to. */
  showWhole() {
    if (this.#beforeWhole || this.view === "table") return;
    this.#beforeWhole = { ...this.#goal, view: this.view, behind: this.#behind, depth: this.#depth };
    this.setView("table");
  }

  /** Back to the orbit the player had before the whole place was shown. */
  endWhole() {
    const before = this.#beforeWhole;
    if (!before) return;
    this.#beforeWhole = null;
    this.view = before.view;
    this.#behind = before.behind;
    this.#goal.yaw = this.#yaw + wrap(before.yaw - this.#yaw);
    this.#goal.pitch = before.pitch;
    this.#goal.distance = Math.min(before.distance, this.#farthest);
    if (before.depth) {
      // The fader still reports the requested stop throughout the opening
      // shot. Come back to it from that shot rather than cutting to it.
      const from = this.#distance;
      this.setDepth(before.depth);
      this.#distance = from;
    }
    this.#turnEase = this.#distanceEase = VIEW_EASE;
  }

  /** The named view nearest the distance: From above while it still looks down. */
  #nearest(): View {
    if (this.view === "above" && this.#goal.pitch > 1) return "above";
    let best: View = "follow";
    let gap = Infinity;
    for (const view of VIEWS) {
      if (view === "above") continue;
      const g = Math.abs(Math.log(this.#goal.distance / (view === "table" ? this.#farthest : PRESETS[view].distance)));
      if (g < gap) {
        gap = g;
        best = view;
      }
    }
    return best;
  }

  /** Keep Watch's last yaw and ease back to the player's distance and pitch. */
  enter(body: FlyBody) {
    this.#endEyes();
    const cam = this.#camera;
    const t = this.#target.set(body.position.x, body.position.y + MIDDLE, body.position.z);
    const dx = cam.position.x - t.x;
    const dy = cam.position.y - t.y;
    const dz = cam.position.z - t.z;
    const d = Math.hypot(dx, dy, dz) || cam.near;
    this.#yaw = Math.atan2(dx, dz);
    // Place's angle is relative to the player's orbit. Its destination
    // stays put when Watch leaves that orbit on a different side.
    if (this.#place) this.#placeTurn = wrap(this.#placeTurn + this.#goal.yaw - this.#yaw);
    this.#goal.yaw = this.#yaw;
    this.#pitch = Math.asin(clamp(dy / d, -1, 1));
    this.#distance = d;
    this.#turnEase = this.#distanceEase = VIEW_EASE;
    cam.getWorldDirection(this.#aimOff);
    this.#aimOff.multiplyScalar(d).add(cam.position).sub(t);
    this.#fov = cam.fov;
    this.#started = true;
  }

  /** Moves the camera on by `dt` seconds. */
  update(body: FlyBody, dt: number, bench: boolean, rewind: boolean, flyDt = dt) {
    const cam = this.#camera;
    const p = body.position;
    const v = body.velocity;
    const t = this.#target;
    const goal = this.#goal;
    if (this.#behind) {
      goal.yaw = this.#yaw + wrap(body.yaw + Math.PI - this.#yaw);
      this.#behind = false;
    }
    if (!this.#started) {
      t.set(p.x, p.y + MIDDLE, p.z);
      this.#yaw = goal.yaw;
      this.#pitch = goal.pitch;
      this.#distance = goal.distance;
      this.#aimOff.set(0, 0, 0);
    } else {
      // Led by the fly's own speed, just enough that smoothing a stride never leaves it behind a steady walk or flight.
      // Velocity is measured in fly seconds. Don't lead a paused flight.
      const decay = Math.exp(-flyDt / FOLLOW_EASE);
      const follow = 1 - decay;
      const lead = flyDt * decay;
      t.x += (p.x - t.x) * follow + v.x * lead;
      t.y += (p.y + MIDDLE - t.y) * follow + v.y * lead;
      t.z += (p.z - t.z) * follow + v.z * lead;
    }
    if (this.#depth > BRAIN) {
      // Sample the heading once. Neither a turn of the head nor a take-off
      // during the unfold should swing the picture round underneath it.
      if (!this.#eyesOpen) {
        this.#eyesOpen = true;
        this.#eyesFallback = body.mode === "airborne";
        this.#eyesTurn = wrap(body.yaw + Math.PI - this.#yaw);
        this.#eyesFocus.copy(t);
        goal.yaw = this.#yaw;
        goal.pitch = this.#pitch;
      }
      this.#eyesFallback ||= bench || uiPreferences.reduceMotion;
      const turn = this.#eyesFallback ? 0 : THREE.MathUtils.smoothstep(this.#depth - BRAIN, 0, EYES_TURN);
      // While the facets travel neither the camera nor its focus moves.
      // Once open, carry a walk along at the same fixed heading. Leave a
      // take-off alone instead of following it with a macro lens.
      const grounded = body.mode !== "airborne";
      const open = turn === 1 && this.#depth === EYES;
      const leaving = turn < this.#eyes;
      // A long flight can cross the whole table. On landing or folding
      // the maps away, cut that gap before the macro lens starts moving.
      if (grounded && (open || leaving) && this.#eyesFocus.distanceToSquared(t) > 4 * this.#distance * this.#distance) {
        t.set(p.x, p.y + MIDDLE, p.z);
        this.#eyesFocus.copy(t);
      } else if ((grounded && turn > this.#eyes) || (!grounded && leaving)) {
        this.#eyesFocus.copy(t);
      } else if (grounded && open) {
        const decay = Math.exp(-dt / FOLLOW_EASE);
        this.#eyesFocus.lerp(t, 1 - decay).addScaledVector(v, dt * decay);
      }
      this.#eyes = turn;
    } else if (uiPreferences.reduceMotion && this.#turnEase === VIEW_EASE) {
      this.#yaw = goal.yaw;
      this.#pitch = goal.pitch;
    } else {
      this.#yaw = ease(this.#yaw, goal.yaw, this.#turnEase, dt);
      this.#pitch = ease(this.#pitch, goal.pitch, this.#turnEase, dt);
    }
    const ratio = goal.distance / this.#distance;
    this.#distance = Math.abs(ratio - 1) < 1e-7 || uiPreferences.reduceMotion && this.#distanceEase === VIEW_EASE
      ? goal.distance : this.#distance * Math.pow(ratio, 1 - Math.exp(-dt / this.#distanceEase));
    this.#aimOff.multiplyScalar(uiPreferences.reduceMotion ? 0 : Math.exp(-dt / VIEW_EASE));
    // On waking Watch the Fader can already read Place while the camera
    // is still close. Turn with the actual zoom, as on the way out by hand.
    let place = this.#place;
    if (place && this.#distance < goal.distance) {
      const depth = this.depthAfterZoom(2, this.#distance / FLY_DISTANCE);
      place = THREE.MathUtils.smoothstep(2 - depth, 0, 1);
    }
    let fov = fieldOfView(PLAY_FOV, cam.aspect);
    if (place) fov += (fieldOfView(this.#scene.whole.fov, cam.aspect, 1) - fov) * place;
    this.#fov = !this.#started || this.#depth || uiPreferences.reduceMotion ? fov : ease(this.#fov, fov, VIEW_EASE, dt);
    this.#started = true;

    let yaw = this.#yaw, pitch = this.#pitch;
    const aim = this.#aim.copy(t);
    if (place) {
      const room = this.#scene.focus;
      // The large offset from the table centre to the fly must disappear
      // faster than the distance shrinks or it pans the fly out of shot.
      const near = (this.#distance - FLY_DISTANCE) / (this.#placeDistance - FLY_DISTANCE);
      const weight = near * near;
      const follow = room?.follow ?? 0.35;
      aim.x += ((room?.x ?? 0) + p.x * follow - aim.x) * weight;
      aim.y += ((room?.y ?? 60) + p.y * 0.3 - aim.y) * weight;
      aim.z += ((room?.z ?? 0) + p.z * follow - aim.z) * weight;
      yaw += this.#placeTurn * place;
      pitch = clamp(pitch + this.#placeRise * place, PITCH[0], PITCH[1]);
    } else if (this.#eyes > 0) {
      // Rewind hides the maps, so a take-off can stay in the live window
      // without disturbing the frozen focus the facets return to.
      if (!rewind) aim.lerp(this.#eyesFocus, this.#eyes);
      yaw += this.#eyesTurn * this.#eyes;
      pitch += (PITCH[0] - pitch) * this.#eyes;
    }
    const flat = Math.cos(pitch) * this.#distance;
    cam.position.set(aim.x + Math.sin(yaw) * flat, aim.y + Math.sin(pitch) * this.#distance, aim.z + Math.cos(yaw) * flat);
    const lean = this.#scene.focus?.aim;
    if (place && lean) aim.lerp(t, lean * place);
    cam.lookAt(aim.addScaledVector(this.#aimOff, 1 - this.#eyes));
    if (Math.abs(cam.fov - this.#fov) > 0.01) {
      cam.fov = this.#fov;
      cam.updateProjectionMatrix();
    }
    const low = this.#scene.whole.low * place;
    if (low !== 0) cam.rotateX(Math.atan(low * Math.tan((cam.fov * Math.PI) / 360)));
    cam.updateMatrixWorld();
  }
}
