// The camera, and who has it. In play it is the player's: a plain orbit round
// the fly that moves only when they move it (orbit.ts). Behind the loading
// screen and the title, and in the screensaver, it moves itself, filming the
// fly as a patient nature cameraman would (cameraman.ts). Each takes the
// camera from wherever the other left it and eases on from there, so going
// into play and out of it is one smooth move, never a cut.

import * as THREE from "three";
import { FLY_LENGTH } from "@fly/body";
import type { FlyBody } from "@fly/body";
import { uiPreferences } from "@fly/ui";
import { BALL_RADIUS, createSurface } from "@fly/world";
import type { RayHit, Vec3, World } from "@fly/world";
import { Framing } from "./framing.ts";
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
  readonly room = { across: -0.56, low: 0.1, lower: 0, wider: 1 };
  readonly framing = new Framing();
  #screenWidth = 1;
  #screenHeight = 1;
  #covered = false;
  #frameWeight = 0;
  #frameX = 0;
  #frameY = 0;
  #frameZoom = 1;
  readonly #flyEye = new THREE.Vector3();
  readonly #shotPoint = new THREE.Vector3();
  readonly #approach = new THREE.Vector3();
  readonly #actionBounds = { left: 0, right: 0, bottom: 0, top: 0 };
  #lessonMark: Vec3 | null = null;
  #ballNear: Vec3 | null = null;
  #lessonPull = 0;
  #diveWeight = 0;
  #diveYaw = 0;
  readonly #world: World;
  readonly #sight = new THREE.Vector3();
  readonly #direction = new THREE.Vector3();
  readonly #under = createSurface();
  readonly #hit: RayHit = { point: { x: 0, y: 0, z: 0 }, normal: { x: 0, y: 0, z: 0 }, solid: -1, t: 0 };
  readonly #rig: OrbitRig;
  readonly #cameraman: Cameraman;
  /** Who takes the camera from the other on the next frame, if anyone. */
  #handing: "rig" | "cameraman" | null = null;
  #started = false;
  #keepOrbit = false;

  constructor(world: World, aspect: number, scene: SceneCamera) {
    this.#world = world;
    this.camera = new THREE.PerspectiveCamera(30, aspect, 0.5, 4000);
    this.#rig = new OrbitRig(this.camera, scene);
    this.#cameraman = new Cameraman(world, this.camera, scene, this.room);
    this.useScene(scene);
  }

  frameFor(width: number, height: number) {
    this.#screenWidth = width;
    this.#screenHeight = height;
    this.#covered = this.framing.finish();
  }

  /** The last part of the ball's dive is framed with the fly. Its distant start would make the fly too small to see. */
  frameLesson(mark: Vec3 | null, ball: { from: Vec3; via: Vec3 } | null) {
    this.#lessonMark = mark;
    this.#ballNear = ball?.via ?? null;
    if (ball) this.#approach.copy(ball.via).lerp(this.#shotPoint.copy(ball.from), 0.12);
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

  keepBuildNear(at: THREE.Vector3Like) {
    this.#rig.keepBuildNear(at);
  }

  recentreBuild(at: THREE.Vector3Like) {
    this.#rig.recentreBuild(at);
  }

  leaveBuild() {
    this.#rig.leaveBuild();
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
    this.#rig.zoomBy(factor);
  }

  /** The screensaver (or the title) takes the camera, or moves on to its next shot. */
  startWallpaper(keepOrbit = false) {
    this.#keepOrbit = keepOrbit;
    const was = this.wallpaper;
    this.wallpaper = true;
    this.held = false;
    this.#cameraman.start();
    // The whole place cuts straight to its shot.
    if (!was && this.#started && (this.title || this.#cameraman.style !== "whole")) this.#handing = "cameraman";
  }

  /** The player has the camera again, from where the screensaver left it. */
  stopWallpaper() {
    if (!this.wallpaper) return;
    this.wallpaper = false;
    this.#handing = this.#started ? "rig" : null;
  }

  /** Moves the camera on by `dt` seconds. */
  update(body: FlyBody, dt: number, inside = false) {
    const cam = this.camera;
    if (this.pinned) {
      this.#projection(0, 0, 1);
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
      if (this.#handing === "rig") this.#rig.enter(body, this.#keepOrbit);
      this.#rig.update(body, dt, this.room.lower, this.room.wider);
      if (this.#ballNear || this.#diveWeight > 0) this.#frameDive(body, dt);
      else if (inside) this.#clearInside(body);
    }
    this.#handing = null;
    this.#started = true;
    this.#frameFly(body, dt);
  }

  /** Keep the approaching ball on the far side of the fly so it cannot fill the view in front of it. */
  #frameDive(body: FlyBody, dt: number) {
    const ball = this.#ballNear;
    const cam = this.camera, eye = cam.position, p = body.position;
    const x = eye.x - p.x, y = eye.y - p.y, z = eye.z - p.z;
    const yaw = Math.atan2(x, z);
    if (ball && this.#diveWeight === 0) {
      const bx = p.x - ball.x, bz = p.z - ball.z;
      const side = x * bz - z * bx < 0 ? -1 : 1;
      this.#diveYaw = Math.atan2(bx, bz) + side * 0.65;
    }
    const target = ball ? 1 : 0;
    const step = uiPreferences.reduceMotion ? 1 : Math.min(1, dt / (ball ? 0.14 : 0.5));
    const weight = this.#diveWeight = THREE.MathUtils.clamp(this.#diveWeight + (target ? step : -step), 0, 1);
    if (!weight) return;
    const turn = this.#diveYaw - yaw;
    const around = yaw + Math.atan2(Math.sin(turn), Math.cos(turn)) * weight;
    const across = THREE.MathUtils.lerp(Math.hypot(x, z), 78, weight);
    eye.set(p.x + Math.sin(around) * across, p.y + THREE.MathUtils.lerp(y, 60, weight), p.z + Math.cos(around) * across);
    this.#clearInside(body);
  }

  #frameFly(body: FlyBody, dt: number) {
    const covered = this.#covered;
    if (!covered && this.#frameWeight === 0 && this.#lessonPull === 0) return;
    const step = uiPreferences.reduceMotion ? 1 : 1 - Math.exp(-dt / 0.16);
    const weight = covered ? 1 : 0;
    this.#frameWeight += (weight - this.#frameWeight) * step;
    if (Math.abs(weight - this.#frameWeight) < 0.001) this.#frameWeight = weight;
    const cam = this.camera;
    const p = body.position;
    const mark = covered ? this.#lessonMark : null;
    const ball = covered ? this.#ballNear : null;
    const action = mark !== null || ball !== null;
    const eye = this.#flyEye.set(p.x, p.y + 0.3 * FLY_LENGTH, p.z).applyMatrix4(cam.matrixWorldInverse);
    // Pull back before fitting a subject that would straddle the near plane. The player's orbit is still where they left it.
    if (action || this.#lessonPull > 0) {
      let pull = 0;
      if (mark) pull = Math.max(pull, this.#shotPoint.copy(mark).applyMatrix4(cam.matrixWorldInverse).z + 4);
      if (ball) pull = Math.max(pull, Math.max(
        this.#shotPoint.copy(ball).applyMatrix4(cam.matrixWorldInverse).z,
        this.#shotPoint.copy(this.#approach).applyMatrix4(cam.matrixWorldInverse).z) + BALL_RADIUS + 20);
      this.#lessonPull = Math.max(pull, this.#lessonPull * (1 - step));
      if (this.#lessonPull > 0.01) {
        cam.translateZ(this.#lessonPull);
        cam.updateMatrixWorld();
        eye.z -= this.#lessonPull;
      } else this.#lessonPull = 0;
    }
    let zoom = 1, x = 0, y = 0;
    const bounds = this.#actionBounds;
    if (covered && -eye.z > cam.near) {
      const free = this.framing.window;
      const width = this.#screenWidth, height = this.#screenHeight;
      const pixels = height / (2 * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * -eye.z);
      const size = FLY_LENGTH * pixels;
      const span = Math.min(free.w, free.h);
      const stationary = this.wallpaper && uiPreferences.reduceMotion;
      const preferred = Math.max(32, Math.min(stationary ? 40 : 95, span * 0.37));
      const building = this.#rig.building;
      // In Build, the same optical boost at each distance keeps manual zoom effective.
      // Cap the fly's size for tight spaces, with room for wings.
      const fit = span * 0.62 / size;
      const flyX = eye.x * pixels;
      const flyY = eye.y * pixels;
      // Leave room for placing pieces around the pivot on a narrow screen.
      const boost = Math.max(1, Math.min(1.8, free.w * 0.08 / size));
      // Pull out when the fly and the grid anchor need to fit side by side.
      zoom = building
        ? Math.min(boost, fit, free.w * 0.54 / (Math.abs(flyX) + size), free.h * 0.5 / (Math.abs(flyY) + size))
        : Math.min(16, fit, Math.max(1, preferred / size));
      let centerX = flyX, centerY = flyY;
      if (action) {
        bounds.left = bounds.right = flyX;
        bounds.bottom = bounds.top = flyY;
        const factor = pixels * -eye.z;
        this.#include(eye, FLY_LENGTH * 0.65, factor);
        if (mark) this.#include(this.#shotPoint.copy(mark).applyMatrix4(cam.matrixWorldInverse), 1.6, factor);
        if (ball) {
          this.#include(this.#shotPoint.copy(ball).applyMatrix4(cam.matrixWorldInverse), BALL_RADIUS, factor);
          this.#include(this.#shotPoint.copy(this.#approach).applyMatrix4(cam.matrixWorldInverse), BALL_RADIUS, factor);
        }
        zoom = Math.min(zoom, free.w / (bounds.right - bounds.left), free.h / (bounds.top - bounds.bottom));
        centerX = (bounds.left + bounds.right) / 2;
        centerY = (bounds.bottom + bounds.top) / 2;
      }
      const cx = (2 * free.x + free.w) / width - 1;
      const cy = 1 - (2 * free.y + free.h) / height;
      if (stationary && this.#frameWeight === 1) {
        const actualX = flyX * this.#frameZoom + this.#frameX * width / 2;
        const actualY = flyY * this.#frameZoom + this.#frameY * height / 2;
        const radius = size * this.#frameZoom * 0.6;
        // Keep the stationary menu shot still while its subject can roam in the open space.
        if (Math.abs(actualX - cx * width / 2) + radius < free.w / 2 &&
            Math.abs(actualY - cy * height / 2) + radius < free.h / 2 &&
            this.#frameZoom >= zoom * 0.8) return;
      }
      // Keep nearby cells steady as the fly strolls through the work area.
      const slackX = building ? Math.min(free.w * 0.2, (free.w - size * zoom) / 2) : 0;
      const slackY = building ? Math.min(free.h * 0.2, (free.h - size * zoom) / 2) : 0;
      x = cx - 2 * (centerX * zoom - THREE.MathUtils.clamp(centerX * zoom, -slackX, slackX)) / width;
      y = cy - 2 * (centerY * zoom - THREE.MathUtils.clamp(centerY * zoom, -slackY, slackY)) / height;
    }
    this.#frameX += (x - this.#frameX) * step;
    this.#frameY += (y - this.#frameY) * step;
    this.#frameZoom *= Math.pow(zoom / this.#frameZoom, step);
    if (action && -eye.z > cam.near) {
      // An abrupt takeoff or turn can outrun the ease. Only correct the axes that would clip.
      const free = this.framing.window;
      const w = this.#screenWidth, h = this.#screenHeight;
      const k = this.#frameZoom = Math.min(this.#frameZoom, free.w / (bounds.right - bounds.left), free.h / (bounds.top - bounds.bottom));
      this.#frameX = THREE.MathUtils.clamp(this.#frameX, 2 * (free.x - bounds.left * k) / w - 1,
        2 * (free.x + free.w - bounds.right * k) / w - 1);
      this.#frameY = THREE.MathUtils.clamp(this.#frameY, 1 - 2 * (free.y + free.h + bounds.bottom * k) / h,
        1 - 2 * (free.y + bounds.top * k) / h);
    }
    if (this.#frameWeight === 0) {
      this.#frameX = this.#frameY = 0;
      this.#frameZoom = 1;
    }
    this.#projection(this.#frameX, this.#frameY, this.#frameZoom);
  }

  /** Conservative projected bounds for a sphere in camera space, in design pixels relative to the center. */
  #include(p: THREE.Vector3, radius: number, factor: number) {
    const depth = Math.max(this.camera.near + radius, -p.z);
    const x = p.x * factor / depth, y = p.y * factor / depth;
    const spread = radius / (depth - radius);
    const dx = (factor + Math.abs(x)) * spread, dy = (factor + Math.abs(y)) * spread;
    const bounds = this.#actionBounds;
    bounds.left = Math.min(bounds.left, x - dx);
    bounds.right = Math.max(bounds.right, x + dx);
    bounds.bottom = Math.min(bounds.bottom, y - dy);
    bounds.top = Math.max(bounds.top, y + dy);
  }

  #projection(x: number, y: number, zoom: number) {
    const cam = this.camera;
    if (x === 0 && y === 0 && zoom === 1) {
      if (cam.view?.enabled || cam.zoom !== 1) {
        cam.zoom = 1;
        cam.clearViewOffset();
      }
      return;
    }
    cam.zoom = zoom;
    // Three keeps the inverse projection in sync for the hand's raycasts.
    const aspect = cam.aspect;
    cam.setViewOffset(aspect, 1, -x * aspect / 2, y / 2, aspect, 1);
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
