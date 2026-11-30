import { activities, fly, groom, perch, steps, wings } from "./activity.ts";
import { arrow, star } from "./actions.ts";
import { berry } from "./food.ts";
import { AQUA, BERRY, INK, NIGHT, SKY, SUGAR, WATER, WHITE, WOOD } from "./palette.ts";
import { fingertip } from "./ring.ts";
import { box, gloss, inset, line, oval, paint, poly, stroke } from "./shapes.ts";
import type { Ctx } from "./shapes.ts";
import { clock, eye, partlySunny, sparkle } from "./sky.ts";
import { postcard } from "./places.ts";

export function book(g: Ctx) {
  box(g, SKY, 12, 24, 76, 59, 7);
  g.beginPath();
  g.moveTo(17, 19);
  g.quadraticCurveTo(38, 13, 50, 26);
  g.quadraticCurveTo(63, 13, 83, 19);
  g.lineTo(83, 72);
  g.quadraticCurveTo(64, 68, 50, 78);
  g.quadraticCurveTo(35, 68, 17, 72);
  g.closePath();
  paint(g, SUGAR);
  line(g, SKY.edge, 4, [50, 27, 50, 77]);
  line(g, SKY.edge, 3.5, [27, 39, 40, 43]);
  line(g, SKY.edge, 3.5, [27, 51, 40, 54]);
  poly(g, BERRY, [63, 19, 74, 16, 74, 47, 68, 42, 63, 47]);
  gloss(g, 30, 25);
}

export function twoFlies(g: Ctx) {
  inset(g, 5, 34, 0.58, fly);
  inset(g, 44, 5, 0.56, fly);
}

function wiring(g: Ctx) {
  line(g, SKY.edge, 6, [22, 49, 50, 27, 79, 45, 68, 75, 34, 76, 22, 49, 79, 45]);
  line(g, SKY.edge, 6, [50, 27, 68, 75]);
  oval(g, AQUA, 22, 49, 9);
  oval(g, SKY, 50, 27, 12);
  oval(g, AQUA, 79, 45, 9);
  oval(g, WATER, 68, 75, 9);
  oval(g, WATER, 34, 76, 8);
  gloss(g, 46, 23, 4, 2.5);
}

function ledge(g: Ctx) {
  poly(g, WOOD, [12, 48, 48, 30, 87, 49, 87, 61, 49, 79, 12, 61]);
  line(g, WOOD.edge, 4, [13, 48, 49, 65, 87, 49]);
  line(g, WOOD.edge, 4, [49, 65, 49, 78]);
  gloss(g, 42, 41, 7, 2.5);
}

export const chapters = {
  "chapter-meals": berry,
  "chapter-feet": steps,
  "chapter-air": wings,
  "chapter-resting": activities["act-resting"],
  "chapter-weather": partlySunny,
  "chapter-hand": fingertip,
  "chapter-together": twoFlies,
  "chapter-places": postcard,
  "chapter-memories": wiring,
} as const;

export const entries = {
  "entry-steps": steps,
  "entry-climb": (g: Ctx) => {
    poly(g, WOOD, [12, 72, 37, 72, 37, 50, 60, 50, 60, 26, 87, 26, 87, 85, 12, 85]);
    inset(g, 12, 4, 0.56, (ctx) => arrow(ctx, -Math.PI / 3, AQUA));
  },
  "entry-edge": (g: Ctx) => {
    ledge(g);
    line(g, BERRY.edge, 6, [49, 65, 87, 49]);
    inset(g, 12, 0, 0.5, steps);
  },
  "entry-takeoff": (g: Ctx) => {
    inset(g, 0, 4, 0.73, fly);
    inset(g, 53, 19, 0.47, (ctx) => arrow(ctx, -Math.PI / 2, AQUA));
    line(g, WOOD.edge, 6, [15, 81, 85, 81]);
  },
  "entry-wings": wings,
  "entry-perch": perch,
  "entry-ledge": (g: Ctx) => {
    ledge(g);
    inset(g, 32, 8, 0.48, fly);
  },
  "entry-groom": groom,
  "entry-wake": eye,
  "entry-shadow": (g: Ctx) => {
    oval(g, SKY, 50, 53, 39, 30);
    g.beginPath();
    g.moveTo(16, 41);
    g.quadraticCurveTo(34, 38, 45, 50);
    g.quadraticCurveTo(47, 46, 50, 46);
    g.quadraticCurveTo(53, 46, 55, 50);
    g.quadraticCurveTo(66, 38, 84, 41);
    g.quadraticCurveTo(69, 48, 59, 59);
    g.lineTo(55, 69);
    g.quadraticCurveTo(50, 66, 45, 69);
    g.lineTo(41, 59);
    g.quadraticCurveTo(31, 48, 16, 41);
    paint(g, { fill: NIGHT.edge, edge: INK.edge }, 2.5);
    gloss(g, 38, 31, 7, 2.5);
  },
  "entry-bubble": (g: Ctx) => {
    oval(g, WATER, 50, 50, 35);
    g.beginPath();
    g.arc(50, 50, 29, 0.21, 1.92);
    stroke(g, BERRY.fill, 4.5);
    g.beginPath();
    g.arc(50, 50, 25, 3.59, 4.48);
    stroke(g, WHITE, 6);
  },
  "entry-flies": twoFlies,
  "entry-memory": wiring,
  "entry-unseen": (g: Ctx) => {
    g.beginPath();
    g.moveTo(17, 56);
    g.bezierCurveTo(15, 38, 23, 19, 47, 15);
    g.bezierCurveTo(76, 11, 87, 32, 87, 56);
    g.bezierCurveTo(87, 78, 69, 86, 48, 85);
    g.bezierCurveTo(23, 85, 10, 72, 17, 56);
    paint(g, INK);
    g.beginPath();
    g.moveTo(40, 41);
    g.bezierCurveTo(40, 30, 62, 30, 62, 42);
    g.bezierCurveTo(62, 50, 50, 51, 50, 59);
    stroke(g, SUGAR.fill, 6);
    gloss(g, 50, 70, 3.5, 3.5);
  },
} as const;

export const stamps = {
  "stamp-first": sparkle,
  "stamp-ten": (g: Ctx) => {
    poly(g, BERRY, [33, 53, 53, 58, 43, 86, 35, 78, 24, 80]);
    poly(g, BERRY, [67, 53, 47, 58, 57, 86, 65, 78, 76, 80]);
    star(g, false, 50, 44, 32);
  },
  "stamp-twenty-five": (g: Ctx) => {
    star(g, false, 35, 56, 24);
    star(g, false, 64, 40, 24);
  },
  "stamp-fifty": (g: Ctx) => {
    star(g, false, 25, 56, 16);
    star(g, false, 75, 56, 16);
    star(g, false, 50, 40, 23);
  },
  "stamp-chapter": book,
  "stamp-place": postcard,
  "stamp-today": (g: Ctx) => {
    inset(g, 3, 12, 0.8, clock);
    star(g, false, 72, 29, 17);
  },
} as const;
