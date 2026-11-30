import type { Box } from "../focus.ts";
import { SIZE, SPACE } from "../tokens.ts";
import type { Surface } from "../widget.ts";
import { LabelPill } from "./pill.ts";

export class Tooltip {
  readonly label: LabelPill;
  readonly #surface: Surface;
  readonly #local = { x: 0, y: 0 };

  constructor(surface: Surface, id: string) {
    this.#surface = surface;
    this.label = new LabelPill(surface.kit, surface.owner, `${id}:tooltip`, surface.root);
  }

  showFor(box: Box, text: string) {
    const { layer } = this.#surface.kit;
    const parent = this.#surface.root;
    const scale = Math.hypot(parent.wa, parent.wb) || 1;
    this.label.text = text;
    this.label.maxWidth = Math.max(1, Math.min(220, (layer.width - 2 * SPACE.sm) / scale));
    const height = SIZE.labelPill * scale;
    const half = this.label.width * scale / 2;
    const x = Math.max(SPACE.sm + half, Math.min(layer.width - SPACE.sm - half, box.x + box.w / 2));
    const below = box.y + box.h + SPACE.sm;
    const bottom = layer.height - SPACE.sm - height;
    const y = Math.max(SPACE.sm, Math.min(bottom, below <= bottom ? below : box.y - SPACE.sm - height));
    layer.toLocal(parent, x, y, this.#local);
    this.label.placeAt(this.#local.x, this.#local.y);
    this.label.show(true);
  }

  hide() {
    this.label.show(false);
  }
}
