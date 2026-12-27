import { uiPreferences } from "./preferences.ts";

const day = Object.freeze({
  housing: "#EDE8DD", cap: "#F7F4EC", ink: "#1E1D1A", soft: "#5A564D",
  input: "#1A5FC4", between: "#8F5300", output: "#C2243B",
});
const dark = Object.freeze({
  housing: "#24262A", cap: "#33363B", ink: "#EDE8DC", soft: "#A9A69D",
  input: "#77B4FF", between: "#FFC05C", output: "#FF7583",
});

/** Switch entire palettes at dusk and dawn so text never fades through grey. */
export function instrumentTheme(night: boolean) {
  return night ? dark : day;
}

/** Design units, including the user's type scale. Measurements use the one fixed-width face. */
export function instrumentFont(size: number, weight: 500 | 600 = 500, mono = false): string {
  const px = Math.round(size * uiPreferences.textScale * 100) / 100;
  return mono ? `500 ${px}px "IBM Plex Mono", monospace` : `${weight} ${px}px "IBM Plex Sans", sans-serif`;
}

/** Only the top. The well stays put and the shadow tightens independently as the cap moves.
 *  Allow 5 units outside the cap for focus (2 clear, then 3 of ink). */
export function paintKeycap(
  g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number,
  night: boolean, selected: boolean, focused = false,
): void {
  const theme = instrumentTheme(night);
  const radius = Math.min(8, w / 2, h / 2);
  g.save();
  if (focused) {
    g.beginPath();
    g.roundRect(x - 3.5, y - 3.5, w + 7, h + 7, radius + 3.5);
    g.strokeStyle = theme.ink;
    g.lineWidth = 3;
    g.stroke();
  }

  // A single shallow slope, four percent darker at the foot.
  const face = g.createLinearGradient(x, y, x, y + h);
  face.addColorStop(0, selected ? theme.ink : theme.cap);
  face.addColorStop(1, selected ? (night ? "#E4DFD3" : "#1D1C19") : (night ? "#313439" : "#EDEAE3"));
  g.beginPath();
  g.roundRect(x, y, w, h, radius);
  g.fillStyle = face;
  g.fill();

  g.beginPath();
  g.moveTo(x + radius, y + 0.5);
  g.lineTo(x + w - radius, y + 0.5);
  g.lineWidth = 1;
  g.lineCap = "round";
  g.strokeStyle = night !== selected ? "rgba(255,255,255,0.18)" : "#FFFFFF";
  g.stroke();
  g.restore();
}
