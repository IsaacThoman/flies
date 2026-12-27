import type { Box, Quad } from "@fly/ui";
import type { Frame } from "../display.ts";
import { benchLayout, benchMode } from "../nerves/panel.ts";
import { loadingLayout, safeRect, touchSlop } from "../ui/layout.ts";
import type { Tray } from "../ui/shell/tray.ts";
import type { MenuAccess } from "./model.ts";

type Screen = ReturnType<MenuAccess["read"]>;

function visible(box: Box, safe: Box, clip?: Quad): Box | undefined {
  const x = Math.max(safe.x, box.x, clip?.cx0 ?? -Infinity);
  const y = Math.max(safe.y, box.y, clip?.cy0 ?? -Infinity);
  const w = Math.min(safe.x + safe.w, box.x + box.w, clip?.cx1 ?? Infinity) - x;
  const h = Math.min(safe.y + safe.h, box.y + box.h, clip?.cy1 ?? Infinity) - y;
  if (w >= 1 && h >= 1) return { x, y, w, h };
}

/** Keep the mirror in the same design units as the game, including nested
 * clips on the Shelf. Like focus, aim for the end of a scroll or lift. */
export function browserLayout(frame: Frame, screen: Screen, tray?: Pick<Tray, "bounds" | "traceRect">) {
  const safe = safeRect(frame);
  const widgets = screen.surface?.widgets;
  const items = new Map<string, Box>();
  // The gauges and smell readings scroll with Light, outside the fixed footer.
  const readings = screen.key === "shelf" ? widgets?.get("light")?.root : undefined;
  // On a landscape tablet, the eye maps replace the anatomy on the right.
  const bench = screen.key === "play" && benchMode(frame)
    ? screen.items.some(item => item.id === "eyes-lens") ? "eyes-lens" : "nerves-lens"
    : undefined;
  let left = safe.w, top = safe.h;
  for (const item of screen.items) {
    const widget = widgets?.get(item.id);
    let bounds = item.bounds ?? widget?.bounds({ x: 0, y: 0, w: 0, h: 0 });
    if (item.id === bench) bounds ??= benchLayout(frame);
    if (item.id === "retry" && screen.key === "loading") bounds ??= loadingLayout(frame).retry;
    if (item.id === "trace" && !screen.items.some(i => i.id === "open-rewind")) bounds ??= tray?.traceRect;
    if (!bounds) continue;
    const box = visible(bounds, safe, widget?.root ?? readings);
    if (!box) continue;
    // A glimpse of the next postcard can be narrower than a fingertip.
    // Spend the outside margin first and at most half the gap allowance.
    if (frame.coarse && screen.key === "shelf" && item.group === "Places" && box.w < 44 / frame.unit) {
      const before = bounds.x < box.x;
      const margin = before ? box.x - safe.x : safe.x + safe.w - box.x - box.w;
      const grow = Math.min(44 / frame.unit - box.w, margin + touchSlop(frame) / 2);
      box.x -= before ? Math.min(grow, margin) : Math.max(0, grow - margin);
      box.w += grow;
    }
    items.set(item.id, box);
    left = Math.min(left, box.x - safe.x);
    top = Math.min(top, box.y - safe.y);
  }

  // Targets without their own drawing (including offscreen postcards that
  // scroll into view on focus) get distinct places in the unused margin.
  // Play has open space above the Tray, to the left of the Fader and ruler.
  const play = screen.key === "play" ? tray?.bounds : undefined;
  const hasStatus = !!screen.status || !!play;
  const count = screen.items.length - items.size + 1 + (screen.body ? 1 : 0) + (hasStatus ? 1 : 0);
  const across = !play && top > left;
  const w = across ? safe.w / count : play ? safe.w / 3 : Math.max(1, left);
  const h = across ? top : (play ? Math.max(1, play.y - safe.y) : safe.h) / count;
  let index = 0;
  function slot() {
    const i = index++;
    return { x: safe.x + (across ? i * w : 0), y: safe.y + (across ? 0 : i * h), w, h };
  }
  let heading = slot();
  let body = screen.body ? slot() : undefined;
  const live = hasStatus ? slot() : { x: safe.x, y: safe.y, w: 1, h: 1 };

  // About and save management paint the page between Back and the actions.
  // Only use the drawn keys here. A fallback slot could be anywhere in the margin.
  const panel = widgets?.get("panel")?.root;
  const back = items.get("back");
  if (panel && back && (screen.key === "about" || screen.key === "sync")) {
    const x = back.x + back.w;
    heading = visible({ x, y: back.y, w: panel.x + panel.w - x, h: back.h }, safe) ?? heading;
    const y = back.y + back.h;
    let bottom = panel.y + panel.h;
    for (const box of items.values()) if (box.y >= y) bottom = Math.min(bottom, box.y);
    if (body) body = visible({ x: panel.x, y, w: panel.w, h: bottom - y }, safe) ?? body;
  }
  for (const item of screen.items) if (!items.has(item.id)) items.set(item.id, slot());
  return { heading, body, live, items };
}
