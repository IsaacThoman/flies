import { drawIcon } from "@fly/ui";
import type { AtlasImage, Kit } from "@fly/ui";

// One offscreen render serves both orientations and every enamel on the atlas.
const portraitURL = new URL("./fly-portrait.png", import.meta.url).href;

function loadFlyPortrait(ready: () => void) {
  if (typeof Image === "undefined") return;
  const image = new Image();
  image.onload = ready;
  image.src = portraitURL;
  return image;
}

function paintFlyPortrait(g: CanvasRenderingContext2D, w: number, h: number, mirrored: boolean, model?: HTMLImageElement) {
  const size = Math.min(w, h);
  const art = size * 1.13;
  const edge = (size - art) / 2;
  g.save();
  g.translate((w - size) / 2, (h - size) / 2);
  g.beginPath();
  g.arc(size / 2, size / 2, size * 0.45, 0, Math.PI * 2);
  const light = g.createRadialGradient(size * 0.39, size * 0.30, 0, size * 0.5, size * 0.5, size * 0.45);
  light.addColorStop(0, "#fffefa");
  light.addColorStop(0.72, "#f9fcf8");
  light.addColorStop(1, "#d9e7e7");
  g.fillStyle = light;
  g.fill();
  if (model?.naturalWidth) {
    if (mirrored) {
      g.translate(size, 0);
      g.scale(-1, 1);
    }
    g.drawImage(model, edge, edge, art, art);
  } else {
    g.translate(size * 0.15, size * 0.15);
    drawIcon(g, "home-fly", size * 0.7);
  }
  g.restore();
}

const portraits = new WeakMap<Kit, readonly [AtlasImage, AtlasImage]>();

/** The arrival and fly book share the same artwork, even while the image loads. */
export function flyPortraits(kit: Kit) {
  let art = portraits.get(kit);
  if (!art) {
    const draw = (mirror: boolean) => kit.layer.icon(`fly:portrait:${mirror}`, 192, 192, (g, w, h) => paintFlyPortrait(g, w, h, mirror, model));
    const pair = [draw(false), draw(true)] as const;
    const model = loadFlyPortrait(() => { for (const image of pair) image.dirty = true; });
    art = pair;
    portraits.set(kit, pair);
  }
  return art;
}
