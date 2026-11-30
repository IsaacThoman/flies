import { Button, Glass, IconBubble, Panel, SIZE, SPACE, TYPE, paragraph } from "@fly/ui";
import type { Card, IconId, Kit, Sprite } from "@fly/ui";
import type { Frame } from "../../display.ts";
import { KitScreen } from "../shell/screen.ts";
import type { Shell } from "./types.ts";

export type SyncAction = { id: string; label: string; icon: IconId };
export type SyncView = {
  title: string;
  detail: string;
  icon: IconId;
  actions: readonly SyncAction[];
  canGoBack: boolean;
};

const HERO_H = 106;

export class SyncScreen extends KitScreen {
  readonly id = "sync" as const;
  readonly #panel: Panel;
  readonly #back: IconBubble;
  readonly #glass: Glass;
  readonly #icon: Sprite;
  readonly #copy: Card;
  #buttons: Button[] = [];
  #view: SyncView | undefined;

  constructor(shell: Shell, kit: Kit) {
    super(shell, kit, "sync");
    this.#panel = new Panel(this.surface, "panel");
    const { root } = this.#panel;
    const { layer } = kit;
    this.#glass = layer.add(new Glass(), root);
    this.#icon = layer.sprite(kit.icon("home-fly"), root);
    this.#copy = layer.card("sync:copy", 1, HERO_H, (g, w, h) => {
      const title = this.#view?.title ?? "";
      const detail = this.#view?.detail ?? "";
      const compact = h < HERO_H;
      paragraph(g, title, 0, h * (detail ? 0.29 : 0.5), w, { size: compact || w < 240 ? TYPE.emphasis : TYPE.heading, lines: 2, leading: 1.05 });
      if (detail) paragraph(g, detail, 0, h * 0.73, w, { size: compact ? TYPE.min : TYPE.caption, ink: "soft", lines: 2, leading: 1.08 });
    }, root);
    this.#copy.hittable = false;
    this.#back = new IconBubble(this.surface, "back", { icon: "back" }, root);
    this.#back.onActivate = () => shell.back();
  }

  get canGoBack() { return this.#view?.canGoBack ?? false; }
  get accessName() { return this.#view?.title ?? ""; }
  get accessBody() { return this.#view?.detail; }

  override enter() { this.refresh(false); }

  refresh(keepFocus = true) {
    const focused = this.focusedId;
    const view = this.shell.syncView?.();
    if (!view) return;
    this.#view = view;
    this.#copy.invalidate();
    this.#icon.image = this.kit.icon(view.icon);
    this.#back.root.visible = view.canGoBack;
    this.#back.enabled = view.canGoBack;
    for (const button of this.#buttons) this.surface.drop(button);
    this.#buttons = view.actions.map((action, index) => {
      const button = new Button(this.surface, action.id, {
        label: action.label, icon: action.icon, primary: index === 0, labelSize: TYPE.label,
      }, this.#panel.root);
      button.onActivate = () => this.shell.syncAction?.(action.id);
      return button;
    });
    this.layout(this.shell.shape);
    const previous = keepFocus ? this.surface.widgets.get(focused) : null;
    this.surface.focusOn(previous?.focusable ? previous : this.#buttons[0] ?? this.#back);
  }

  layout({ design, safe }: Frame) {
    const width = design.width - safe.left - safe.right;
    const height = design.height - safe.top - safe.bottom;
    const portrait = width < height;
    const margin = portrait ? SPACE.sm : SPACE.lg;
    const w = Math.min(480, Math.max(1, width - 2 * margin));
    const compact = height < 390;
    const pad = compact ? SPACE.sm : w < 350 ? SPACE.md : SPACE.lg;
    const gap = compact ? SPACE.xs : SPACE.sm;
    const cols = compact && w >= 320 ? 2 : 1;
    const rowH = compact ? SIZE.target + SPACE.xs : SIZE.pill;
    const heroH = compact ? 74 : HERO_H;
    const top = this.#view?.canGoBack ? SIZE.target + pad : pad;
    const h = top + heroH + 2 * pad + Math.ceil(this.#buttons.length / cols) * (rowH + gap);
    const x = safe.left + (width >= 960 ? width - w - margin : (width - w) / 2);
    const y = safe.top + (portrait ? Math.max(margin, height - h - margin) : Math.max(0, (height - h) / 2));
    this.#panel.place(x, y, w, h);
    this.#back.place(w - pad - SIZE.target, pad / 2, SIZE.target, SIZE.target);

    const medallion = compact ? 46 : w < 350 ? 54 : 68;
    this.#glass.place(pad, top + (heroH - medallion) / 2, medallion, medallion);
    this.#glass.radius = medallion / 2;
    this.#glass.shadow = 0.42;
    this.#icon.place(pad + SPACE.sm, this.#glass.y + SPACE.sm, medallion - 2 * SPACE.sm, medallion - 2 * SPACE.sm);
    const copyX = pad + medallion + SPACE.md;
    const copyW = Math.max(1, w - copyX - pad);
    this.kit.layer.resizeCard(this.#copy, copyW, heroH);
    this.#copy.place(copyX, top, copyW, heroH);
    const bw = Math.max(1, (w - 2 * pad - (cols - 1) * gap) / cols);
    this.#buttons.forEach((button, i) => button.place(pad + (i % cols) * (bw + gap),
      top + heroH + pad + Math.floor(i / cols) * (rowH + gap), bw, rowH));
  }
}
