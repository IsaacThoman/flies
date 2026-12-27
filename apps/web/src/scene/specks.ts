// Crumbs of dropped sugar, for the player's camera alone. They borrow the
// fly's joint frames without taking food from the pile or giving it a sense
// of dirt. The same draw carries the crumbs on their way to the table.
import * as THREE from "three";
import { FLY_LENGTH } from "@fly/body";
import { J, LEG_SEGMENTS, WING_COPIES } from "@fly/fly";
import type { FlyModelWithRig } from "@fly/fly";
import { uiPreferences } from "@fly/ui";
import type { Food, World } from "@fly/world";
import type { Hands } from "../tools/hands.ts";
import { disposeAll, random } from "./build.ts";

const CAPACITY = 16;
const CLINGING = 5;
const SUGAR = new THREE.Color("#fff7e8");
const BITTER = new THREE.Color("#c47b39");
const GRAVITY = 320;

type Site = "frontLeg" | "hindLeg" | "head" | "back" | "wing";

class Speck {
  site: Site = "head";
  joint = -1;
  tint = SUGAR;
  readonly local = new THREE.Matrix4();
  readonly world = new THREE.Matrix4();
  readonly velocity = new THREE.Vector3();

  follow(model: FlyModelWithRig) {
    const m = this.site === "wing" ? model.rig.wings : model.rig.joints;
    const j = this.joint * 12;
    this.world.set(
      m[j], m[j + 1], m[j + 2], m[j + 3],
      m[j + 4], m[j + 5], m[j + 6], m[j + 7],
      m[j + 8], m[j + 9], m[j + 10], m[j + 11], 0, 0, 0, 1,
    ).multiply(this.local).premultiply(model.object.matrixWorld);
  }

  airborne(dt: number, world: World) {
    const e = this.world.elements, v = this.velocity;
    const y = e[13];
    e[12] += v.x * dt;
    e[13] += (v.y - 0.5 * GRAVITY * dt) * dt;
    e[14] += v.z * dt;
    v.y -= GRAVITY * dt;
    // The previous height keeps the speck under any overhanging shelf.
    return e[13] > world.heightAt(e[12], e[14], y);
  }
}

export class ClingingSpecks {
  readonly mesh: THREE.InstancedMesh<THREE.DodecahedronGeometry, THREE.MeshStandardMaterial>;
  readonly #pool = Array.from({ length: CAPACITY }, () => new Speck());
  readonly #rnd = random(89);
  #attached = 0;
  #pickup = 0;
  #sweep = 0;
  #tasted: Food | null = null;

  constructor(parent: THREE.Object3D) {
    const material = new THREE.MeshStandardMaterial({ roughness: 0.34, envMapIntensity: 0.28 });
    const mesh = this.mesh = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.5), material, CAPACITY);
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    // Allocate the tint buffer here, before the first pickup.
    mesh.setColorAt(0, SUGAR);
    mesh.instanceColor!.setUsage(THREE.DynamicDrawUsage);
    this.clear();
    parent.add(mesh);
  }

  /** A footfall on a surviving grain, sharing the footprints' contact check. */
  step(leg: number, food: Food) {
    if (this.#pickup > 0 || !food.pile || this.#attached >= CLINGING) return;
    // The middle feet shed their crumbs with the front pair.
    this.#attach(leg < 4 ? "frontLeg" : "hindLeg", J.leg + leg * LEG_SEGMENTS + 4,
      this.#rnd.range(0.032, 0.078), 0.009, 0, food.kind === "laced" ? BITTER : SUGAR);
    this.#pickup = this.#rnd.range(0.22, 0.4);
  }

  #attach(site: Site, joint: number, x: number, y: number, z: number, tint: THREE.Color) {
    const mesh = this.mesh;
    if (this.#attached >= CLINGING || mesh.count === CAPACITY) return;
    // A long meal or many steps through the same pile can't coat one foot or pad.
    for (let i = 0; i < mesh.count; i++) {
      const s = this.#pool[i];
      if (s.site === site && s.joint === joint) return;
    }
    const s = this.#pool[mesh.count];
    s.site = site;
    s.joint = joint;
    s.tint = tint;
    const size = this.#rnd.range(0.035, 0.065) / FLY_LENGTH;
    s.local.makeScale(size, size, size).setPosition(x, y, z);
    mesh.setColorAt(mesh.count++, tint);
    mesh.instanceColor!.needsUpdate = true;
    this.#attached++;
  }

  #dust(tint: THREE.Color) {
    // At the crown of an eye, on the arch of the thorax and above the
    // folded blades. Mirroring a wing reverses its local surface normal.
    const side = this.#rnd.next() < 0.5 ? 1 : -1;
    this.#attach("head", J.head, side * 0.123, 0.103, 0.093, tint);
    this.#attach("back", J.thorax, -side * 0.045, 0.181, 0.005, tint);
    this.#attach("wing", side > 0 ? 0 : WING_COPIES, this.#rnd.range(0.28, 0.56), 0.032, -side * 0.005, tint);
    this.#pickup = 0.35;
  }

  update(dt: number, model: FlyModelWithRig, world: World, hands: Hands, mouth: Food | null, takeoff: boolean) {
    const { rig, object } = model;
    const { landed } = hands.events;
    const dropped = landed === "sugar" || landed === "laced";
    const tasting = mouth?.pile ? mouth : null;
    if (this.#pickup > 0) this.#pickup -= dt;
    if (!tasting) this.#tasted = null;
    else if (tasting !== this.#tasted && !dropped && this.#pickup <= 0 && !rig.groomFront && !rig.groomRear) {
      this.#attach("head", J.labellum, 0.022, 0, this.#rnd.next() < 0.5 ? 0.032 : -0.032, tasting.kind === "laced" ? BITTER : SUGAR);
      this.#pickup = 0.35;
      this.#tasted = tasting;
    }
    const mesh = this.mesh;
    if (!mesh.count && !dropped) return;
    if (this.#attached || dropped) object.updateWorldMatrix(true, false);
    const root = object.matrixWorld.elements;
    if (dropped) {
      const p = hands.landedAt;
      if ((p.x - root[12]) ** 2 + (p.y - root[13]) ** 2 + (p.z - root[14]) ** 2 <= 2.5 ** 2) {
        this.#dust(landed === "laced" ? BITTER : SUGAR);
      }
    }

    const air = hands.air;
    const shake = takeoff || air.x * air.x + air.y * air.y + air.z * air.z > 900 ** 2;
    const front = rig.groomFront > 0.3, rear = rig.groomRear > 0.3;
    this.#sweep = front || rear ? this.#sweep + dt : 0;
    const calm = uiPreferences.reduceMotion;
    for (let i = 0; i < mesh.count; i++) {
      const s = this.#pool[i];
      if (s.joint >= 0) {
        s.follow(model);
        const cleaning = s.site === "head" || s.site === "frontLeg" ? front : rear;
        if (shake || (cleaning && this.#sweep >= 0.42)) {
          this.#sweep = 0;
          this.#attached--;
          s.joint = -1;
          if (!calm) {
            const e = s.world.elements;
            s.velocity.set(e[12] - root[12], 0, e[14] - root[14]).setLength(this.#rnd.range(12, 20));
            s.velocity.y = this.#rnd.range(12, 19);
          }
        }
      }
      if (s.joint < 0 && (calm || !s.airborne(dt, world))) {
        const last = --mesh.count;
        this.#pool[i] = this.#pool[last];
        this.#pool[last] = s;
        mesh.setColorAt(i, this.#pool[i].tint);
        mesh.instanceColor!.needsUpdate = true;
        i--;
        continue;
      }
      mesh.setMatrixAt(i, s.world);
    }
    mesh.visible = mesh.count > 0;
    if (mesh.visible) mesh.instanceMatrix.needsUpdate = true;
  }

  clear() {
    this.#attached = this.#pickup = this.#sweep = this.mesh.count = 0;
    this.#tasted = null;
    this.mesh.visible = false;
  }

  dispose() {
    this.clear();
    this.mesh.removeFromParent();
    disposeAll(this.mesh);
  }
}
