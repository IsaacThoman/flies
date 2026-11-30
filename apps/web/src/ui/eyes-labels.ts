// The picture of what the fly's eyes take in is drawn under the interface,
// in its panel (eyes/eyes.ts); these words say what it is, inside the panel,
// on the legacy overlay while that view is chosen.

import { COLOR, font, text, wrap } from "@fly/ui";
import type { HudLayout } from "./layout.ts";
import { STRINGS } from "./strings.ts";

export type EyesShown = { facets: number; standIn: boolean; off: boolean };

export function drawEyesLabels(g: CanvasRenderingContext2D, eyes: EyesShown, L: HudLayout) {
  const p = L.picture;
  const cx = p.x + p.w / 2;
  const bottom = p.y + p.h;
  const small = L.pictureText === "small";
  text(g, STRINGS.eyes.heading, cx, p.y + (small ? 14 : 19), { size: small ? 14 : 18, align: "center", color: COLOR.ink });
  // The heading is the truth when its brain is sent this; only when it isn't does the picture need a word more.
  if (eyes.standIn || eyes.off) {
    const facets = eyes.facets.toLocaleString("en-US");
    const sub = eyes.standIn ? STRINGS.eyes.standIn(facets) : STRINGS.eyes.off(facets);
    if (small) text(g, sub, cx, p.y + 28, { size: 9, align: "center", color: COLOR.inkSoft });
    else {
      // On a narrow screen, in two lines.
      g.font = font(12);
      const lines = L.pictureText === "wrapped" && g.measureText(sub).width > p.w - 24 ? wrap(g, sub, p.w - 24, 12) : [sub];
      for (let i = 0; i < lines.length && i < 2; i++) text(g, lines[i], cx, p.y + 35 + i * 13, { size: 12, align: "center", color: COLOR.inkSoft });
    }
  }
  // The eyes' names under the middle of each eye's half, as on the TV (190 of its 649 units across); where that is too close to say "ahead" between them, without it.
  const across = L.pictureScale * 2 * Math.PI * (190 / 649.04);
  const size = small ? 11 : 14;
  text(g, STRINGS.eyes.left, cx - across, bottom - 14, { size, align: "center", color: COLOR.inkSoft });
  if (across > 70) text(g, STRINGS.eyes.ahead, cx, bottom - 14, { size, align: "center", color: COLOR.inkSoft });
  text(g, STRINGS.eyes.right, cx + across, bottom - 14, { size, align: "center", color: COLOR.inkSoft });
}
