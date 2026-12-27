import { AQUA, BERRY, HONEY, INK, LEAF, SKY, SUGAR, WHITE, WOOD } from "./palette.ts";
import type { Hue } from "./palette.ts";
import { box, gloss, line, oval, paint, poly, stroke } from "./shapes.ts";
import type { Ctx } from "./shapes.ts";
import { clock, sparkle } from "./sky.ts";

export function arrow(g: Ctx, angle = 0, hue: Hue = SKY) {
  g.translate(50, 50);
  g.rotate(angle);
  poly(g, hue, [-36, -9, 9, -9, 9, -22, 36, 0, 9, 22, 9, 9, -36, 9]);
  gloss(g, -21, -2, 7, 2, 0);
}

export function chevron(g: Ctx, angle: number) {
  g.translate(50, 50);
  g.rotate(angle);
  poly(g, SKY, [-19, -33, -5, -33, 24, 0, -5, 33, -19, 33, 8, 0]);
  gloss(g, -4, -23, 5, 2.8, 0.85);
}

export function star(g: Ctx, empty = false, x = 50, y = 50, r = 38) {
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = i * Math.PI / 5 - Math.PI / 2;
    const s = i % 2 === 0 ? r : r * 0.49;
    const px = x + s * Math.cos(a);
    const py = y + s * Math.sin(a);
    if (i === 0) g.moveTo(px, py);
    else g.lineTo(px, py);
  }
  g.closePath();
  paint(g, empty ? SUGAR : HONEY);
  gloss(g, x - 4, y - r * 0.32, r * 0.16, r * 0.065, -0.68);
}

export function house(g: Ctx) {
  box(g, WOOD, 23, 46, 54, 39, 5);
  box(g, SKY, 43, 59, 15, 26, 4);
  poly(g, BERRY, [12, 49, 50, 14, 88, 49, 81, 56, 50, 30, 19, 56]);
  gloss(g, 39, 33, 7, 2.5, -0.72);
}

function cross(g: Ctx, angle: number, hue: Hue) {
  g.translate(50, 50);
  g.rotate(angle);
  poly(g, hue, [-8, -32, 8, -32, 8, -8, 32, -8, 32, 8, 8, 8, 8, 32, -8, 32, -8, 8,
    -32, 8, -32, -8, -8, -8]);
  gloss(g, -2, -22, 2.8, 5, 0);
}

function curvedArrow(g: Ctx, loop: boolean) {
  g.beginPath();
  if (loop) {
    g.arc(50, 52, 29, -1.87, 3.5);
  } else {
    g.moveTo(32, 37);
    g.bezierCurveTo(85, 23, 97, 69, 58, 77);
  }
  stroke(g, SKY.edge, 14);
  stroke(g, SKY.fill, 6);
  if (loop) poly(g, SKY, [32, 37, 43, 44, 20, 51, 15, 28, 24, 33]);
  else poly(g, SKY, [34, 21, 34, 53, 14, 37]);
  gloss(g, 53, loop ? 23 : 34, 6, 2, 0);
}

export function lock(g: Ctx) {
  g.beginPath();
  g.moveTo(33, 48);
  g.lineTo(33, 32);
  g.bezierCurveTo(33, 12, 67, 12, 67, 32);
  g.lineTo(67, 48);
  stroke(g, HONEY.edge, 12);
  stroke(g, HONEY.fill, 6);
  box(g, HONEY, 22, 43, 56, 41, 10);
  oval(g, INK, 50, 59, 5);
  line(g, INK.edge, 5, [50, 61, 50, 70]);
  gloss(g, 35, 53, 6, 2);
}

export const actions = {
  back: (g: Ctx) => arrow(g, Math.PI),
  home: house,
  undo: (g: Ctx) => curvedArrow(g, false),
  redo: (g: Ctx) => {
    g.save();
    g.translate(100, 0);
    g.scale(-1, 1);
    curvedArrow(g, false);
    g.restore();
  },
  rotate: (g: Ctx) => curvedArrow(g, true),
  bin: (g: Ctx) => {
    poly(g, INK, [23, 38, 77, 38, 70, 86, 30, 86]);
    box(g, SKY, 39, 15, 22, 17, 4);
    box(g, SKY, 17, 28, 66, 13, 5);
    line(g, INK.edge, 4.5, [41, 51, 43, 74]);
    line(g, INK.edge, 4.5, [59, 51, 57, 74]);
    gloss(g, 30, 33, 6, 2);
  },
  close: (g: Ctx) => cross(g, Math.PI / 4, BERRY),
  check: (g: Ctx) => {
    poly(g, LEAF, [13, 53, 24, 40, 42, 58, 77, 22, 88, 34, 43, 80]);
    gloss(g, 65, 44, 8, 2.6, -0.78);
  },
  plus: (g: Ctx) => cross(g, 0, AQUA),
  minus: (g: Ctx) => {
    box(g, SKY, 14, 41, 72, 18, 8);
    gloss(g, 30, 48, 7, 2);
  },
  lock,
  star,
  "star-empty": (g: Ctx) => star(g, true),
  "chevron-left": (g: Ctx) => chevron(g, Math.PI),
  "chevron-right": (g: Ctx) => chevron(g, 0),
  "chevron-up": (g: Ctx) => chevron(g, -Math.PI / 2),
  "chevron-down": (g: Ctx) => chevron(g, Math.PI / 2),
  sparkle,
  "clock-away": (g: Ctx) => clock(g, true),
  share: (g: Ctx) => {
    box(g, SKY, 19, 45, 62, 41, 10);
    poly(g, AQUA, [41, 63, 41, 38, 30, 38, 50, 14, 70, 38, 59, 38, 59, 63]);
    gloss(g, 47, 29, 5, 2.5, -0.8);
  },
  save: (g: Ctx) => {
    box(g, SKY, 17, 62, 66, 19, 7);
    poly(g, AQUA, [41, 17, 59, 17, 59, 41, 70, 41, 50, 64, 30, 41, 41, 41]);
    gloss(g, 47, 27, 3, 5, 0);
  },
  pencil: (g: Ctx) => {
    poly(g, WOOD, [14, 86, 22, 63, 37, 78]);
    poly(g, INK, [14, 86, 18, 75, 25, 82]);
    poly(g, HONEY, [22, 63, 62, 23, 77, 38, 37, 78]);
    poly(g, BERRY, [62, 23, 71, 14, 77, 14, 86, 23, 86, 29, 77, 38]);
    line(g, WHITE, 4.5, [36, 60, 56, 40]);
  },
} as const;
