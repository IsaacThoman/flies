// A screen made of the kit's cards rather than drawn on the legacy overlay:
// one Surface, shown while the screen is current and faded away otherwise.
// The remote's buttons and the pointer go to the surface; Back goes up a
// level. It draws nothing on the overlay.

import { MOTION, Surface } from "@fly/ui";
import type { HitMap, Kit, KitButton, Wrap } from "@fly/ui";
import type { RemoteButton } from "@fly/contracts";
import type { Frame } from "../../display.ts";
import type { Point, Screen, ScreenId, Shell } from "../screens/types.ts";

export abstract class KitScreen implements Screen {
  abstract readonly id: ScreenId;
  readonly surface: Surface;
  protected readonly shell: Shell;
  protected readonly kit: Kit;
  #shown = false;

  constructor(shell: Shell, kit: Kit, owner: ScreenId, wrap: Wrap = "none") {
    this.shell = shell;
    this.kit = kit;
    this.surface = new Surface(kit, owner, wrap);
    const root = this.surface.root;
    root.visible = false;
    root.opacity = 0;
    root.motion().opacity.tune(MOTION.fade);
  }

  /** Whether focus shows (the remote, keys or a pad last; not a pointer). */
  get semanticFocus() {
    return this.surface.showingFocus;
  }

  /** What has focus, shown or not (a pointer hides it): where the remote, or assistive tech, carries on from. */
  get focusedId() {
    return this.surface.focus.current?.id ?? "";
  }

  /** The focused widget's id while focus shows, for scripts. */
  get focusId() {
    return this.surface.showingFocus ? (this.surface.focus.current?.id ?? "") : "";
  }

  /** Where its pane of glass is (its "panel" widget, design units), for a Home tile to grow into; null to grow to the whole screen. */
  get pane(): { x: number; y: number; w: number; h: number } | null {
    return this.surface.widgets.get("panel")?.root ?? null;
  }

  enter() {}

  /** It is current: it fades in. */
  show() {
    if (this.#shown) return;
    this.#shown = true;
    this.surface.root.visible = true;
    this.surface.root.motion().opacity.to(1);
  }

  /** Another screen is current: it fades away, and takes no presses. */
  hide() {
    if (!this.#shown) return;
    this.#shown = false;
    this.surface.showFocus(false);
    this.surface.root.motion().opacity.to(0);
  }

  get shown() {
    return this.#shown;
  }

  abstract layout(frame: Frame): void;

  press(button: RemoteButton, repeat: boolean) {
    const outcome = this.surface.press(button as KitButton, repeat);
    if (outcome === "back") this.shell.back();
  }

  point(p: Point) {
    this.surface.point(p);
  }

  /** The legacy overlay has nothing of it to draw again. */
  update(dt: number): boolean {
    this.surface.update(dt);
    const root = this.surface.root;
    if (!this.#shown && root.opacity < 0.002) root.visible = false;
    return false;
  }

  draw(_g: CanvasRenderingContext2D, _t: number, _hits: HitMap) {}
}

