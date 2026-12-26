// Shelf, About and save management share one opaque housing. Its keys draw
// their focus with two solid shapes, so a change of focus never repaints a key.
import { Card, Scrim, Widget, instrumentFont, instrumentTheme, paintKeycap, uiPreferences } from "@fly/ui";
import type { Hit, Kit, KitPoint, Paint, Quad } from "@fly/ui";
import type { Frame } from "../../display.ts";
import { safeRect } from "../layout.ts";
import type { Point, ScreenId, Shell } from "../screens/types.ts";
import { KitScreen } from "./screen.ts";

export function tint(q: Quad, css: string) {
  const rgb = parseInt(css.slice(1), 16);
  q.tint((rgb >> 16) / 255, ((rgb >> 8) & 255) / 255, (rgb & 255) / 255);
}

export function lettering(
  g: CanvasRenderingContext2D, text: string, x: number, y: number, width: number, ink: string,
  size = 18, weight: 500 | 600 = 500, align: CanvasTextAlign = "center", mono = false,
) {
  if (width <= 0 || !text) return;
  g.font = instrumentFont(size, weight, mono);
  while (size > 14 && g.measureText(text).width > width) g.font = instrumentFont(--size, weight, mono);
  g.fillStyle = ink;
  g.textAlign = align;
  g.textBaseline = "middle";
  g.fillText(text, x, y, width);
}

export function chevron(g: CanvasRenderingContext2D, x: number, y: number, direction: number, ink: string, size = 5) {
  const dx = direction * size * 0.48;
  g.beginPath();
  g.moveTo(x - dx, y - size);
  g.lineTo(x + dx, y);
  g.lineTo(x - dx, y + size);
  g.strokeStyle = ink;
  g.lineJoin = g.lineCap = "round";
  g.lineWidth = 2;
  g.stroke();
}

/** Also used by the licence reader. Long URLs must survive wrapping verbatim. */
export function wrapLines(g: CanvasRenderingContext2D, body: string, width: number, size: number, weight: 500 | 600 = 500): string[] {
  g.font = instrumentFont(size, weight);
  const lines: string[] = [];
  for (const paragraph of body.split("\n")) {
    let line = "";
    for (const word of paragraph.split(" ")) {
      const next = line ? `${line} ${word}` : word;
      if (g.measureText(next).width <= width) {
        line = next;
        continue;
      }
      if (line) lines.push(line);
      line = word;
      if (g.measureText(word).width <= width) continue;
      line = "";
      for (const char of word) {
        if (line && g.measureText(line + char).width > width) {
          lines.push(line);
          line = "";
        }
        line += char;
      }
    }
    lines.push(line);
  }
  return lines;
}

const LEAVE = { type: "leave", x: 0, y: 0, dx: 0, dy: 0, tap: false, hit: null } as const;

class Plate extends Widget {
  readonly #housing = new Scrim(0, 0, 0, 1);

  constructor(screen: PlateScreen) {
    super(screen.surface, "panel", null, false);
    this.layer.add(this.#housing, this.root).radius = 16;
  }

  protected layout(w: number, h: number) { this.#housing.place(0, 0, w, h); }
  colour(ink: string) { tint(this.#housing, ink); }
}

export abstract class PlateScreen extends KitScreen {
  readonly panel: Plate;
  readonly #shade = new Scrim(0, 0, 0, 0.38);
  readonly #getNight: () => boolean;
  #textScale = uiPreferences.textScale;
  night = false;

  constructor(shell: Shell, kit: Kit, id: ScreenId, getNight: () => boolean = () => false) {
    super(shell, kit, id);
    this.#getNight = getNight;
    kit.layer.add(this.#shade, this.surface.content);
    this.panel = new Plate(this);
  }

  get theme() { return instrumentTheme(this.night); }

  protected art(id: string, paint: Paint, parent: Quad = this.panel.root) {
    const card = this.kit.layer.card(`${this.id}:${id}`, 1, 1, paint, parent);
    card.owner = this.id;
    card.hittable = false;
    return card;
  }

  protected placeArt(card: Card, x: number, y: number, w: number, h: number) {
    this.kit.layer.resizeCard(card, w, h);
    card.place(x, y, w, h);
  }

  protected placePlate(frame: Frame, w: number, h: number) {
    const safe = safeRect(frame);
    const night = this.#getNight();
    if (this.night !== night || this.#textScale !== uiPreferences.textScale) {
      this.night = night;
      this.#textScale = uiPreferences.textScale;
      for (const q of this.kit.layer.quads) if (q instanceof Card && q.owner === this.id) q.invalidate();
    }
    this.#shade.place(0, 0, frame.design.width, frame.design.height);
    this.panel.colour(this.theme.housing);
    this.panel.place(safe.x + (safe.w - w) / 2, safe.y + (safe.h - h) / 2, w, h);
  }

  override show() {
    super.show();
    if (this.night !== this.#getNight()) this.layout(this.shell.shape);
  }

  override hide() {
    if (!this.shown) return;
    this.surface.point(LEAVE);
    this.surface.point({ ...LEAVE, type: "cancel" });
    super.hide();
  }

  protected contains(p: Point) {
    const { x, y, w, h } = this.panel.root;
    return p.x >= x && p.x <= x + w && p.y >= y && p.y <= y + h;
  }

  override point(p: Point) {
    if (p.type === "hover") this.surface.showFocus(false);
    if (p.type === "down" && p.hit?.id) {
      const widget = this.surface.widgets.get(p.hit.id);
      if (widget?.focusable) this.surface.focusOn(widget);
    }
    super.point(p);
    if (p.type === "cancel" || (p.type === "up" && this.shell.shape.coarse)) this.surface.point(LEAVE);
  }

  override update(dt: number) {
    if (this.shown && this.night !== this.#getNight()) this.layout(this.shell.shape);
    return super.update(dt);
  }
}

export class PlateKey extends Widget {
  readonly screen: PlateScreen;
  readonly #outline = new Scrim(0, 0, 0, 1);
  readonly #gap = new Scrim(0, 0, 0, 1);
  readonly #shadow = new Scrim(0, 0, 0, 0.2);
  protected label: string;
  readonly #face: Card;
  #down = false;
  #selected = false;

  constructor(screen: PlateScreen, id: string, label: string, parent: Quad = screen.panel.root) {
    super(screen.surface, id, parent);
    this.screen = screen;
    this.ringRadius = 8;
    this.label = label;
    this.semantic = { name: label };
    this.layer.add(this.#outline, this.root).visible = false;
    this.layer.add(this.#gap, this.root).visible = false;
    this.layer.add(this.#shadow, this.root);
    this.#face = this.card("cap", 1, 1, (g, w, h, hits) => {
      this.paint(g, w, h);
      this.target(hits, 0, 0, w, h);
    });
  }

  override get drawsFocus() { return true; }
  get selected() { return this.#selected; }
  set selected(value: boolean) {
    if (this.#selected === value) return;
    this.#selected = value;
    this.invalidate();
  }
  invalidate() { this.#face.invalidate(); }

  protected paint(g: CanvasRenderingContext2D, w: number, h: number) {
    const { theme, night } = this.screen;
    paintKeycap(g, 0, 0, w, h, night, this.selected);
    lettering(g, this.label, w / 2, h / 2, w - 16, this.selected ? theme.cap : theme.ink, 18, 600);
  }

  protected layout(w: number, h: number) {
    const radius = this.ringRadius;
    this.#outline.place(-5, -5, w + 10, h + 10).radius = radius + 5;
    this.#gap.place(-2, -2, w + 4, h + 4).radius = radius + 2;
    tint(this.#outline, this.screen.theme.ink);
    tint(this.#gap, this.screen.theme.housing);
    this.#shadow.place(0, 1, w, h).radius = radius;
    this.#shadow.feather = 2.5;
    this.resize(this.#face, w, h);
  }

  protected override lift() {
    const motion = this.root.motion();
    const still = uiPreferences.reduceMotion;
    const scale = still ? 1 : this.#down ? 0.97 : this.focused ? 1.06 : this.hovered ? 1.02 : 1;
    const y = still ? 0 : this.#down ? 2 : this.focused ? -4 : this.hovered ? -1 : 0;
    this.#outline.visible = this.#gap.visible = this.focused;
    if (this.#down) {
      motion.scale.snap(scale);
      motion.dy.snap(y);
    } else {
      motion.scale.tune(0.18, 0.85).to(scale);
      motion.dy.tune(0.18, 0.85).to(y);
    }
    this.#shadow.motion().dy.tune(0.18).to(this.#down ? -1 : this.focused && !still ? 3 : 0);
  }

  override select() {
    if (!this.enabled) return;
    if (!uiPreferences.reduceMotion) this.root.motion().scale.to(this.focused ? 1.06 : 1, -2.5);
    this.onActivate?.(0);
  }

  override pointDown(_hit: Hit) {
    this.#down = true;
    this.lift();
  }

  override pointUp(hit: Hit, _p: KitPoint, use: boolean) {
    this.#down = false;
    this.lift();
    if (use && this.enabled) this.onActivate?.(hit.index);
  }
}

export class ArrowKey extends PlateKey {
  direction = -1;

  protected override paint(g: CanvasRenderingContext2D, w: number, h: number) {
    paintKeycap(g, 0, 0, w, h, this.screen.night, false);
    chevron(g, w / 2, h / 2, this.direction, this.screen.theme.ink, 7);
  }
}
