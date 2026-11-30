// One offscreen render serves both orientations and every enamel on the atlas.
const portraitURL = new URL("./fly-portrait.png", import.meta.url).href;

export function loadFlyPortrait(ready: () => void) {
  if (typeof Image === "undefined") return;
  const image = new Image();
  image.onload = ready;
  image.src = portraitURL;
  return image;
}

export function paintFlyPortrait(g: CanvasRenderingContext2D, w: number, h: number, mirrored: boolean, model?: HTMLImageElement) {
  const size = Math.min(w, h);
  const edge = size * 0.035;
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
    g.drawImage(model, edge, edge, size - 2 * edge, size - 2 * edge);
  }
  g.restore();
}
