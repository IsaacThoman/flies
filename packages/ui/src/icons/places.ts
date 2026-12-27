import { house, lock } from "./actions.ts";
import { AQUA, BERRY, HONEY, LEAF, SKY, SUGAR, WATER, WOOD } from "./palette.ts";
import { box, gloss, inset, line, oval, paint, poly } from "./shapes.ts";
import type { Ctx } from "./shapes.ts";

export function postcard(g: Ctx) {
  box(g, SUGAR, 11, 19, 78, 62, 8);
  box(g, WATER, 21, 29, 58, 42, 5);
  oval(g, HONEY, 64, 41, 6);
  poly(g, LEAF, [24, 66, 43, 43, 55, 59, 63, 52, 77, 66]);
  gloss(g, 32, 34, 5, 2);
}

export const places = {
  "place-picnic": (g: Ctx) => {
    line(g, WOOD.edge, 9, [22, 82, 40, 48]);
    line(g, WOOD.edge, 9, [59, 48, 77, 82]);
    box(g, WOOD, 13, 63, 74, 10, 4);
    poly(g, BERRY, [16, 49, 34, 29, 66, 29, 84, 49, 84, 56, 16, 56]);
    line(g, SUGAR.fill, 4, [30, 40, 71, 40]);
    line(g, SUGAR.fill, 4, [43, 31, 36, 48]);
    line(g, SUGAR.fill, 4, [58, 31, 65, 48]);
    gloss(g, 44, 47, 5, 2, 0);
  },
  "place-windowsill": (g: Ctx) => {
    box(g, SKY, 17, 14, 63, 65, 8);
    oval(g, HONEY, 63, 31, 9);
    line(g, SUGAR.fill, 6, [47, 18, 47, 68]);
    line(g, SUGAR.fill, 6, [21, 46, 76, 46]);
    box(g, SUGAR, 11, 74, 78, 11, 4);
    gloss(g, 28, 25, 7, 2.5, -0.55);
  },
  "place-lab": (g: Ctx) => {
    g.beginPath();
    g.moveTo(38, 20);
    g.lineTo(38, 38);
    g.lineTo(17, 72);
    g.quadraticCurveTo(10, 85, 26, 85);
    g.lineTo(74, 85);
    g.quadraticCurveTo(90, 85, 83, 72);
    g.lineTo(62, 38);
    g.lineTo(62, 20);
    g.closePath();
    paint(g, SUGAR);
    box(g, SUGAR, 33, 14, 34, 11, 5);
    g.beginPath();
    g.moveTo(29, 65);
    g.quadraticCurveTo(37, 55, 50, 63);
    g.quadraticCurveTo(63, 71, 71, 64);
    g.lineTo(78, 77);
    g.lineTo(22, 77);
    g.closePath();
    paint(g, AQUA, 3);
    gloss(g, 34, 68, 3, 5, 0.46);
  },
  "place-greenhouse": (g: Ctx) => {
    poly(g, AQUA, [13, 45, 50, 15, 87, 45, 87, 84, 13, 84]);
    line(g, AQUA.edge, 4.5, [13, 45, 87, 45]);
    line(g, AQUA.edge, 4.5, [50, 17, 50, 43]);
    oval(g, LEAF, 41, 62, 10, 7, 0.6);
    oval(g, LEAF, 60, 57, 10, 7, -0.7);
    line(g, LEAF.edge, 4.5, [50, 75, 50, 63, 56, 58]);
    gloss(g, 34, 34, 8, 2.5, -0.59);
  },
  "place-restaurant": (g: Ctx) => {
    box(g, WOOD, 16, 35, 68, 49, 6);
    box(g, SKY, 26, 50, 23, 22, 4);
    box(g, SKY, 59, 50, 14, 34, 4);
    poly(g, BERRY, [20, 17, 80, 17, 90, 42, 10, 42]);
    line(g, SUGAR.fill, 5, [38, 21, 34, 37]);
    line(g, SUGAR.fill, 5, [62, 21, 66, 37]);
    gloss(g, 49, 25, 6, 2, 0);
  },
  "place-kitchen": (g: Ctx) => {
    g.beginPath();
    g.moveTo(13, 46);
    g.bezierCurveTo(16, 96, 84, 96, 87, 46);
    g.closePath();
    paint(g, SKY);
    oval(g, SUGAR, 50, 46, 37, 13);
    line(g, WOOD.edge, 12, [53, 47, 72, 21]);
    line(g, WOOD.fill, 5, [53, 47, 72, 21]);
    oval(g, WOOD, 74, 18, 9, 12, 0.6);
    gloss(g, 30, 62, 8, 3, 0.55);
  },
  "place-envelope": (g: Ctx) => {
    box(g, WOOD, 11, 25, 78, 52, 7);
    poly(g, WOOD, [13, 28, 50, 53, 87, 28]);
    line(g, WOOD.edge, 3.5, [14, 73, 39, 49]);
    line(g, WOOD.edge, 3.5, [86, 73, 61, 49]);
    inset(g, 32, 29, 0.36, lock);
    gloss(g, 32, 32, 7, 2, 0.36);
  },
  "place-house": house,
} as const;

export function globe(g: Ctx) {
  oval(g, SKY, 50, 50, 35);
  g.beginPath();
  g.moveTo(66, 20);
  g.quadraticCurveTo(52, 29, 54, 37);
  g.lineTo(64, 43);
  g.lineTo(62, 53);
  g.lineTo(73, 62);
  g.lineTo(84, 55);
  g.quadraticCurveTo(87, 30, 66, 20);
  g.closePath();
  paint(g, LEAF, 3);
  poly(g, LEAF, [20, 52, 32, 45, 46, 52, 45, 62, 53, 69, 43, 83, 28, 76]);
  gloss(g, 33, 31, 7, 3, -0.58);
}

export function album(g: Ctx) {
  box(g, SKY, 25, 13, 64, 56, 7);
  box(g, SUGAR, 11, 27, 70, 59, 7);
  box(g, WATER, 20, 35, 52, 35, 4);
  poly(g, LEAF, [23, 66, 40, 46, 51, 59, 58, 53, 69, 66]);
  gloss(g, 33, 41, 5, 2, 0);
}

export function table(g: Ctx) {
  line(g, WOOD.edge, 8, [27, 55, 27, 83]);
  line(g, WOOD.edge, 8, [73, 55, 73, 83]);
  box(g, WOOD, 10, 42, 80, 21, 7);
  gloss(g, 33, 48, 9, 2.5);
}

