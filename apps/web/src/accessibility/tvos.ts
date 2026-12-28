// JavaScriptCore has no accessible DOM. The native game view owns the elements,
// but only the game knows what the controls mean and how to change them.
import { AT_ROOT_PROPERTY } from "@fly/contracts";
import type { NativeVoiceOverBridge, VoiceOverItem, VoiceOverScreen } from "@fly/contracts";
import type { Box, WidgetSemantics } from "@fly/ui";
import type { Game } from "../game.ts";
import { TV_FRAME } from "../display.ts";
import { MenuAccess } from "./model.ts";

type Screen = ReturnType<MenuAccess["read"]>;
const { design, safe } = TV_FRAME;

// The named targets have no painted widget. Keep their focus rectangles in
// the left quarter of Play, clear of both the Tray and the Depth control.
function row(screen: Screen, index: number): Box {
  const h = (design.height - safe.top - safe.bottom) / (screen.items.length + 1);
  const width = design.width - safe.left - safe.right;
  return { x: safe.left, y: safe.top + index * h, w: screen.key === "play" ? width / 4 : width, h };
}

// A slider's hit regions can also use onActivate(index). Only the kit's
// remote-focusable controls offer a centre press independent of a hit index.
function hasCentrePress(surface: Screen["surface"], id: string) {
  if (!surface) return false;
  const widget = surface.widgets.get(id);
  return !!widget?.onActivate && surface.focus.items.includes(widget);
}

function describe(item: WidgetSemantics, screen: Screen, index: number): VoiceOverItem {
  const widget = screen.surface?.widgets.get(item.id);
  const box = item.bounds ?? widget?.bounds({ x: 0, y: 0, w: 0, h: 0 });
  const bounds = box && box.w > 0 && box.h > 0 && box.x < design.width && box.y < design.height &&
    box.x + box.w > 0 && box.y + box.h > 0 ? box : row(screen, index + 1);
  const { id, kind, name, selected, disabled } = item;
  // The system keyboard owns secure text. Never even serialize a secret into the tree.
  if (item.secret) return { id, kind, name, disabled, bounds, hint: "Opens the keyboard for secure text entry." };
  const value = item.valueText ?? (kind === "choice" ? item.options?.[Number(item.value)] :
    kind === "switch" ? item.checked ? "On" : "Off" : item.value);
  const adjustable = kind === "choice" || kind === "slider";
  const parts = [
    value,
    item.expanded === undefined ? "" : item.expanded ? "Expanded" : "Collapsed",
    item.position && item.size && item.size > 1 ? `${item.position} of ${item.size}` : "",
    adjustable ? undefined : item.description,
  ];
  return {
    id, kind, name, selected, disabled, bounds,
    activates: adjustable && hasCentrePress(screen.surface, id) ? true : undefined,
    value: parts.filter((part) => part !== undefined && part !== "").join(". ") || undefined,
    hint: adjustable ? item.description : kind === "field" ? "Opens the keyboard." : undefined,
  };
}

function project(screen: Screen, session: number, surface: number): VoiceOverScreen {
  const { status, body } = screen;
  const heading: VoiceOverItem = {
    id: "", kind: "heading", name: screen.name,
    value: (status === body ? status : [status, body].filter(Boolean).join(". ")) || undefined,
    bounds: row(screen, 0),
  };
  return {
    session, surface, ...design, focus: screen.focus, modal: screen.surface?.semanticModal === true,
    items: [heading, ...screen.items.map((item, i) => describe(item, screen, i))],
  };
}

// Use the latest value, including when two adjustments arrive before UIKit
// has seen the first reply. A partial final step has a full step below it.
function adjusted(item: WidgetSemantics, direction: 1 | -1) {
  const value = Number(item.value);
  const choice = item.kind === "choice";
  if (!choice && item.kind !== "slider") return;
  const min = choice ? 0 : item.min ?? 0;
  const max = choice ? (item.options?.length ?? 0) - 1 : item.max ?? 100;
  const step = choice ? 1 : item.step ?? 1;
  if (!(max > min && step > 0 && Number.isFinite(value))) return;
  const position = Number(((value - min) / step).toPrecision(14));
  const next = direction > 0 ? Math.floor(position) + 1 : Math.ceil(position) - 1;
  const result = Math.max(min, Math.min(max, Number((min + next * step).toPrecision(14))));
  if (result !== value) return result;
}

export function connectTvOSAccessibility(game: Game,
  bridge = (globalThis as { __native?: { voiceOver?: NativeVoiceOverBridge } }).__native?.voiceOver) {
  if (!bridge) return;
  let surface = 0;
  let lastSpoken = -Infinity;
  const connect = (session: number) => {
    if (!session) {
      game.accessibilityChanged = null;
      bridge.onCommand = undefined;
      // Losing the Stop control must also lift a feather or end a puff.
      if (game.accessTarget) game.useAccessible("stop");
      return;
    }
    const model = new MenuAccess(game);
    let previous = "";
    let key: string | undefined;
    let owner: Screen["surface"];
    let result: number | undefined;
    let pending = false;
    let adjustment: string | undefined;
    let readerFocus: string | undefined;
    const sync = () => {
      pending = false;
      if (game.accessibilityChanged !== changed) return;
      const screen = model.read();
      const replaced = key !== screen.key || owner !== screen.surface;
      if (replaced) {
        key = screen.key;
        owner = screen.surface;
        surface++;
      }
      const json = JSON.stringify(project(screen, session, surface));
      const event = screen.announcement;
      let announce: string | undefined;
      if (event && event.id !== result) {
        result = event.id;
        // Don't replay history on enable, or queue stale results behind a newer one.
        const now = performance.now();
        if (!replaced && event.text && (event.selection || now - lastSpoken >= 3000)) {
          lastSpoken = now;
          announce = event.text;
        }
      }
      // A playback snapshot may already be on its way to UIKit when it sends
      // an adjustment. Identify the reply here, and consume even a no-op.
      const adjustedId = replaced ? undefined : adjustment;
      const focusEcho = !replaced && readerFocus === screen.focus;
      adjustment = undefined;
      readerFocus = undefined;
      if (json === previous && !announce) return;
      previous = json;
      bridge.publish(json, announce, adjustedId, focusEcho);
    };
    const changed = () => {
      if (!pending) { pending = true; queueMicrotask(sync); }
    };
    game.accessibilityChanged = changed;
    bridge.onCommand = (target, id, action) => {
      if (target !== surface || game.accessibilityChanged !== changed) return;
      const screen = model.read();
      if (screen.key !== key || screen.surface !== owner) { changed(); return; }
      if (action === "escape") {
        if (!(globalThis as Record<string, unknown>)[AT_ROOT_PROPERTY]) model.send({ id: "back", action: "activate" });
        return;
      }
      const item = screen.items.find((item) => item.id === id);
      if (!item || item.disabled) return;
      if (action === "focus") {
        model.send({ id, action });
        // Reading a meter can leave the preceding key selected. Only remember
        // a move the kit actually made, even if both arrive before sync.
        if (screen.focus !== id && owner?.semanticFocusId === id) readerFocus = id;
      } else if (action === "activate") {
        if (item.kind === "text" || item.kind === "meter") return;
        if ((item.kind === "slider" || item.kind === "choice") && !hasCentrePress(owner, id)) return;
        model.send({ id, action });
      } else {
        const value = adjusted(item, action === "increment" ? 1 : -1);
        if (value !== undefined) {
          adjustment = id;
          model.send({ id, action: "value", value });
          changed();
        }
      }
    };
    sync();
  };
  bridge.onSession = connect;
  if (bridge.session) connect(bridge.session);
}
