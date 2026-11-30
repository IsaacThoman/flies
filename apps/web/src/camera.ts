// The camera, and who has it. In play it is the player's: a plain orbit round
// the fly that moves only when they move it (orbit.ts). Behind the loading
// screen and the title, and in the screensaver, it moves itself, filming the
// fly as a patient nature cameraman would (cameraman.ts). Each takes the
// camera from wherever the other left it and eases on from there, so going
// into play and out of it is one smooth move, never a cut.

import * as THREE from "three";
import { FLY_LENGTH } from "@fly/body";
import type { FlyBody } from "@fly/body";
import { createSurface } from "@fly/world";
import type { RayHit, World } from "@fly/world";
import type { SceneCamera } from "./places/types.ts";
import { Cameraman } from "./cameraman.ts";
import type { Shot, WallpaperStyle } from "./cameraman.ts";
import { OrbitRig } from "./orbit.ts";
import type { View } from "./orbit.ts";

export { FOLLOW, WALLPAPER } from "./cameraman.ts";
export type { Shot, WallpaperStyle } from "./cameraman.ts";
export { BUILD_VIEW, NEAREST, PITCH, PLAY_FOV, PRESETS, VIEWS, VIEW_NAMES } from "./orbit.ts";
export type { View } from "./orbit.ts";

/** How quickly (the time constant, s) Play's camera eases round when the game turns it for the player. */
const LOOK_EASE = 0.45;

export class CameraDirector {
  readonly camera: THREE.PerspectiveCamera;
  /** The screensaver (and behind the title, which is the screensaver's camera with the title's own shot) has the camera, not the player. */
  wallpaper = false;
  /** A finger, a button, a key or a stick is on the camera: the screensaver stays away. */
  held = false;
  /** Pins the camera (for screenshots and art): eye and target, or null to let it move. */
  pinned: { eye: THREE.Vector3Like; target: THREE.Vector3Like; fov?: number } | null = null;
  /**
   * Where the screens leave room for the fly, from their layout: in the
   * title's shot, its place across and down the picture (as a Shot's
   * `across` and `low`); playing, how much lower than the middle, and how
   * much wider the field of view (the tangent of half of it, over 1).
   */
  readonly room = { across: -0.56, low: 0.1, lower: 0, wider: 1, offsetSettle: undefined as number | undefined };
  readonly #world: World;
  readonly #sight = new THREE.Vector3();
  readonly #direction = new THREE.Vector3();
  readonly #under = createSurface();
  readonly #hit: RayHit = { point: { x: 0, y: 0, z: 0 }, normal: { x: 0, y: 0, z: 0 }, solid: -1, t: 0 };
  #side = 0;
  #low = 0;
  #wider = 1;
  readonly #rig: OrbitRig;
  readonly #cameraman: Cameraman;
  /** Who takes the camera from the other on the next frame, if anyone. */
  #handing: "rig" | "cameraman" | null = null;
  #started = false;

  constructor(world: World, aspect: number, scene: SceneCamera) {
    this.#world = world;
    this.camera = new THREE.PerspectiveCamera(30, aspect, 0.5, 4000);
    this.#rig = new OrbitRig(this.camera, scene);
    this.#cameraman = new Cameraman(world, this.camera, scene, this.room);
    this.useScene(scene);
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
    this.#rig.useScene(scene);
    this.#cameraman.useScene(scene);
    this.#handing = null;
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

  get title() {
    return this.#cameraman.title;
  }

  set title(title: boolean) {
    this.#cameraman.title = title;
  }

  /** The launch's shots: the whole place (the first launch's opening), then the fly, near; null for the others. From one to the next the camera eases, never cuts. */
  get launch() {
    return this.#cameraman.launch;
  }

  set launch(shot: "wide" | "near" | null) {
    this.#cameraman.launch = shot;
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

  /** The screensaver's (or the title's) shot. */
  get shot(): Shot {
    return this.#cameraman.shot;
  }

  /** Takes the player's camera to one of the named views. */
  setView(view: View) {
    if (view !== this.#rig.view) this.#rig.setView(view);
  }

  /** Gives Build a turnable three-quarter view. Leaving eases back to the player's orbit. */
  enterBuild(at?: Readonly<THREE.Vector3Like>) {
    this.#rig.enterBuild(at);
  }

  leaveBuild() {
    this.#rig.leaveBuild();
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
    this.#rig.zoomBy(factor);
  }

  /** The screensaver (or the title) takes the camera, or moves on to its next shot. */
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

  /** Moves the camera on by `dt` seconds. */
  update(body: FlyBody, dt: number, inside = false, side = 0, low = 0, wider = 1) {
    const cam = this.camera;
    if (this.pinned) {
      cam.position.copy(this.pinned.eye);
      cam.lookAt(this.pinned.target.x, this.pinned.target.y, this.pinned.target.z);
      if (this.pinned.fov && cam.fov !== this.pinned.fov) {
        cam.fov = this.pinned.fov;
        cam.updateProjectionMatrix();
      }
      cam.updateMatrixWorld();
      return;
    }
    if (this.wallpaper) {
      if (this.#handing === "cameraman") this.#cameraman.enter(body);
      this.#cameraman.update(body, dt);
    } else {
      if (this.#handing === "rig") this.#rig.enter(body);
      const sideways = side - this.#side, vertical = low - this.#low, scale = wider - this.#wider;
      if (Math.abs(sideways) + Math.abs(vertical) + Math.abs(scale) > 0.001) {
        const ease = 1 - Math.exp(-dt / LOOK_EASE);
        this.#side += sideways * ease;
        this.#low += vertical * ease;
        this.#wider += scale * ease;
      } else {
        this.#side = side;
        this.#low = low;
        this.#wider = wider;
      }
      this.#rig.update(body, dt, this.room.lower + this.#low, this.room.wider * this.#wider, this.#side);
      if (inside) this.#clearInside(body);
    }
    this.#handing = null;
    this.#started = true;
  }

  #clearInside(body: FlyBody) {
    const cam = this.camera, world = this.#world, eye = cam.position;
    const p = body.position;
    const focus = this.#sight.set(p.x, p.y + 0.3 * FLY_LENGTH, p.z);
    const ray = this.#direction.copy(eye).sub(focus);
    const reach = ray.length();
    if (reach < 1e-6) return;
    ray.divideScalar(reach);
    // At macro distances a wall just in front of the near plane can fill the frame.
    const clearance = 1.1;
    const hit = world.raycast(focus, ray, this.#hit, reach + clearance);
    if (hit) {
      const normal = hit.normal;
      const clearanceAlongRay = clearance / Math.max(0.28, -(ray.x * normal.x + ray.y * normal.y + ray.z * normal.z));
      const free = Math.max(hit.t * 0.5, hit.t - clearanceAlongRay);
      if (free < reach) eye.copy(focus).addScaledVector(ray, free);
    }
    const s = world.surface(eye.x, eye.z, this.#under, eye.y);
    eye.y = s.underside - s.y < 2 * clearance ? (s.y + s.underside) / 2
      : Math.max(s.y + clearance, Math.min(s.underside - clearance, eye.y));
    cam.lookAt(focus);
    cam.updateMatrixWorld();
  }
}
