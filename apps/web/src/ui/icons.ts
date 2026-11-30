// The icon atlas: every vector icon drawn once, at startup, onto the cards'
// atlas, and shown as sprites at any size and in any number after that. An
// icon is a picture a screen would otherwise draw again with every redraw of
// its card; as a sprite it moves, scales and fades for nothing. Add an icon
// by adding its drawing here.

import type { AtlasImage, UiLayer } from "@fly/ui";
import { TOOLS } from "../tools/hands.ts";
import { drawToolIcon } from "../tools/view.ts";
import type { ToolIcon } from "../tools/view.ts";

/** Icons are drawn this many design units square, the largest they are shown at without softening. */
export const ICON_SIZE = 64;

export type Icons = ReadonlyMap<ToolIcon, AtlasImage>;

export function drawIcons(layer: UiLayer): Icons {
  const icons = new Map<ToolIcon, AtlasImage>();
  const ids: ToolIcon[] = [...TOOLS.map((t) => t.id), "light", "weather"];
  for (const id of ids) icons.set(id, layer.icon(`icon:${id}`, ICON_SIZE, ICON_SIZE, (g, w, h) => drawToolIcon(g, id, w / 2, h / 2, w * 0.42)));
  return icons;
}
