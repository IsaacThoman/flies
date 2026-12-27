// The player's orbit follows the fly even behind the Shelf. Only Watch
// hands the camera to the cameraman. Each picks up where the other left it.

import * as THREE from "three";
import { FEET_REACH, FLY_HEIGHT, FLY_LENGTH, STEP_UP } from "@fly/body";
import type { FlyBody } from "@fly/body";
import type { FlyModelWithRig } from "@fly/fly";
import { uiPreferences } from "@fly/ui";
import { createSurface, prismSpan } from "@fly/world";
import type { RayHit, World } from "@fly/world";
import { Framing } from "./framing.ts";
import type { SceneCamera } from "./places/types.ts";
import { Cameraman } from "./cameraman.ts";
import type { Shot, WallpaperStyle } from "./cameraman.ts";
import { NEAREST, OrbitRig } from "./orbit.ts";
import type { View } from "./orbit.ts";
import type { Frame } from "./display.ts";
import { FLY_DISTANCE, INSIDE_DISTANCE, depthLayout } from "./depth.ts";
import { BRAIN } from "./instrument.ts";
import { NerveFocus } from "./nerves/focus.ts";
import { FLY_MIDDLE } from "./tools/aim.ts";

export { FOLLOW, WALLPAPER } from "./cameraman.ts";
export type { Shot, WallpaperStyle } from "./cameraman.ts";
export { NEAREST, PITCH, PLAY_FOV, PRESETS, VIEWS, VIEW_NAMES } from "./orbit.ts";
export type { View } from "./orbit.ts";

/** How quickly (the time constant, s) Play's camera eases round when the game turns it for the player. */
const LOOK_EASE = 0.45;
// Finish the move just before the Rewind card becomes opaque at 180 ms.
const REWIND_EASE = 0.16;

// A wing can reach just over a body length from the middle in a bank.
const WING_REACH = 1.05 * FLY_LENGTH;

// The fly turns independently of the orbit. Fit the circle traced by its
// furthest foot, so the lens doesn't breathe every time the fly changes tack.
let footRadius = 0;
for (let i = 0; i < FEET_REACH.length; i += 2) {
  footRadius = Math.max(footRadius, FLY_LENGTH * Math.hypot(FEET_REACH[i], FEET_REACH[i + 1]));
}

export class CameraDirector {
  readonly camera: THREE.PerspectiveCamera;
  /** Watch has the camera. */
  wallpaper = false;
  /** A finger, a button, a key or a stick is on the camera: the screensaver stays away. */
  held = false;
  /** Pins the camera (for screenshots and art): eye and target, or null to let it move. */
  pinned: { eye: THREE.Vector3Like; target: THREE.Vector3Like; fov?: number } | null = null;
  readonly framing = new Framing();
  #screenWidth = 1;
  #screenHeight = 1;
  #rewind = false;
  #lensTime = 0;
  readonly #lensFrom = { x: 0, y: 0, scale: 0 };
  readonly #flyEye = new THREE.Vector3();
  readonly #model?: FlyModelWithRig;
  readonly #focus = new NerveFocus();
  #lens = 0;
  #rulerDepth = 0;
  readonly #world: World;
  readonly #sight = new THREE.Vector3();
  readonly #direction = new THREE.Vector3();
  readonly #under = createSurface();
  readonly #span: [number, number] = [0, 0];
  readonly #hit: RayHit = { point: { x: 0, y: 0, z: 0 }, normal: { x: 0, y: 0, z: 0 }, solid: -1, t: 0 };
  readonly #rig: OrbitRig;
  readonly #cameraman: Cameraman;
  /** Who takes the camera from the other on the next frame, if anyone. */
  #handing: "rig" | "cameraman" | null = null;
  #started = false;
  #bench = false;
  #depthRoom: { width: number; height: number; x: number; halfWidth: number; top: number; bottom: number } | null = null;
  /** Horizontal design units per millimetre in the plane under the lens. */
  duPerMm = 0;

  constructor(world: World, aspect: number, scene: SceneCamera, model?: FlyModelWithRig) {
    this.#world = world;
    this.#model = model;
    this.camera = new THREE.PerspectiveCamera(30, aspect, 0.5, 4000);
    this.#rig = new OrbitRig(this.camera, scene);
    this.#cameraman = new Cameraman(world, this.camera, scene);
    this.useScene(scene);
  }

  frameFor(width: number, height: number) {
    this.#screenWidth = width;
    this.#screenHeight = height;
    const rewind = this.framing.finish() && !this.wallpaper;
    if (rewind === this.#rewind) return;
    this.#rewind = rewind;
    if (rewind) this.#startLens();
    else this.#lensTime = 0;
  }

  layoutDepth(frame: Frame, trayTop: number, bench: boolean) {
    const { width, height } = frame.design;
    const rail = depthLayout(frame, trayTop, bench);
    const left = frame.safe.left + 8, right = rail.x - 8;
    // On a narrow phone lend the rail half its width. On the bench the
    // right two fifths are for the live anatomy or the eye maps.
    const x = bench ? width * 0.3 : Math.min(width / 2, (left + right) / 2 + Math.max(0, (width - height) / 4));
    this.#bench = bench;
    this.#depthRoom = {
      width, height, x, halfWidth: Math.max(1, Math.min(x - left, right - x)),
      top: frame.safe.top + 8, bottom: Math.min(height - frame.safe.bottom, trayTop) - 10,
    };
  }

  setDepth(depth: number, lens = Math.max(0, Math.min(1, depth - 3))) {
    if (!Number.isFinite(depth)) return;
    if (depth <= 3 && this.#focus.part < 0) this.#focus.reset();
    this.#lens = lens;
    this.#rig.setDepth(depth);
  }

  zoomAt(frame: Frame, x: number, y: number) {
    if (this.#model) this.#focus.pick(this.#model, this.camera, frame, x, y);
  }

  centreBrain() {
    this.#focus.centre();
  }

  get structure() { return this.#focus.bounds; }

  focusPart(part: number) {
    if (this.#model) this.#focus.select(this.#model, part);
  }

  zoomPart(factor: number) {
    return this.#focus.magnify(factor);
  }

  depthAfterZoom(depth: number, factor: number) {
    return this.#rig.depthAfterZoom(depth, factor);
  }

  get currentDistance() {
    return this.#rig.currentDistance;
  }

  get eyesFallback() {
    return this.#rig.eyesFallback;
  }

  /** The screen changed shape. */
  setAspect(aspect: number) {
    if (aspect === this.camera.aspect) return;
    this.camera.aspect = aspect;
    // The field of view follows it on the next update.
    this.camera.updateProjectionMatrix();
  }

  /** The place's own shots, for a place the fly has just been carried to: the camera starts afresh there. */
  useScene(scene: SceneCamera) {
    this.#focus.reset();
    this.#rig.useScene(scene);
    this.#cameraman.useScene(scene);
    this.#handing = null;
    this.#lensTime = 0;
    this.camera.far = scene.reach ?? 4000;
    this.camera.updateProjectionMatrix();
  }

  /** The named view the camera is at or nearest (the View tool shows it). */
  get view(): View {
    return this.#rig.view;
  }

  /** The player's yaw round the fly, pitch and distance (mm). */
  get yaw() {
    return this.#rig.yaw;
  }

  get pitch() {
    return this.#rig.pitch;
  }

  get reach() {
    return this.#rig.distance;
  }

  get wallpaperStyle(): WallpaperStyle {
    return this.#cameraman.style;
  }

  set wallpaperStyle(style: WallpaperStyle) {
    this.#cameraman.style = style;
  }

  /** How many times the screensaver has moved on to its next shot by itself. */
  get shotChanges() {
    return this.#cameraman.shotChanges;
  }

  /** The current Watch shot. */
  get shot(): Shot {
    return this.#cameraman.shot;
  }

  /** Takes the player's camera to one of the named views. */
  setView(view: View) {
    if (view !== this.#rig.view) this.#rig.setView(view);
  }

  /** Arriving somewhere: the whole place, then (endWhole) back to the player's own orbit. */
  showWhole() {
    this.#rig.showWhole();
  }

  endWhole() {
    this.#rig.endWhole();
  }

  /** Back to Follow's distance and pitch, at the same yaw. */
  home() {
    this.#rig.setView("follow");
  }

  /** Play's camera eases round the fly to look from `yaw` (0 is in front of a fly facing +z), as a player's turn would. */
  lookFrom(yaw: number) {
    this.#rig.lookFrom(yaw, LOOK_EASE);
  }

  turnBy(yaw: number, pitch: number) {
    this.#rig.turnBy(yaw, pitch);
  }

  get zoomFraction() {
    return this.#rig.zoomFraction;
  }

  zoomBy(factor: number) {
    // Past Inside a change of depth changes only the projection.
    if (this.#rig.depth) this.setDepth(this.depthAfterZoom(this.#rig.depth, factor));
    else this.#rig.zoomBy(factor);
  }

  /** Watch takes the camera, or moves on to its next shot. */
  startWallpaper() {
    const was = this.wallpaper;
    this.wallpaper = true;
    this.held = false;
    this.#cameraman.start();
    // The whole place cuts straight to its shot.
    if (!was && this.#started && this.#cameraman.style !== "whole") this.#handing = "cameraman";
  }

  /** The player has the camera again, from where the screensaver left it. */
  stopWallpaper() {
    if (!this.wallpaper) return;
    this.wallpaper = false;
    this.#handing = this.#started ? "rig" : null;
  }

  /** Camera gestures run in real time even when the subject is still. */
  update(body: FlyBody, dt: number, inside = false, flyDt = dt) {
    const cam = this.camera;
    if (this.pinned) {
      cam.position.copy(this.pinned.eye);
      cam.lookAt(this.pinned.target.x, this.pinned.target.y, this.pinned.target.z);
      if (this.pinned.fov && cam.fov !== this.pinned.fov) {
        cam.fov = this.pinned.fov;
        cam.updateProjectionMatrix();
      }
      cam.updateMatrixWorld();
      this.#frame(body, Infinity);
      return;
    }
    // Watch fills the screen. Carry the bench's framing and Inside's
    // wider lens along with the orbit when handing over in either direction.
    if (this.#handing && !this.#rewind) this.#startLens();
    if (this.wallpaper) {
      if (this.#handing === "cameraman") this.#cameraman.enter(body);
      this.#cameraman.update(body, dt);
    } else {
      if (this.#handing === "rig") this.#rig.enter(body);
      this.#rig.update(body, dt, this.#bench, this.#rewind, flyDt);
      // Ease out from behind nearby scenery on the way to Fly. Waiting
      // until the first sliver of glass would cut straight through a wall.
      if (inside) this.#clearInside(body, 1);
      else if (this.#rig.depth && this.currentDistance < 2 * FLY_DISTANCE) {
        this.#clearInside(body, 1 - THREE.MathUtils.smoothstep(this.currentDistance, FLY_DISTANCE, 2 * FLY_DISTANCE));
      }
    }
    this.#handing = null;
    this.#started = true;
    this.#frame(body, dt);
  }

  #frame(body: FlyBody, dt: number) {
    const cam = this.camera;
    const p = body.position;
    const eye = this.#flyEye.set(p.x, p.y + FLY_MIDDLE, p.z).applyMatrix4(cam.matrixWorldInverse);
    this.#rulerDepth = -eye.z;
    if (this.pinned || this.wallpaper) this.#projection(0, 0, 1, dt);
    else if (this.#rewind) this.#frameRewind(dt);
    else if (this.#rig.depth && this.#depthRoom) this.#frameDepth(dt);
    else this.#projection(0, 0, 1);
    if (!this.#depthRoom) return;
    this.duPerMm = this.#rulerDepth > cam.near ? this.#depthRoom.width * cam.projectionMatrix.elements[0] / (2 * this.#rulerDepth) : 0;
  }

  #frameDepth(dt: number) {
    const cam = this.camera;
    const { width, height, x, halfWidth, top, bottom } = this.#depthRoom!;
    // A fade keeps the orbit still. Its maps still need the top half of
    // the world whenever they aren't in the bench's separate right pane.
    const unfold = this.#rig.eyesFallback
      ? THREE.MathUtils.smoothstep(this.#rig.depth - BRAIN, 0, 1)
      : this.#rig.eyes;
    const eyes = this.#bench ? 0 : unfold;
    const h = Math.max(1, bottom - top);
    const distance = cam.position.distanceTo(this.#rig.focus);
    const focal = height / (2 * Math.tan(cam.fov * Math.PI / 360));
    // At macro range the foot nearest the camera projects much further
    // down than a foot directly under the body. Project its near tangent
    // and the top of the wings, allowing for an orbit up to overhead.
    const sin = cam.matrixWorld.elements[9], cos = cam.matrixWorld.elements[5];
    const d = Math.max(NEAREST, Math.min(INSIDE_DISTANCE, distance));
    const high = FLY_HEIGHT - FLY_MIDDLE;
    const down = d * (FLY_MIDDLE * cos + footRadius * sin) / (d + FLY_MIDDLE * sin - footRadius * cos);
    const up = d * (high * cos + footRadius * sin) / (d - high * sin + footRadius * cos);
    const side = footRadius / Math.sqrt(1 - (footRadius / d) ** 2);
    // Lend the feet a little more of the frame. Ease the widening over the
    // zoom so the last part of the peel still brings the fly closer.
    const lift = 0.35 * (down - up);
    const fit = Math.min(halfWidth / side, h / (2 * Math.max(down - lift, up + lift)));
    // A wall can push the eye in. Keep the zoom under the player's thumb
    // even when the eye can travel no further.
    const orbit = Math.max(distance, this.currentDistance);
    const magnification = Math.min(focal / orbit, fit * Math.sqrt(INSIDE_DISTANCE / orbit));
    const belowMaps = Math.min(h * 0.31 / down, h * 0.17 / up);
    const size = magnification + (Math.min(magnification, belowMaps) - magnification) * eyes;
    // In portrait the Inside detent and its name sit just below the legs.
    const raise = width < height ? Math.min(20, Math.max(0, h / 2 - (up + lift) * size)) : 0;
    const y = top + h * (0.5 + 0.18 * eyes) - (1 - eyes) * (lift * size + raise);
    const zoom = size * distance / focal;
    // Come back to the whole fly before the eye maps leave its face.
    const lens = this.#lens * (1 - unfold);
    if (lens <= 0 || this.#rig.depth <= 3) {
      this.#projection(2 * x / width - 1, 1 - 2 * y / height, zoom, dt);
      return;
    }
    const at = this.#model ? this.#focus.inCamera(this.#model, cam, dt, Math.min(2 * halfWidth, h), size, distance) : this.#flyEye;
    const limit = this.#focus.zoom;
    const magnify = limit ** lens;
    // At Inside leave the whole fly in place. At Focus the chosen tissue
    // lands in the centre. In between it glides there in a line.
    const pan = Math.abs(limit - 1) < 1e-5 ? lens : (magnify - 1) / (limit - 1);
    const shift = pan * limit * size * distance / Math.max(cam.near, -at.z);
    const cx = x - at.x * shift;
    const cy = y + (top + h / 2 - y) * pan + at.y * shift;
    if (this.#model) this.#rulerDepth += (this.#focus.depth - this.#rulerDepth) * pan;
    this.#projection(2 * cx / width - 1, 1 - 2 * cy / height, zoom * magnify, dt);
  }

  #frameRewind(dt: number) {
    const cam = this.camera;
    const eye = this.#flyEye;
    const depth = -eye.z;
    if (depth <= cam.near) {
      this.#projection(0, 0, 1);
      return;
    }
    const free = this.framing.window;
    const width = this.#screenWidth, height = this.#screenHeight;
    const span = Math.min(free.w, free.h);
    const scale = 1 / (Math.tan(cam.fov * Math.PI / 360) * depth);
    const pixels = height * scale / 2;
    // Fit the tangent of the wing sweep. A wall can push the camera
    // so close that the widest visible slice is on the near plane.
    const tangent = Math.max(cam.near, depth - WING_REACH ** 2 / depth);
    const radius = Math.sqrt(WING_REACH ** 2 - (depth - tangent) ** 2);
    const fit = span * tangent / (2 * radius * depth * pixels);
    const preferred = Math.max(32, Math.min(95, span * 0.37));
    const zoom = Math.min(fit, Math.max(1, preferred / (FLY_LENGTH * pixels)));
    const x = (2 * free.x + free.w) / width - 1;
    const y = 1 - (2 * free.y + free.h) / height;
    this.#projection(x, y, zoom, dt, scale);
  }

  #startLens() {
    const from = this.#lensFrom;
    const projection = this.camera.projectionMatrix.elements;
    this.#lensTime = this.#rewind ? REWIND_EASE : LOOK_EASE;
    from.x = -projection[8];
    from.y = -projection[9];
    from.scale = projection[5];
    if (this.#rewind) {
      // Keep the fly's last screen position and size. When the Fader is
      // still moving from Place, its depth can change severalfold during
      // the opening move. Zooming about the lens would fling it out of shot.
      const eye = this.#flyEye;
      if (-eye.z <= this.camera.near) {
        this.#lensTime = 0;
        return;
      }
      from.x += eye.x * projection[0] / -eye.z;
      from.y += eye.y * projection[5] / -eye.z;
      from.scale /= -eye.z;
    }
  }

  #projection(x: number, y: number, zoom: number, dt = Infinity, flyScale = 0) {
    const cam = this.camera;
    if (dt < this.#lensTime && !uiPreferences.reduceMotion) {
      this.#lensTime -= dt;
      const keep = (this.#lensTime / (flyScale ? REWIND_EASE : LOOK_EASE)) ** 3;
      const from = this.#lensFrom;
      const scale = flyScale || cam.projectionMatrix.elements[5] / cam.zoom;
      x += (from.x - x) * keep;
      y += (from.y - y) * keep;
      zoom *= (from.scale / (scale * zoom)) ** keep;
    } else this.#lensTime = 0;
    if (flyScale) {
      x -= this.#flyEye.x * flyScale * zoom / cam.aspect;
      y -= this.#flyEye.y * flyScale * zoom;
    }
    if (x === 0 && y === 0 && zoom === 1) {
      if (cam.view?.enabled || cam.zoom !== 1) {
        cam.zoom = 1;
        cam.clearViewOffset();
      }
      return;
    }
    // Three keeps the inverse projection in sync for the hand's raycasts.
    const aspect = cam.aspect;
    const view = cam.view;
    const offsetX = -x * aspect / 2, offsetY = y / 2;
    if (view?.enabled && view.fullWidth === aspect && view.offsetX === offsetX && view.offsetY === offsetY && cam.zoom === zoom) return;
    cam.zoom = zoom;
    cam.setViewOffset(aspect, 1, offsetX, offsetY, aspect, 1);
  }

  #clearInside(body: FlyBody, weight: number) {
    const cam = this.camera, world = this.#world, eye = cam.position;
    const p = body.position;
    const focus = this.#rig.depth ? this.#rig.focus : this.#sight.set(p.x, p.y + FLY_MIDDLE, p.z);
    const ray = this.#direction.copy(eye).sub(focus);
    const reach = ray.length();
    if (reach < 1e-6) return;
    ray.divideScalar(reach);
    // At macro distances a wall just in front of the near plane can fill the frame.
    const clearance = 1.1;
    let moved = false;
    let s = world.surface(eye.x, eye.z, this.#under, eye.y);
    // A low step under the eye can hide the fly's legs even when the ray
    // to its middle passes over it. Keep the same clearance at the step's
    // leading edge, pitching up on the player's orbit before testing walls.
    const step = s.y + FLY_MIDDLE - focus.y;
    if (s.solid >= 0 && step > 0 && step <= STEP_UP) {
      const ledge = world.solids[s.solid];
      const span = ledge.top.kind === "flat" && prismSpan(ledge.footprint, focus.x, focus.z, ray.x, ray.z, this.#span);
      // Straddling the edge, don't tip all the way overhead. Let the
      // correction die away as the focus follows the fly up the step.
      const rise = (s.y + clearance - focus.y) * Math.min(1, step / FLY_MIDDLE);
      const slope = span ? rise / Math.max(clearance, Math.abs(span[0])) : ray.y;
      if (slope > ray.y) {
        ray.y += (slope - ray.y) * weight;
        eye.copy(focus).addScaledVector(ray.normalize(), reach);
        moved = true;
      }
    }
    const hit = world.raycast(focus, ray, this.#hit, reach + clearance);
    // Pulling in for that last sliver of the step would enter the fly.
    if (hit && (!moved || hit.solid !== s.solid)) {
      const normal = hit.normal;
      const clearanceAlongRay = clearance / Math.max(0.28, -(ray.x * normal.x + ray.y * normal.y + ray.z * normal.z));
      const free = Math.max(hit.t * 0.5, hit.t - clearanceAlongRay);
      if (free < reach) {
        eye.addScaledVector(ray, (free - reach) * weight);
        moved = true;
      }
    }
    if (moved) s = world.surface(eye.x, eye.z, this.#under, eye.y);
    const y = s.underside - s.y < 2 * clearance ? (s.y + s.underside) / 2
      : Math.max(s.y + clearance, Math.min(s.underside - clearance, eye.y));
    if (!moved && y === eye.y) return;
    eye.y += (y - eye.y) * weight;
    cam.lookAt(focus);
    cam.updateMatrixWorld();
  }
}
