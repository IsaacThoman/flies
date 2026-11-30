// A lesson's brain lens (docs/design.md, "Lessons"): the nervous system's own
// drawing (nerves/panel.ts), brought in on the brain from above, beside the
// fly. Its mushroom bodies glow with the Kenyon cells' firing and the
// dopamine neurons that teach them, PAM and PPL1, glow at their true somata
// with their own rates (packages/brain's display readouts, and
// packages/fly's somata); the rest of the drawing glows at a third of what the
// live display shows, so that these stand out. Beside the picture, the three
// rates as bars. Nothing is inferred: every glow is a rate the brain reported.
// Under sugar the PAM cells fire from a labelled stand-in, sugar's taste
// driving them as the wiring here doesn't (README, Reward and punishment);
// PPL1 answers the ball's loom through the wiring.
//
// One draw, as the corner panel: the nervous system's geometry, whose first
// two triangles carry the glass (drawn once per layout). The bars are the
// kit's, over it.

import * as THREE from "three";
import { KENYON_CELLS_RATE, PAM_SWEET_RATE, PPL1_FRIGHT_RATE } from "@fly/brain";
import { NERVE_PARTS, SOMA_GROUPS, createNervesPanelMaterial } from "@fly/fly";
import type { FlyNervesModel, NervesPanelUniforms } from "@fly/fly";
import { COLOR, SIZE, SPACE, TYPE, frostedPane, roundedRect, text } from "@fly/ui";
import { TV_FRAME, pixelsPerUnit } from "../display.ts";
import type { Bounds } from "../framing.ts";
import type { Frame, Pixels } from "../display.ts";
import { hudLayout, safeRect } from "../ui/layout.ts";
import type { HudLayout } from "../ui/layout.ts";
import { STRINGS } from "../ui/strings.ts";

/** What the picture shows, in the fly's own units (body lengths): across the brain from x = -HALF to HALF, down from TOP to BOTTOM (its front at the top). */
const VIEW = { half: 0.085, top: 0.475, bottom: 0.372 };
/** What the unmarked parts glow at, as a share of their live glow. */
export const LENS_DIM = 0.3;
/**
 * The Kenyon cells' rate is shown on a log scale from 0.01 Hz (a tenth of a
 * glow) to 1 Hz (all of it): a scent drop's smell keeps them at 0.01
 * (vinegar) to 0.9 Hz (banana), a hundredfold apart.
 */
export const kcGlow = (hz: number) => Math.min(1, Math.max(0, Math.log10(1 + hz / 0.01) / 2));

export type LensLayout = {
  x: number;
  y: number;
  w: number;
  h: number;
  side: boolean;
  stacked: boolean;
  picture: { x: number; y: number; w: number; h: number };
  rows: { x: number; y: number; w: number; h: number };
};

/** Leave the middle to the action. Only the picture shrinks on short screens. */
export function lensLayout(frame: Frame, hud: HudLayout, strip?: Bounds): LensLayout {
  const a = safeRect(frame);
  const side = a.w > a.h * 1.05;
  const left = a.x + Math.max(12, a.w * 0.03);
  const beside = strip ? strip.x - left - 8 : Infinity;
  const stacked = !side || beside < 126;
  const w = !side ? Math.min(340, a.w - 24) : stacked ? Math.min(216, a.w - 24) : Math.min(210, a.w * 0.28, beside);
  const x = side ? left : a.x + (a.w - w) / 2;
  const foot = a.y + a.h - 4;
  const stripEnd = strip ? strip.y + strip.h + SIZE.labelPill + SPACE.sm : hud.topClear;
  const top = (stacked ? stripEnd : hud.topClear) + 4;
  if (stacked) {
    const compact = side && foot - top < 124;
    const row = compact ? 16 : 26;
    const y = compact ? 30 : 38;
    const picture = { x: 9, y, w: Math.min(128, w * 0.31), h: 3 * row };
    const rowLeft = picture.x + picture.w + 9;
    const h = y + 3 * row + (compact ? 4 : 6);
    return { x, y: Math.max(hud.topClear, Math.min(top, foot - h)), w, h, side, stacked, picture,
      rows: { x: rowLeft, y, w: w - rowLeft - 8, h: row } };
  }
  const row = 22;
  const picture = { x: 9, y: 39, w: w - 18, h: Math.max(36, Math.min(112, foot - top - 3 * row - 54)) };
  const rows = { x: 9, y: picture.y + picture.h + 6, w: w - 18, h: row };
  const h = rows.y + 3 * row + 8;
  const y = top + Math.max(0, Math.min(foot, hud.handZone.y) - top - h) / 2;
  return { x, y, w, h, side, stacked, picture, rows };
}

const partIndex = (id: string) => NERVE_PARTS.findIndex((p) => p.id === id);

export class BrainLens {
  /** Drawn with the overlay, under the menus, as the corner panel is. */
  readonly mesh: THREE.Mesh;
  readonly #live: Float32Array;
  readonly #glow: { value: Float32Array };
  readonly #uniforms: NervesPanelUniforms;
  readonly #canvas: HTMLCanvasElement;
  #texture: THREE.CanvasTexture;
  readonly #mushroom = Int16Array.from(["mushroom-body-left", "mushroom-body-right"], partIndex);
  readonly #somata = Int16Array.from(SOMA_GROUPS.filter((g) => g.rate === PAM_SWEET_RATE || g.rate === PPL1_FRIGHT_RATE), (g) => partIndex(g.id));
  #details = false;
  #ppu = { x: 1, y: 1 };
  #layout: LensLayout = lensLayout(TV_FRAME, hudLayout(TV_FRAME));
  #alpha = 0;
  #wanted = false;

  constructor(nerves: FlyNervesModel) {
    this.#live = nerves.glow;
    this.#glow = { value: new Float32Array(nerves.glow.length) };
    this.#canvas = document.createElement("canvas");
    this.#texture = this.#makeTexture();
    this.#uniforms = {
      uFrame: { value: new THREE.Vector2(TV_FRAME.width, TV_FRAME.height) },
      uPanel: { value: new THREE.Vector4() },
      uView: { value: new THREE.Vector4() },
      uPicture: { value: new THREE.Vector4() },
      uBackdrop: { value: this.#texture },
      uAlpha: { value: 0 },
    };
    this.mesh = new THREE.Mesh(nerves.geometry, createNervesPanelMaterial(this.#glow, nerves.rest, this.#uniforms));
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = -1;
  }

  get layoutNow() {
    return this.#layout;
  }

  /** How far it has come in, 0 to 1: 0 is gone. */
  get alpha() {
    return this.#alpha;
  }

  /** `pixels`: the size the interface is composited at, which the overlay draws into. */
  layout(frame: Frame, hud: HudLayout, pixels: Pixels = frame, strip?: Bounds) {
    const layout = (this.#layout = lensLayout(frame, hud, strip));
    const ppu = pixelsPerUnit(frame, pixels);
    const width = Math.round(layout.w * ppu.x), height = Math.round(layout.h * ppu.y);
    if (this.#canvas.width !== width || this.#canvas.height !== height) {
      this.#canvas.width = width;
      this.#canvas.height = height;
      this.#texture.dispose();
      this.#texture = this.#makeTexture();
      this.#uniforms.uBackdrop.value = this.#texture;
    }
    const p = layout.picture, scale = Math.min(p.w / (2 * VIEW.half), p.h / (VIEW.top - VIEW.bottom));
    this.#uniforms.uFrame.value.set(pixels.width, pixels.height);
    this.#uniforms.uPanel.value.set(Math.round(layout.x * ppu.x), Math.round(layout.y * ppu.y), width, height);
    this.#uniforms.uView.value.set((p.x + p.w / 2) * ppu.x, (p.y + p.h / 2 + (VIEW.top + VIEW.bottom) / 2 * scale) * ppu.y, scale * ppu.x, scale * ppu.y);
    this.#uniforms.uPicture.value.set(p.x * ppu.x, p.y * ppu.y, (p.x + p.w) * ppu.x, (p.y + p.h) * ppu.y);
    this.#ppu = ppu;
    this.#draw();
  }

  /** It comes or goes. */
  show(on: boolean) {
    this.#wanted = on;
  }

  /** Once a frame, after the live glow (nerves/glow.ts) has been updated from the brain. Allocates nothing. */
  update(dt: number, rates: Readonly<Record<string, number>> | null | undefined) {
    this.#alpha += ((this.#wanted ? 1 : 0) - this.#alpha) * Math.min(1, dt * 6);
    if (!this.#wanted && this.#alpha < 0.01) this.#alpha = 0;
    this.mesh.visible = this.#alpha > 0;
    if (!this.mesh.visible) return;
    this.#uniforms.uAlpha.value = this.#alpha;
    const out = this.#glow.value, live = this.#live;
    for (let i = 0; i < out.length; i++) out[i] = live[i] * LENS_DIM;
    // The mushroom bodies by their Kenyon cells, which the region's mean over all its neurons hides.
    const kc = kcGlow(rates?.[KENYON_CELLS_RATE] ?? 0);
    for (let i = 0; i < this.#mushroom.length; i++) {
      const p = this.#mushroom[i];
      if (p >= 0) out[p] = Math.max(live[p], kc);
    }
    for (let i = 0; i < this.#somata.length; i++) {
      const p = this.#somata[i];
      if (p >= 0) out[p] = live[p];
    }
  }

  #makeTexture() {
    const texture = new THREE.CanvasTexture(this.#canvas);
    texture.minFilter = THREE.NearestFilter;
    texture.magFilter = THREE.NearestFilter;
    texture.generateMipmaps = false;
    return texture;
  }

  details(on: boolean) {
    if (on === this.#details) return;
    this.#details = on;
    this.#draw();
  }

  /** The glass and labels are redrawn only for a layout or a details press. */
  #draw() {
    const g = this.#canvas.getContext("2d");
    if (!g) throw new Error("No 2D canvas for the brain lens");
    const { w, h, rows: b, picture: p } = this.#layout;
    const { x, y } = this.#ppu;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, this.#canvas.width, this.#canvas.height);
    g.setTransform(x, 0, 0, y, 0, 0);
    frostedPane(g, 1, 1, w - 2, h - 2, 16);
    roundedRect(g, p.x - 2, p.y - 2, p.w + 4, p.h + 4, 8);
    g.fillStyle = "#0b1730";
    g.fill();
    const { lens, spoken } = STRINGS.lesson;
    const labels = this.#details ? [spoken.kenyon, lens.pam, lens.ppl1] : [lens.smell, lens.reward, lens.fright];
    labels.forEach((label, i) => text(g, label, b.x + 22, b.y + (i + 0.5) * b.h - 2, {
      size: TYPE.min, color: COLOR.ink, baseline: "middle",
    }));
    this.#texture.needsUpdate = true;
  }
}
