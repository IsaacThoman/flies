// A lesson's brain lens (docs/design.md, "Lessons"): the nervous system's own
// drawing (nerves/panel.ts), brought in on the brain from above, beside the
// fly. Its mushroom bodies glow with the Kenyon cells' firing and the
// dopamine neurons that teach them, PAM and PPL1, glow at their true somata
// with their own rates (packages/brain's display readouts, and
// packages/fly's somata); the rest of the drawing glows at a third of what the
// live display shows, so that these stand out. Under the picture, the three
// rates as bars. Nothing is inferred: every glow is a rate the brain reported.
//
// One draw, as the corner panel: the nervous system's geometry, whose first
// two triangles carry the glass (drawn once per layout). The bars are the
// kit's, over it.

import * as THREE from "three";
import { KENYON_CELLS_RATE, PAM_SWEET_RATE, PPL1_FRIGHT_RATE } from "@fly/brain";
import { NERVE_PARTS, SOMA_GROUPS, createNervesPanelMaterial, somaPlaces } from "@fly/fly";
import type { FlyNervesModel, NervesPanelUniforms } from "@fly/fly";
import { glassPanel, roundedRect, text } from "@fly/ui";
import { TV_FRAME, pixelsPerUnit } from "../display.ts";
import type { Frame } from "../display.ts";
import { safeRect } from "../ui/layout.ts";
import type { HudLayout } from "../ui/layout.ts";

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

/** The picture in the panel and the panel, in the lens's design units at full size, and where the bars go under it. */
const PICTURE = { x: 10, y: 42, w: 220, h: Math.round((220 * (VIEW.top - VIEW.bottom)) / (2 * VIEW.half)) };
/** A row for a name under the picture, and the bars' rows. */
const TAG = 18;
const ROW = 18;
const BARS = PICTURE.y + PICTURE.h + TAG + 6;
export const LENS_PANEL = { w: PICTURE.x * 2 + PICTURE.w, h: BARS + 3 * ROW + 8, radius: 16 };
const SCALE = PICTURE.w / (2 * VIEW.half);

export type LensLayout = {
  /** Where the panel is, design units. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Its size as a share of full. */
  scale: number;
  /** Where the bars go, design units: each row's top, its left, its width. */
  bars: { x: number; y: number; w: number; row: number };
  /** Beside the fly (a wide screen) rather than over it. */
  side: boolean;
};

/**
 * Beside the fly on a wide screen, at the left under the badge, clear of what's
 * in hand and of the right side, where a new sighting's print lands; on a
 * phone held upright, high in the middle, under the strip.
 */
export function lensLayout(frame: Frame, hud: HudLayout): LensLayout {
  const a = safeRect(frame);
  const side = a.w > a.h * 1.05;
  const top = hud.topClear + 4;
  const foot = hud.handZone.y - 8;
  const room = side ? Math.min(a.w * 0.33, 300) : a.w - 24;
  const scale = Math.max(0.4, Math.min(1.25, room / LENS_PANEL.w, (side ? foot - top : (foot - top) * 0.55) / LENS_PANEL.h));
  const w = LENS_PANEL.w * scale, h = LENS_PANEL.h * scale;
  const x = side ? a.x + Math.max(12, a.w * 0.03) : a.x + (a.w - w) / 2;
  const y = side ? top + (foot - top - h) / 2 : top + 58;
  return { x, y, w, h, scale, side, bars: { x: x + 96 * scale, y: y + BARS * scale, w: (LENS_PANEL.w - 96 - 14) * scale, row: ROW * scale } };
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
  /** Where each group's somata are, for its name: the middle of each, in body lengths. */
  readonly #names = somaPlaces().filter((g) => g.rate === PAM_SWEET_RATE || g.rate === PPL1_FRIGHT_RATE).map((g) => ({
    name: g.rate === PAM_SWEET_RATE ? "PAM" : "PPL1",
    x: g.points.reduce((s, p) => s + p[0], 0) / g.points.length,
    z: Math.max(...g.points.map((p) => p[1])),
    low: Math.min(...g.points.map((p) => p[1])),
  }));
  #layout: LensLayout = lensLayout(TV_FRAME, { topClear: 60, handZone: { y: 400 } } as HudLayout);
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

  layout(frame: Frame, hud: HudLayout) {
    const layout = (this.#layout = lensLayout(frame, hud));
    const ppu = pixelsPerUnit(frame), k = layout.scale;
    const width = Math.round(LENS_PANEL.w * k * ppu.x), height = Math.round(LENS_PANEL.h * k * ppu.y);
    if (this.#canvas.width !== width || this.#canvas.height !== height) {
      this.#canvas.width = width;
      this.#canvas.height = height;
      this.#texture.dispose();
      this.#texture = this.#makeTexture();
      this.#uniforms.uBackdrop.value = this.#texture;
    }
    const p = PICTURE;
    this.#uniforms.uFrame.value.set(frame.width, frame.height);
    this.#uniforms.uPanel.value.set(Math.round(layout.x * ppu.x), Math.round(layout.y * ppu.y), width, height);
    this.#uniforms.uView.value.set((p.x + p.w / 2) * k * ppu.x, (p.y + VIEW.top * SCALE) * k * ppu.y, SCALE * k * ppu.x, SCALE * k * ppu.y);
    this.#uniforms.uPicture.value.set(p.x * k * ppu.x, p.y * k * ppu.y, (p.x + p.w) * k * ppu.x, (p.y + p.h) * k * ppu.y);
    this.#draw(ppu, k);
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

  /** The glass, the picture's well and the names of the groups, in the lens's design units. */
  #draw(ppu: { x: number; y: number }, k: number) {
    const g = this.#canvas.getContext("2d");
    if (!g) throw new Error("No 2D canvas for the brain lens");
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, this.#canvas.width, this.#canvas.height);
    g.setTransform(ppu.x * k, 0, 0, ppu.y * k, 0, 0);
    const { w, h, radius } = LENS_PANEL;
    glassPanel(g, 1, 1, w - 2, h - 2, radius, { tint: "night", shadow: false });
    const p = PICTURE;
    // A dark well, as the X-ray's, so that what fires shines.
    roundedRect(g, p.x - 2, p.y - 2, p.w + 4, p.h + 4, 8);
    g.fillStyle = "#0b1730";
    g.fill();
    text(g, "Mushroom body", w / 2, 16, { size: 14, color: "#e4eefb", align: "center", baseline: "middle" });
    // Each group's name at the picture's edge by its somata, with a tick toward them: PAM's in front of the lobes (the top), PPL1's behind the calyces (the bottom).
    g.fillStyle = "#ffb08a";
    for (const n of this.#names) {
      const x = p.x + p.w / 2 - n.x * SCALE;
      const front = n.name === "PAM";
      const y = front ? p.y - 9 : p.y + p.h + 9;
      text(g, n.name, x, y, { size: 14, color: "#ffc7aa", align: "center", baseline: "middle" });
      g.beginPath();
      g.moveTo(x - 3, front ? p.y - 1 : p.y + p.h + 1);
      g.lineTo(x + 3, front ? p.y - 1 : p.y + p.h + 1);
      g.lineTo(x, front ? p.y + 3 : p.y + p.h - 3);
      g.closePath();
      g.fill();
    }
    const labels = ["Kenyon cells", "PAM", "PPL1"];
    labels.forEach((label, i) => text(g, label, 88, BARS + i * ROW + ROW / 2, { size: 14, color: "#e4eefb", align: "right", baseline: "middle" }));
    this.#texture.needsUpdate = true;
  }
}
