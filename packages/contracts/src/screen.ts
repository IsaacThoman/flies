// The screen the game is shown on, as a host that wraps or runs the web build
// (the iPhone and iPad app, the Apple TV) can describe it.

/**
 * What the screen's notch, home indicator and rounded corners cover, in CSS
 * pixels in from each edge. In a browser the game reads CSS
 * `env(safe-area-inset-*)`, which a page shown edge to edge
 * (`viewport-fit=cover`) is given. A host that knows better assigns this
 * shape to `window[SAFE_AREA_PROPERTY]` and then dispatches a `resize` event
 * on `window`; the game lays itself out again on the next frame. Assign
 * `undefined` to go back to CSS's.
 */
export type SafeArea = { top: number; right: number; bottom: number; left: number };
export const SAFE_AREA_PROPERTY = "__flySafeArea";

/** A native host can publish these preferences, then dispatch UI_PREFERENCES_EVENT to apply a change. */
export type PlatformUiPreferences = { reduceMotion: boolean; textScale: number };
export const UI_PREFERENCES_PROPERTY = "__flyUiPreferences";
export const UI_PREFERENCES_EVENT = "flies-ui-preferences";

/**
 * A host that shows the game's world at fewer pixels than its menus. The
 * Apple TV renders the world 640×480 but composites the menus and HUD at this
 * size (1280×720), square pixels over the same 16:9 screen. The host assigns
 * it to `globalThis[UI_COMPOSITE_PROPERTY]` before the game starts.
 *
 * The world's default framebuffer stays the world's size: everything drawn
 * or read back before `begin()` sees 640×480. `begin()` scales the world into
 * the drawable and binds it, at this size, for the rest of the frame (the UI
 * pass); the next frame starts at the world's size again.
 */
export type UiComposite = {
  /** The UI's pixels, across and down. */
  width: number;
  height: number;
  /** Once, before the first frame: the drawable takes the UI's size. */
  enable(): void;
  /** Each frame, after the world and before the UI: scales with linear or nearest filtering. */
  begin(smooth: boolean): void;
};
export const UI_COMPOSITE_PROPERTY = "__flyUiComposite";
