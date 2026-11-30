import { ICON_DRAWN, IconBubble, LabelPill, Panel, SIZE, SPACE, TYPE, popIn, write } from "@fly/ui";
import type { Card, IconId, Kit, Sprite } from "@fly/ui";
import type { RemoteButton } from "@fly/contracts";
import type { Frame } from "../../display.ts";
import type { Shell } from "../screens/types.ts";
import { STRINGS } from "../strings.ts";
import { KitScreen } from "./screen.ts";

export class SoonScreen extends KitScreen {
  readonly id = "soon" as const;
  readonly #panel: Panel;
  readonly #icon: Sprite;
  readonly #title: Card;
  readonly #pill: LabelPill;
  readonly #back: IconBubble;
  #name = "";

  constructor(shell: Shell, kit: Kit) {
    super(shell, kit, "soon");
    this.#panel = new Panel(this.surface, "panel");
    const parent = this.#panel.root;
    const layer = kit.layer;
    this.#icon = layer.sprite(kit.icon("sparkle"), parent);
    this.#title = layer.card("soon:title", 1, 1, (g, w, h) => {
      write(g, this.#name, w / 2, h / 2, { size: TYPE.title, align: "center", width: w });
    }, parent);
    this.#title.hittable = false;
    this.#pill = new LabelPill(kit, this.id, "status", parent, STRINGS.soon);
    this.#back = new IconBubble(this.surface, "back", { icon: "back" }, parent);
    this.#back.onActivate = () => shell.back();
  }

  about(icon: IconId, name: string) {
    this.#icon.image = this.kit.icon(icon);
    if (name === this.#name) return;
    this.#name = name;
    this.#title.invalidate();
  }

  get accessName() { return this.#name || STRINGS.soon; }
  get accessBody() { return STRINGS.soon; }

  override enter() {
    popIn(this.#icon);
    this.#pill.show(true);
  }

  override hide() {
    super.hide();
    this.#pill.show(false);
  }

  layout({ design, safe }: Frame) {
    const width = design.width - safe.left - safe.right;
    const height = design.height - safe.top - safe.bottom;
    const w = Math.min(380, Math.max(1, width - 2 * SPACE.lg));
    const h = Math.min(244, Math.max(1, height - 2 * SPACE.lg));
    const x = safe.left + (width - w) / 2;
    const y = safe.top + (height - h) / 2;
    this.#panel.place(x, y, w, h);
    this.#back.place(w - SPACE.lg - SIZE.target, SPACE.lg, SIZE.target, SIZE.target);

    const titleH = TYPE.title + SPACE.sm;
    const contentH = ICON_DRAWN + 2 * SPACE.md + titleH + SIZE.labelPill;
    const top = (h - contentH) / 2;
    this.#icon.place((w - ICON_DRAWN) / 2, top, ICON_DRAWN, ICON_DRAWN);
    const titleW = Math.max(1, w - 2 * SPACE.lg);
    const titleY = top + ICON_DRAWN + SPACE.md;
    this.kit.layer.resizeCard(this.#title, titleW, titleH);
    this.#title.place((w - titleW) / 2, titleY, titleW, titleH);
    this.#pill.placeAt(w / 2, titleY + titleH + SPACE.md);
  }

  override press(button: RemoteButton, repeat: boolean) {
    if (!repeat && (button === "back" || button === "select")) this.shell.back();
  }
}
