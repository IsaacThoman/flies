// How the hands look: the target on the table, food falling and lying where it fell, the beach
// ball, the feather and puffs of air. Each kind of thing is one instanced
// draw, and nothing is drawn that isn't there.

import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { Placed } from "@fly/body";
import { uiPreferences } from "@fly/ui";
import { BALL_RADIUS, FOODS, MAX_DROPPED, createSurface, isDropped, isScentDrop } from "@fly/world";
import type { Food, FoodKind, Pantry, ScentDropKind, World } from "@fly/world";
import { canvas2d, canvasTexture, paint, random } from "../scene/build.ts";
import { ContactMarks, bouncingCrystals, crystalMaterial } from "./contact.ts";
import { Feather, featherTexture } from "./feather.ts";
import { PUFF_SPEED } from "./hands.ts";
import type { Hands } from "./hands.ts";

type FoodMesh = Exclude<FoodKind, ScentDropKind> | "scent";
const KINDS: readonly FoodMesh[] = [...(Object.keys(FOODS) as FoodKind[]).filter((kind) => !isScentDrop(kind)), "scent"];
const SCENT_TINTS: Record<ScentDropKind, THREE.Color> = {
  "scent-banana": new THREE.Color("#ffc64a"),
  "scent-fruit": new THREE.Color("#f25caf"),
  "scent-vinegar": new THREE.Color("#60d9ff"),
  "scent-fly-food": new THREE.Color("#83de67"),
  "scent-soda": new THREE.Color("#b693ff"),
};
const MAX_FOOD = 8;
const PUFFS = 12;
/** How far (a share of its size) a use presses the ring in, and a held tool keeps it in. */
const PRESS_IN = 0.22;
const HOLD_IN = 0.1;

/** A small ring, light against dark, for a deliberately placed target. */
function targetTexture() {
  const { canvas, g } = canvas2d(128, 128);
  g.beginPath();
  g.arc(64, 64, 32, 0, Math.PI * 2);
  g.lineWidth = 9;
  g.strokeStyle = "rgba(30, 29, 26, 0.8)";
  g.stroke();
  g.lineWidth = 4;
  g.strokeStyle = "#f7f4ec";
  g.stroke();
  return canvasTexture(canvas);
}

function shadowTexture() {
  const { canvas, g } = canvas2d(64, 64);
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, "rgba(20, 30, 50, 0.75)");
  grad.addColorStop(0.55, "rgba(20, 30, 50, 0.45)");
  grad.addColorStop(1, "rgba(20, 30, 50, 0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return canvasTexture(canvas);
}

/** Light catches the leading edge of a gust. Let its tail disappear
 * instead of stamping another copy of the tray icon into the world. */
function puffTexture() {
  const { canvas, g } = canvas2d(128, 64);
  const edge = g.createLinearGradient(0, 0, 126, 0);
  edge.addColorStop(0, "rgba(33,84,122,0)");
  // The blue edge must survive minification on the pale bench, even at
  // the TV's 480-line world resolution. A narrow white core reads at dusk.
  edge.addColorStop(0.3, "rgba(28,67,98,0.42)");
  edge.addColorStop(0.68, "rgba(28,67,98,0.93)");
  edge.addColorStop(1, "rgba(33,84,122,0)");
  const light = g.createLinearGradient(0, 0, 126, 0);
  light.addColorStop(0, "rgba(234,249,255,0)");
  light.addColorStop(0.72, "rgba(251,254,255,0.96)");
  light.addColorStop(1, "rgba(234,249,255,0)");
  g.lineCap = "round";
  g.beginPath();
  g.moveTo(0, 33);
  g.bezierCurveTo(32, 19, 62, 40, 92, 28);
  g.bezierCurveTo(113, 19, 100, 7, 93, 14);
  g.moveTo(20, 44);
  g.bezierCurveTo(60, 35, 84, 57, 127, 31);
  g.lineWidth = 9;
  g.strokeStyle = edge;
  g.stroke();
  g.lineWidth = 4;
  g.strokeStyle = light;
  g.stroke();
  return canvasTexture(canvas);
}

/** The textures every hand draws with, made the first time one is wanted: another player's hand at a table draws with the same ones. */
let textures: { target: THREE.Texture; feather: THREE.Texture; shadow: THREE.Texture; puff: THREE.Texture } | null = null;

function sharedTextures() {
  return (textures ??= { target: targetTexture(), feather: featherTexture(), shadow: shadowTexture(), puff: puffTexture() });
}

/** Loose crystals on the same circular patch the tarsi and labellum taste. */
function sugarCrystals(r: number, soaked: boolean) {
  const rnd = random(53);
  const parts: THREE.BufferGeometry[] = [];
  const count = 20;
  for (let i = 0; i < count; i++) {
    const a = i * 2.399963;
    const size = r * rnd.range(0.09, 0.22);
    const d = Math.sqrt(i / (count - 1)) * (r - size);
    const lift = size * rnd.range(0.62, 0.88);
    const crystal = new THREE.DodecahedronGeometry(1, 0)
      .rotateY(rnd.range(0, Math.PI))
      .scale(size, lift, size)
      .translate(d * Math.cos(a), lift * 0.44, d * Math.sin(a));
    const shade = rnd.range(0.85, 1);
    const grain = paint(crystal, (p, n) => {
      const colour = soaked && p.y < 0.08 ? "#9d633b" : soaked ? "#efd0a4" : "#f7eddb";
      return new THREE.Color(colour).multiplyScalar(shade * (0.82 + Math.max(0, n.y) * 0.18));
    });
    grain.setAttribute("aGrain", new THREE.BufferAttribute(new Float32Array(grain.attributes.position.count).fill((0.22 - size / r) / 0.13), 1));
    parts.push(grain);
  }
  const geometry = mergeGeometries(parts)!;
  for (const part of parts) part.dispose();
  return geometry;
}

function foodGeometry(kind: FoodMesh) {
  if (kind === "scent") {
    const r = FOODS["scent-banana"].r * 0.76;
    return paint(new THREE.IcosahedronGeometry(r, 1).scale(1, 0.88, 1).translate(0, r * 0.84, 0), (p) => p.y > r * 1.35 ? "#ffffff" : "#a9b7ce");
  }
  const r = FOODS[kind].r;
  switch (kind) {
    case "sugar":
    case "laced":
      return sugarCrystals(r, kind === "laced");
    case "honey":
      return paint(new THREE.SphereGeometry(r, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.38, 1), (p) => (p.y > r * 0.3 ? "#ffc23a" : "#f08a00"));
    case "berry": {
      const geometry = new THREE.IcosahedronGeometry(r * 0.7, 2);
      const pos = geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const k = 1 + 0.12 * Math.sin(pos.getX(i) * 9) * Math.sin(pos.getY(i) * 9) * Math.sin(pos.getZ(i) * 9);
        pos.setXYZ(i, pos.getX(i) * k, pos.getY(i) * k * 0.7 + r * 0.45, pos.getZ(i) * k);
      }
      return paint(geometry, (p) => (Math.sin(p.x * 14) * Math.sin(p.z * 14) > 0.3 ? "#ff5f8f" : "#e0144e"));
    }
    case "water":
      return paint(new THREE.SphereGeometry(r, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.5, 1), "#e8f8ff");
    case "coffee":
      // A drop of black coffee: dark, with a little crema-brown where it is thin at its edge.
      return paint(new THREE.SphereGeometry(r, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.42, 1), (p) => (p.y > r * 0.12 ? "#2a1408" : "#6b3c1c"));
    case "jam":
      return paint(new THREE.SphereGeometry(r, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.46, 0.8), (p) => {
        if (Math.sin(p.x * 12) * Math.sin(p.z * 9) > 0.55) return "#dc5379";
        return p.y > r * 0.18 ? "#982447" : "#65112d";
      });
    case "banana":
      return paint(new THREE.SphereGeometry(r * 0.9, 16, 10).scale(1, 0.34, 0.79).rotateZ(-0.16).translate(0, r * 0.35, 0), (p) => {
        if (p.y < r * 0.28) return "#d49b44";
        return Math.hypot(p.x, p.z) < r * 0.31 ? "#d7b97d" : "#fff1b7";
      });
  }
}

export class HandsView {
  readonly group = new THREE.Group();
  #ring: THREE.Mesh;
  #marks = new ContactMarks();
  #crystals: Partial<Record<FoodMesh, ReturnType<typeof bouncingCrystals>>> = {};
  /** Seconds since the hand last did something (pressed in) or was refused (shaken), and how far a held tool holds it in. */
  #pressAge = 9;
  #shakeAge = 9;
  #held = false;
  #hold = 0;
  #foods = new Map<FoodMesh, THREE.InstancedMesh>();
  #ball: THREE.Mesh;
  #ballShadow: THREE.Mesh;
  #feather: Feather;
  #puffs: THREE.InstancedMesh;
  #puffState = Array.from({ length: PUFFS }, () => ({ age: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, decay: 0 }));
  #nextPuff = 0;
  #puffIn = 0;
  #m = new THREE.Matrix4();
  #q = new THREE.Quaternion();
  #s = new THREE.Vector3();
  #p = new THREE.Vector3();
  #n = new THREE.Vector3();
  #world?: World;
  #surface = createSurface();
  #sugarUp = new WeakMap<Food, THREE.Quaternion>();
  #right = new THREE.Vector3();
  #rnd = random(9);
  #counts = Object.fromEntries(KINDS.map((kind) => [kind, 0])) as Record<FoodMesh, number>;
  /** 0 hides the pointer and tool (the wallpaper), 1 shows them. */
  opacity = 1;

  /** A first press drops sugar. Its two shaders can link without showing a drop. */
  get firstDrop(): readonly THREE.Mesh[] {
    return [this.#crystals.sugar!.moving, this.#marks.mesh];
  }

  /** Sugar and Bitter share the same rigid material in the fly's eyes. */
  get firstDropForEyes() {
    return this.#foods.get("sugar")!;
  }

  /** The things here that are really in the fly's world, for its eyes: the ball, the feather and the food. */
  get seen(): THREE.Object3D[] {
    return [this.#ball, this.#ballShadow, this.#feather.seen, ...this.#foods.values()];
  }

  constructor(parent: THREE.Object3D, world?: World) {
    this.#world = world;
    parent.add(this.group);
    const shared = sharedTextures();
    this.#ring = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: shared.target, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
    this.#ring.name = "aim";
    this.#ring.renderOrder = 8;
    this.group.add(this.#ring);
    this.group.add(this.#marks.mesh);
    const glossy = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.18, envMapIntensity: 0.7 });
    const crystals = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.34, envMapIntensity: 0.28 });
    const moving = crystalMaterial(crystals);
    const clear = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.02, transparent: true, opacity: 0.6, envMapIntensity: 2, depthWrite: false });
    for (const kind of KINDS) {
      // All scent colours share space for a full table and another batch in the air.
      const capacity = kind === "scent" ? 2 * MAX_DROPPED : MAX_FOOD;
      const material = kind === "water" ? clear : kind === "sugar" || kind === "laced" ? crystals : glossy;
      const mesh = new THREE.InstancedMesh(foodGeometry(kind), material, capacity);
      mesh.frustumCulled = false;
      mesh.count = 0;
      mesh.visible = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      if (kind === "scent") {
        mesh.setColorAt(0, SCENT_TINTS["scent-banana"]);
        mesh.instanceColor!.setUsage(THREE.DynamicDrawUsage);
      }
      this.#foods.set(kind, mesh);
      this.group.add(mesh);
      if (kind === "sugar" || kind === "laced") {
        const batch = bouncingCrystals(mesh, moving);
        this.#crystals[kind] = batch;
        this.group.add(batch.moving);
      }
    }
    // A beach ball in deep colours. It has to look dark to a fly, whose eyes answer darkening and see mostly blue-green light (packages/body/src/vision.ts), so the colours are dark in green and blue.
    const colors = [new THREE.Color("#7a0f26"), new THREE.Color("#2a1236"), new THREE.Color("#a3122c"), new THREE.Color("#2a1236"), new THREE.Color("#7a0f26"), new THREE.Color("#1a2a22")];
    this.#ball = new THREE.Mesh(
      paint(new THREE.SphereGeometry(BALL_RADIUS, 36, 20), (p) => (Math.abs(p.y) > BALL_RADIUS * 0.93 ? new THREE.Color("#3a1a20") : colors[Math.floor(((Math.atan2(p.z, p.x) / (Math.PI * 2) + 1) % 1) * 6)])),
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.25, envMapIntensity: 0.8 }),
    );
    this.#ball.visible = false;
    this.group.add(this.#ball);
    // Its shadow on the table: darker and sharper the lower it comes.
    this.#ballShadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: shared.shadow, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
    this.#ballShadow.renderOrder = 2;
    this.#ballShadow.visible = false;
    this.group.add(this.#ballShadow);
    this.#feather = new Feather(shared.feather);
    this.group.add(this.#feather.seen, this.#feather.barbs.mesh);
    this.#puffs = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: shared.puff, transparent: true, depthWrite: false, opacity: 0.7 }), PUFFS);
    this.#puffs.frustumCulled = false;
    this.#puffs.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.#puffs.renderOrder = 7;
    this.#puffs.visible = false;
    this.group.add(this.#puffs);
  }

  dispose() {
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    this.group.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) geometries.add(mesh.geometry);
      if ((o as THREE.InstancedMesh).isInstancedMesh) (o as THREE.InstancedMesh).dispose();
      for (const material of Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : []) materials.add(material);
    });
    // Textures and the sprite quad belong to every hand; only this view's meshes and materials end here.
    for (const geometry of geometries) geometry.dispose();
    for (const material of materials) material.dispose();
    this.group.removeFromParent();
  }

  /** Colours the pointer's ring and its ripple: another player's hand at a table shows in their colour. */
  tint(colour: THREE.ColorRepresentation) {
    (this.#ring.material as THREE.MeshBasicMaterial).color.set(colour);
    this.#marks.tint.set(colour);
  }

  #place(kind: FoodKind, x: number, y: number, z: number, scale: number, spin: number, settled?: Food) {
    const scent = isScentDrop(kind);
    const batch = scent ? "scent" : kind;
    const i = this.#counts[batch];
    const mesh = this.#foods.get(batch)!;
    if (i >= mesh.instanceMatrix.count) return;
    this.#counts[batch] = i + 1;
    this.#q.setFromAxisAngle(UP, spin);
    // Sugar dissolves across the tasted patch: keeping the grains spread leaves
    // them at the tarsi and mouth as the layer gets thinner.
    this.#s.setScalar(scale);
    if (kind === "sugar" || kind === "laced") {
      this.#s.set(1, scale, 1);
      const phase = this.#crystals[kind]!.phase;
      const bounce = this.#marks.bounce(settled);
      if (phase.getX(i) !== bounce) {
        phase.setX(i, bounce);
        phase.needsUpdate = true;
      }
      if (settled && this.#world) {
        let up = this.#sugarUp.get(settled);
        if (!up) {
          // A shallow layer hugs its support instead of hanging off the side of a ramp.
          const n = this.#world.surface(x, z, this.#surface, y).normal;
          up = new THREE.Quaternion().setFromUnitVectors(UP, this.#n.set(n.x, n.y, n.z));
          this.#sugarUp.set(settled, up);
        }
        this.#q.premultiply(up);
      }
    }
    mesh.setMatrixAt(i, this.#m.compose(this.#p.set(x, y, z), this.#q, this.#s));
    if (scent) mesh.setColorAt(i, SCENT_TINTS[kind]);
  }

  update(hands: Hands, pantry: Pantry, camera: THREE.Camera, time: number, dt: number, floorAt: (x: number, z: number, below: number) => number, body?: Placed) {
    const showPointer = !hands.inactive && this.opacity > 0.01;
    const reduced = uiPreferences.reduceMotion;
    const p = hands.pointer;
    const ring = this.#ring;
    // Over the fly the feather itself marks the contact. A second target
    // on the table ahead of its face would point to the wrong place.
    const atFly = this.#feather.update(hands, camera, time, dt, showPointer ? this.opacity : 0, body);
    // The hand answers what it does, as a finger feels a press: using a tool pushes the ring
    // in and it springs back, holding one keeps it in a little, and a refusal shakes it.
    const ev = hands.events;
    const holding = showPointer && (hands.stroking || hands.blowing);
    if (showPointer && (ev.dropped !== null || ev.swooped || (holding && !this.#held))) this.#pressAge = 0;
    if (showPointer && ev.blocked) this.#shakeAge = 0;
    if (!showPointer) this.#pressAge = this.#shakeAge = 9;
    this.#held = holding;
    this.#pressAge += dt;
    this.#shakeAge += dt;
    this.#hold += ((holding ? HOLD_IN : 0) - this.#hold) * Math.min(1, dt * 12);
    // The default point moves with the fly. Drawing an aim mark under
    // its feet would look like a second shadow, even with no hand present.
    ring.visible = showPointer && !atFly && (!hands.following || this.#shakeAge < 0.45);
    if (ring.visible) {
      this.#n.set(hands.normal.x, hands.normal.y, hands.normal.z);
      ring.quaternion.setFromUnitVectors(UP, this.#n);
      // Sized to look the same however far the camera is.
      const distance = camera.position.distanceTo(this.#p.set(p.x, p.y, p.z)) * 0.13;
      const press = !reduced && this.#pressAge < 1 ? Math.exp(-this.#pressAge * 10) * Math.cos(this.#pressAge * 24) * PRESS_IN : 0;
      const size = distance * (1 - press - this.#hold);
      ring.scale.set(size, 1, size);
      const r = this.#right.setFromMatrixColumn(camera.matrixWorld, 0);
      const shake = !reduced && this.#shakeAge < 0.6 ? Math.sin(this.#shakeAge * 45) * Math.exp(-this.#shakeAge * 9) * distance * 0.12 : 0;
      ring.position.set(p.x + this.#n.x * 0.05 + r.x * shake, p.y + this.#n.y * 0.05, p.z + this.#n.z * 0.05 + r.z * shake);
      (ring.material as THREE.MeshBasicMaterial).opacity = this.opacity;
    }

    // Food: falling, and lying where it fell, shrinking as it is eaten.
    this.#marks.begin(hands, pantry, dt, showPointer ? this.opacity : 0);
    const counts = this.#counts;
    for (let i = 0; i < KINDS.length; i++) counts[KINDS[i]] = 0;
    for (let i = 0; i < hands.falling.length; i++) {
      const f = hands.falling[i];
      this.#place(f.kind, f.x, f.y, f.z, 1, f.y * 0.3);
      if (showPointer && (f.kind === "sugar" || f.kind === "laced")) {
        const normal = this.#world?.surface(f.x, f.z, this.#surface, f.floor).normal ?? UP;
        this.#marks.fall(f, normal, this.opacity);
      }
    }
    for (let i = 0; i < pantry.foods.length; i++) {
      const food = pantry.foods[i];
      if (isDropped(food)) this.#place(food.kind, food.x, food.y, food.z, 0.35 + 0.65 * Math.cbrt(food.amount), food.id * 1.7, food);
    }
    for (let i = 0; i < KINDS.length; i++) {
      const kind = KINDS[i];
      const mesh = this.#foods.get(kind)!;
      const n = counts[kind];
      mesh.count = n;
      mesh.visible = n > 0;
      const crystals = this.#crystals[kind];
      if (crystals) {
        crystals.moving.count = n;
        crystals.moving.visible = n > 0;
      }
      if (n > 0) {
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      }
    }

    const ball = hands.ball;
    this.#ball.visible = ball.active;
    this.#ballShadow.visible = ball.active;
    if (ball.active) {
      this.#ball.position.set(ball.position.x, ball.position.y, ball.position.z);
      this.#ball.rotation.set(ball.spin, ball.spin * 0.6, 0);
      // Cast straight down: the sun is high, and a soft blob is what a fly would notice.
      const floor = floorAt(ball.position.x, ball.position.z, ball.position.y);
      const height = Math.max(0, ball.position.y - BALL_RADIUS - floor);
      const size = BALL_RADIUS * 2 * (1.1 + height / 120);
      this.#ballShadow.position.set(ball.position.x, floor + 0.05, ball.position.z);
      this.#ballShadow.scale.set(size, 1, size);
      (this.#ballShadow.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - height / 220);
      // The fly still sees exactly this vertical shadow. The player's leads it.
      if (showPointer && !reduced) {
        this.#ballShadow.layers.disable(0);
        this.#marks.ball(ball, floorAt, this.opacity);
      } else this.#ballShadow.layers.enable(0);
    }
    this.#marks.end();

    const puffs = this.#puffState;
    const plume = this.#puffs;
    if (!showPointer || reduced || (!hands.blowing && !plume.visible)) {
      if (plume.visible) for (let i = 0; i < PUFFS; i++) puffs[i].age = 1;
      this.#puffIn = 0;
      plume.visible = showPointer && hands.blowing;
      if (plume.visible) {
        // A stationary curl still shows the ramp through its weight.
        (plume.material as THREE.MeshBasicMaterial).opacity = (0.28 + 0.52 * hands.puffSpeed / PUFF_SPEED.strong) * this.opacity;
        plume.setMatrixAt(0, this.#m.compose(this.#p.set(p.x, p.y + 0.72, p.z), camera.quaternion, this.#s.set(1.65, 0.825, 1)));
        plume.count = 1;
        plume.instanceMatrix.needsUpdate = true;
      }
      return;
    }
    if (!hands.blowing) this.#puffIn = 0;
    else if ((this.#puffIn -= dt) <= 0) {
      // The air crosses an entire close-up between frames. Slow its drawn
      // curls by the same factor throughout the ramp so the ratio stays true.
      const speed = hands.puffSpeed / 24;
      this.#puffIn = 2.8 / speed;
      const d = hands.puffDirection;
      const s = this.#puffState[this.#nextPuff];
      this.#nextPuff = (this.#nextPuff + 1) % PUFFS;
      const r = this.#rnd;
      s.age = 0;
      s.decay = speed / 12;
      const side = r.range(-0.65, 0.65);
      s.x = p.x - d.x * 2.1 - d.z * side;
      s.y = p.y + r.range(0.45, 0.95);
      s.z = p.z - d.z * 2.1 + d.x * side;
      s.vx = d.x * speed;
      s.vy = r.range(0.025, 0.11) * speed;
      s.vz = d.z * speed;
    }
    let live = 0;
    const m = plume.instanceMatrix.array as Float32Array;
    const cam = camera.quaternion;
    for (let i = 0; i < PUFFS; i++) {
      const s = puffs[i];
      if (s.age >= 1) continue;
      s.age += dt * s.decay;
      if (s.age >= 1) continue;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;
      const size = (0.65 + s.age * 0.38) * Math.min(1, 0.55 + s.age * 4) * (1 - s.age * s.age);
      this.#m.compose(this.#p.set(s.x, s.y, s.z), cam, this.#s.set(size * 2, size * 0.82, size));
      this.#m.toArray(m, live * 16);
      live++;
    }
    plume.count = live;
    plume.visible = live > 0;
    (plume.material as THREE.MeshBasicMaterial).opacity = 0.72 * this.opacity;
    if (live > 0) plume.instanceMatrix.needsUpdate = true;
  }
}

const UP = new THREE.Vector3(0, 1, 0);
