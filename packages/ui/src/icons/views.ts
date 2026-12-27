import { fly } from "./activity.ts";
import { AQUA, BERRY, HONEY, SKIN, SKY, WATER } from "./palette.ts";
import { gloss, inset, oval, paint, poly, stroke } from "./shapes.ts";
import type { Ctx } from "./shapes.ts";
import { sparkle } from "./sky.ts";

const EYE_RED = { fill: "#dd5b76", edge: BERRY.edge };

function facet(g: Ctx, x: number, y: number, fill: string) {
  g.beginPath();
  g.moveTo(x, y - 11);
  g.lineTo(x + 10, y - 5.5);
  g.lineTo(x + 10, y + 5.5);
  g.lineTo(x, y + 11);
  g.lineTo(x - 10, y + 5.5);
  g.lineTo(x - 10, y - 5.5);
  g.closePath();
  paint(g, EYE_RED, 2.5, fill);
}

function compoundEye(g: Ctx) {
  oval(g, SKIN, 35, 53, 27, 32, -0.3);
  g.beginPath();
  g.moveTo(48, 14);
  g.bezierCurveTo(68, 14, 79, 29, 77, 48);
  g.bezierCurveTo(75, 68, 60, 87, 42, 88);
  g.bezierCurveTo(24, 89, 12, 75, 14, 57);
  g.bezierCurveTo(13, 35, 24, 14, 48, 14);
  g.closePath();
  paint(g, EYE_RED);
  facet(g, 31, 34.5, "#ffa6b5");
  facet(g, 51, 34.5, BERRY.fill);
  facet(g, 41, 51, "#f17390");
  facet(g, 61, 51, "#d95471");
  facet(g, 31, 67.5, "#e96581");
  facet(g, 51, 67.5, "#d95471");
  gloss(g, 35, 26, 7, 3, -0.65);
  sparkle(g, 81, 25, 15);
}

function glassFly(g: Ctx) {
  g.beginPath();
  g.moveTo(42, 23);
  g.lineTo(36, 11);
  g.moveTo(58, 23);
  g.lineTo(64, 11);
  for (let i = 0; i < 3; i++) {
    const y = 37 + i * 11;
    g.moveTo(39, y);
    g.lineTo(22, y + 2);
    g.lineTo(13, y + 9);
    g.moveTo(61, y);
    g.lineTo(78, y + 2);
    g.lineTo(87, y + 9);
  }
  stroke(g, SKY.edge, 4.5);
  oval(g, WATER, 28, 61, 11, 24, 0.63);
  oval(g, WATER, 72, 61, 11, 24, -0.63);
  g.beginPath();
  g.moveTo(50, 17);
  g.bezierCurveTo(23, 17, 18, 40, 32, 52);
  g.bezierCurveTo(29, 70, 35, 88, 50, 88);
  g.bezierCurveTo(65, 88, 71, 70, 68, 52);
  g.bezierCurveTo(82, 40, 77, 17, 50, 17);
  g.closePath();
  paint(g, SKY, 4.5, "rgba(159, 229, 250, 0.36)");
  g.beginPath();
  g.moveTo(34, 35);
  g.quadraticCurveTo(37, 44, 50, 47);
  g.quadraticCurveTo(63, 44, 66, 35);
  g.moveTo(50, 47);
  g.quadraticCurveTo(43, 60, 50, 74);
  stroke(g, AQUA.edge, 7);
  stroke(g, AQUA.fill, 4.5);
  oval(g, AQUA, 34, 35, 5);
  oval(g, AQUA, 66, 35, 5);
  oval(g, AQUA, 50, 47, 6);
  oval(g, AQUA, 50, 74, 5);
  gloss(g, 46, 24, 8, 2.7, -0.18);
  gloss(g, 49, 46, 2.8, 2);
}

function replay(g: Ctx) {
  inset(g, -6, 21, 0.61, fly);
  g.beginPath();
  g.arc(68, 51, 23, 1.95, -2.25, true);
  stroke(g, SKY.edge, 13);
  stroke(g, SKY.fill, 6);
  poly(g, SKY, [48, 21, 66, 38, 46, 43]);
  poly(g, HONEY, [63, 41, 78, 51, 63, 61]);
  gloss(g, 75, 29, 5, 2, 0.33);
}

export const views = {
  "view-eyes": compoundEye,
  "view-inside": glassFly,
  "view-why": replay,
} as const;
