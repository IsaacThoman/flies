import { berry, cube, dish } from "./food.ts";
import { AQUA, BERRY, COFFEE, HONEY, LEAF, SKY, SUGAR, WHITE, WOOD } from "./palette.ts";
import type { Hue } from "./palette.ts";
import { box, gloss, inset, line, oval, paint, poly, stroke } from "./shapes.ts";
import type { Ctx, Painter } from "./shapes.ts";
import { fly } from "./activity.ts";

function tile(g: Ctx, hue: Hue) {
  poly(g, hue, [11, 43, 58, 21, 89, 44, 89, 57, 42, 80, 11, 57]);
  line(g, hue.edge, 4, [11, 43, 42, 65, 89, 44]);
  line(g, hue.edge, 4, [42, 65, 42, 79]);
  gloss(g, 40, 38, 9, 3, -0.37);
}

export function leaf(g: Ctx) {
  g.beginPath();
  g.moveTo(25, 74);
  g.bezierCurveTo(2, 31, 48, 21, 86, 16);
  g.bezierCurveTo(85, 51, 73, 91, 25, 74);
  g.closePath();
  paint(g, LEAF);
  g.beginPath();
  g.moveTo(14, 86);
  g.quadraticCurveTo(41, 58, 70, 32);
  stroke(g, LEAF.edge, 4.5);
  gloss(g, 43, 38, 9, 3.5, -0.59);
}

function ramp(g: Ctx) {
  poly(g, WOOD, [13, 70, 65, 22, 86, 32, 86, 65, 34, 82]);
  line(g, WOOD.edge, 4, [86, 32, 34, 82]);
  line(g, WHITE, 5, [31, 64, 49, 47]);
}

function wall(g: Ctx) {
  poly(g, WOOD, [17, 36, 71, 15, 83, 25, 83, 64, 29, 85, 17, 75]);
  line(g, WOOD.edge, 4, [17, 36, 29, 45, 83, 25]);
  line(g, WOOD.edge, 4, [29, 45, 29, 83]);
  line(g, WOOD.edge, 4, [30, 64, 82, 44]);
  line(g, WOOD.edge, 4, [50, 55, 50, 74]);
  line(g, WOOD.edge, 4, [60, 34, 60, 52]);
  gloss(g, 49, 30, 9, 2.7, -0.34);
}

function blueprint(g: Ctx, design: "path" | "garden" | "maze") {
  poly(g, SKY, [14, 17, 71, 17, 86, 32, 86, 84, 14, 84]);
  poly(g, SUGAR, [71, 17, 71, 32, 86, 32]);
  if (design === "path") {
    line(g, WHITE, 5, [28, 67, 43, 67, 43, 48, 57, 48, 57, 37]);
    oval(g, SUGAR, 70, 62, 6);
  } else if (design === "garden") {
    box(g, AQUA, 28, 37, 42, 33, 8);
    line(g, WHITE, 4, [49, 65, 49, 45]);
    line(g, WHITE, 4, [49, 56, 39, 49]);
    line(g, WHITE, 4, [49, 56, 59, 49]);
  } else {
    line(g, WHITE, 4, [31, 73, 31, 35, 58, 35, 58, 47, 43, 47, 43, 61, 58, 61, 58, 72, 72, 72, 72, 44]);
  }
  gloss(g, 30, 25, 7, 2);
}

export const pieces = {
  "piece-dish-blue": (g: Ctx) => dish(g, SKY),
  "piece-dish-yellow": (g: Ctx) => dish(g, HONEY),
  "piece-tile-blue": (g: Ctx) => tile(g, SKY),
  "piece-tile-yellow": (g: Ctx) => tile(g, HONEY),
  "piece-tile-red": (g: Ctx) => tile(g, BERRY),
  "piece-crumb": (g: Ctx) => {
    poly(g, WOOD, [17, 60, 28, 43, 40, 40, 48, 24, 64, 28, 77, 44, 84, 67, 63, 80, 27, 75]);
    oval(g, COFFEE, 54, 59, 4, 3);
    oval(g, COFFEE, 67, 49, 3, 2.5);
    gloss(g, 43, 43, 8, 3, -0.55);
  },
  "piece-twig": (g: Ctx) => {
    g.beginPath();
    g.moveTo(18, 79);
    g.lineTo(59, 43);
    g.lineTo(55, 24);
    g.moveTo(59, 43);
    g.lineTo(81, 24);
    stroke(g, COFFEE.edge, 17);
    stroke(g, COFFEE.fill, 8);
    gloss(g, 35, 62, 9, 2.4, -0.71);
  },
  "piece-leaf": leaf,
  "piece-ramp": ramp,
  "piece-wall": wall,
} as const;

export const blueprints = {
  "blueprint-path": (g: Ctx) => blueprint(g, "path"),
  "blueprint-garden": (g: Ctx) => blueprint(g, "garden"),
  "blueprint-maze": (g: Ctx) => blueprint(g, "maze"),
  "blueprint-feeding-station": (g: Ctx) => {
    poly(g, SKY, [14, 17, 71, 17, 86, 32, 86, 84, 14, 84]);
    poly(g, SUGAR, [71, 17, 71, 32, 86, 32]);
    inset(g, 19, 29, 0.44, (ctx) => dish(ctx, AQUA));
    inset(g, 39, 43, 0.44, (ctx) => dish(ctx, HONEY));
  },
} as const;

function blocked(g: Ctx, draw: Painter) {
  inset(g, 2, 2, 0.82, draw);
  oval(g, BERRY, 73, 73, 16);
  line(g, WHITE, 5, [65, 80, 81, 66]);
}

export const blockReasons = {
  "blocked-fly": (g: Ctx) => blocked(g, fly),
  "blocked-food": (g: Ctx) => blocked(g, berry),
  "blocked-slope": (g: Ctx) => blocked(g, ramp),
  "blocked-edge": (g: Ctx) => blocked(g, (ctx) => {
    poly(ctx, SKY, [12, 56, 51, 31, 82, 48, 42, 72, 12, 72]);
    line(ctx, BERRY.edge, 6, [42, 73, 82, 48]);
    gloss(ctx, 40, 47);
  }),
  "blocked-overlap": (g: Ctx) => blocked(g, (ctx) => tile(ctx, SKY)),
  "blocked-full": (g: Ctx) => blocked(g, (ctx) => {
    inset(ctx, -3, 27, 0.63, cube);
    inset(ctx, 41, 20, 0.62, cube);
    inset(ctx, 20, -7, 0.62, cube);
  }),
} as const;
