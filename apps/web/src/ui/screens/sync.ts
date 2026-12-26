import type { RemoteButton } from "@fly/contracts";
import { uiPreferences } from "@fly/ui";
import type { Card, IconId, Kit } from "@fly/ui";
import type { Frame } from "../../display.ts";
import { safeRect } from "../layout.ts";
import { ArrowKey, PlateKey, PlateScreen, lettering, wrapLines } from "../shell/plate.ts";
import { STRINGS } from "../strings.ts";
import type { Shell } from "./types.ts";

export type SyncAction = { id: string; label: string; icon: IconId };
export type SyncView = {
  title: string;
  detail: string;
  icon: IconId;
  actions: readonly SyncAction[];
  canGoBack: boolean;
};

export class SyncScreen extends PlateScreen {
  readonly id = "sync" as const;
  readonly #back: ArrowKey;
  readonly #title: Card;
  readonly #detail: Card;
  #buttons: PlateKey[] = [];
  #view?: SyncView;
  #heading: string[] = [];
  #lines: string[] = [];
  #size = 22;

  constructor(shell: Shell, kit: Kit, getNight?: () => boolean) {
    super(shell, kit, "sync", getNight);
    this.#title = this.art("title", (g, w, h) => {
      this.#heading.forEach((line, i) => lettering(g, line, 0, (i + 0.5) * h / this.#heading.length,
        w, this.theme.ink, this.#size, 600, "left"));
    });
    this.#detail = this.art("detail", (g, w, h) => {
      this.#lines.forEach((line, i) => lettering(g, line, 0, (i + 0.5) * h / this.#lines.length,
        w, this.theme.soft, 16, 500, "left"));
    });
    this.#back = new ArrowKey(this, "back", STRINGS.actions.back);
    this.#back.onActivate = () => { if (this.canGoBack) shell.back(); };
  }

  get canGoBack() { return this.#view?.canGoBack ?? false; }
  get accessName() { return this.#view?.title ?? ""; }
  get accessBody() { return this.#view?.detail; }

  override enter() { this.refresh(false); }

  override press(button: RemoteButton, repeat: boolean) {
    if (button !== "back" || this.canGoBack) super.press(button, repeat);
  }

  refresh(keepFocus = true) {
    const focused = this.focusedId;
    const view = this.shell.syncView?.();
    if (!view) return;
    const previous = this.#view;
    this.#view = view;
    this.#back.root.visible = view.canGoBack;
    if (view.title !== previous?.title) this.#title.invalidate();
    if (view.detail !== previous?.detail) this.#detail.invalidate();
    // A cloud status change must not interrupt a press on an unchanged action.
    if (view.actions.length !== previous?.actions.length || view.actions.some(({ id, label }, i) =>
      previous.actions[i].id !== id || previous.actions[i].label !== label)) {
      for (const button of this.#buttons) this.surface.drop(button);
      this.#buttons = view.actions.map(({ id, label }, index) => {
        const button = new PlateKey(this, id, label);
        button.selected = index === 0 && id !== "transfer-apply";
        button.onActivate = () => this.shell.syncAction?.(id);
        return button;
      });
    }
    this.layout(this.shell.shape);
    const target = keepFocus ? this.surface.widgets.get(focused) : null;
    // File or paste completion can arrive under the user's thumb. Replacing
    // the saved fly needs a fresh choice, not another press on the first key.
    const first = this.#buttons[0];
    const initial = first?.id === "transfer-apply" && view.canGoBack ? this.#back : first ?? this.#back;
    this.surface.focusOn(target?.focusable ? target : initial);
  }

  layout(frame: Frame) {
    const safe = safeRect(frame);
    const w = Math.min(464, Math.max(1, safe.w - 16));
    const compact = safe.h < 365;
    const pad = compact ? 14 : w < 350 ? 16 : 24;
    const gap = compact ? 12 : 16;
    const cols = compact && w >= 340 && this.#buttons.length > 1 ? 2 : 1;
    const rowH = frame.coarse ? 40 : 44;
    const rows = Math.ceil(this.#buttons.length / cols);
    const groupH = rows ? rows * (rowH + gap) - gap : 0;
    const width = w - 2 * pad;
    const titleX = this.canGoBack ? rowH + gap : 0;
    const titleW = width - titleX;
    const scale = uiPreferences.textScale;
    this.#size = compact || titleW < 190 ? 18 : 22;
    this.#heading = wrapLines(this.kit.g, this.accessName, titleW, this.#size, 600);
    this.#lines = this.accessBody ? wrapLines(this.kit.g, this.accessBody, width, 16) : [];
    const titleH = Math.max(rowH, this.#heading.length * Math.ceil((this.#size + 4) * scale));
    const detailH = this.#lines.length * Math.ceil(20 * scale);
    const top = pad + titleH + (detailH ? (compact ? 4 : 10) + detailH : 0) + (compact ? 12 : 20);
    this.placePlate(frame, w, top + groupH + pad);
    this.#back.place(pad, pad + (titleH - rowH) / 2, rowH, rowH);
    this.placeArt(this.#title, pad + titleX, pad, titleW, titleH);
    this.#detail.visible = !!detailH;
    if (detailH) this.placeArt(this.#detail, pad, pad + titleH + (compact ? 4 : 10), width, detailH);
    const bw = (width - (cols - 1) * gap) / cols;
    this.#buttons.forEach((button, i) => button.place(pad + (i % cols) * (bw + gap),
      top + Math.floor(i / cols) * (rowH + gap), bw, rowH));
  }
}
