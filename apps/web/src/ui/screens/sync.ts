import type { RemoteButton } from "@fly/contracts";
import { measure, uiPreferences } from "@fly/ui";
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
  #detailSize = 16;

  constructor(shell: Shell, kit: Kit, getNight?: () => boolean) {
    super(shell, kit, "sync", getNight);
    this.#title = this.art("title", (g, w, h) => {
      this.#heading.forEach((line, i) => lettering(g, line, 0, (i + 0.5) * h / this.#heading.length,
        w, this.theme.ink, this.#size, 600, "left"));
    });
    this.#detail = this.art("detail", (g, w, h) => {
      this.#lines.forEach((line, i) => lettering(g, line, 0, (i + 0.5) * h / this.#lines.length,
        w, this.theme.soft, this.#detailSize, 500, "left"));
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

  layout(frame: Frame, tight = false): void {
    const safe = safeRect(frame);
    const w = Math.min(464, Math.max(1, safe.w - (tight ? 8 : 16)));
    const compact = tight || safe.h < 365;
    const pad = tight ? 8 : compact ? 14 : w < 350 ? 16 : 24;
    const gap = tight ? 11 : compact ? 12 : 16;
    const width = w - 2 * pad;
    const pair = compact && (w >= 340 || tight) && this.#buttons.length > 1;
    // The account chooser has longer labels and no Back key to make room for.
    const cols = pair && (this.canGoBack || this.#view?.actions.every(({ label }) =>
      measure(this.kit.g, label, 14, 600) + 16 <= (width - gap) / 2)) ? 2 : 1;
    const rowH = frame.coarse ? tight ? 36 : 40 : 44;
    const rows = Math.ceil(this.#buttons.length / cols);
    const groupH = rows ? rows * (rowH + gap) - gap : 0;
    const titleX = this.canGoBack ? rowH + gap : 0;
    const titleW = width - titleX;
    // A lifted key reaches farther above its resting position than below it.
    const titleY = tight ? gap : pad;
    const scale = uiPreferences.textScale;
    this.#size = compact || titleW < 190 ? 18 : 22;
    while (tight && this.#size > 14 && measure(this.kit.g, this.accessName, this.#size, 600) > titleW) this.#size--;
    this.#heading = wrapLines(this.kit.g, this.accessName, titleW, this.#size, 600);
    const headingH = this.#heading.length * Math.ceil((this.#size + (tight ? 2 : 4)) * scale);
    const titleH = tight && !this.canGoBack ? headingH : Math.max(rowH, headingH);
    const lineGap = tight ? 3 : compact ? 4 : 10;
    const detailY = titleY + titleH + (this.accessBody ? lineGap : 0);
    const aboveKeys = compact ? gap : 20;
    const below = aboveKeys + groupH + (2 * pad - titleY);
    const room = safe.h - detailY - below;
    this.#detailSize = 16;
    this.#lines = this.accessBody ? wrapLines(this.kit.g, this.accessBody, width, this.#detailSize) : [];
    let detailH = this.#lines.length * Math.ceil(20 * scale);
    // Only fold a narrow sheet into a grid if its actual copy and keys overflow.
    if (!tight && detailH > room) return this.layout(frame, true);
    if (detailH > room && this.accessBody) {
      this.#detailSize = 14;
      this.#lines = wrapLines(this.kit.g, this.accessBody, width, this.#detailSize);
      // Let lettering condense just the widest lines at the same type height.
      // Leave up to two lines per name and one for the warning even with a keyboard.
      if (this.#buttons[0]?.id === "transfer-apply") {
        const rows = Math.max(5, Math.floor(room / (Math.ceil(this.#detailSize * scale) + 1)));
        const total = measure(this.kit.g, this.accessBody, this.#detailSize);
        let span = width;
        while (this.#lines.length > rows && span < total) {
          span = Math.max(span * 1.1, total / rows);
          this.#lines = wrapLines(this.kit.g, this.accessBody, span, this.#detailSize);
        }
      }
      const count = this.#lines.length;
      // A keyboard can briefly leave less than a line of room.
      const minimum = count * Math.ceil(this.#detailSize * scale);
      detailH = Math.max(minimum, Math.min(room, count * Math.ceil(18 * scale)));
    }
    const top = detailY + detailH + aboveKeys;
    this.placePlate(frame, w, detailY + detailH + below);
    this.#back.place(pad, titleY + (titleH - rowH) / 2, rowH, rowH);
    this.placeArt(this.#title, pad + titleX, titleY, titleW, titleH);
    this.#detail.visible = !!detailH;
    if (detailH) this.placeArt(this.#detail, pad, detailY, width, detailH);
    const bw = (width - (cols - 1) * gap) / cols;
    const span = tight && cols === 2 && this.#buttons.length === 3;
    this.#buttons.forEach((button, i) => {
      const cell = span && i ? i + 1 : i;
      button.place(pad + (cell % cols) * (bw + gap), top + Math.floor(cell / cols) * (rowH + gap),
        span && i === 0 ? width : bw, rowH);
    });
  }
}
