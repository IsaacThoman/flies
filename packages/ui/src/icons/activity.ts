import { arrow } from "./actions.ts";
import { dish, drop } from "./food.ts";
import { AQUA, BERRY, COFFEE, HONEY, NIGHT, SKY, SKIN, SUGAR, WATER, WOOD } from "./palette.ts";
import { box, gloss, inset, line, oval, paint, poly, stroke } from "./shapes.ts";
import type { Ctx } from "./shapes.ts";
import { eye, moon } from "./sky.ts";

export function wings(g: Ctx) {
  oval(g, WATER, 32, 43, 14, 30, -0.47);
  oval(g, WATER, 68, 43, 14, 30, 0.47);
  line(g, WATER.edge, 3.5, [24, 29, 38, 55]);
  line(g, WATER.edge, 3.5, [76, 29, 62, 55]);
  gloss(g, 22, 25, 3, 6, -0.47);
}

export function fly(g: Ctx) {
  g.beginPath();
  for (let i = 0; i < 3; i++) {
    const y = 37 + i * 11;
    g.moveTo(42, y);
    g.lineTo(26, y + 4);
    g.lineTo(19, y + 13);
    g.moveTo(58, y);
    g.lineTo(74, y + 4);
    g.lineTo(81, y + 13);
  }
  stroke(g, COFFEE.edge, 4.5);
  oval(g, WATER, 32, 58, 13, 27, 0.59);
  oval(g, WATER, 68, 58, 13, 27, -0.59);
  oval(g, WOOD, 50, 57, 15, 25);
  line(g, WOOD.edge, 3.5, [43, 70, 57, 70]);
  oval(g, SKIN, 50, 37, 22, 18);
  line(g, COFFEE.edge, 3.5, [43, 23, 37, 13]);
  line(g, COFFEE.edge, 3.5, [57, 23, 63, 13]);
  oval(g, BERRY, 35, 36, 11, 13, 0.24);
  oval(g, BERRY, 65, 36, 11, 13, -0.24);
  gloss(g, 32, 31, 4, 2.4, -0.7);
}

function footprint(g: Ctx, x: number, y: number, tilt = 0) {
  oval(g, WOOD, x, y, 5.5, 7.5, tilt);
}

export function steps(g: Ctx) {
  // A stride alternates two tripods, each with two outside feet and one inside foot.
  footprint(g, 27, 30);
  footprint(g, 54, 39);
  footprint(g, 27, 65);
  footprint(g, 73, 36);
  footprint(g, 46, 61);
  footprint(g, 73, 72);
}

export function curvedSteps(g: Ctx) {
  footprint(g, 19, 69, 0.4);
  footprint(g, 47, 62, 0.58);
  footprint(g, 40, 37, 0.76);
  footprint(g, 57, 79, 0.61);
  footprint(g, 59, 44, 0.97);
  footprint(g, 82, 50, 1.16);
  gloss(g, 38, 35, 2.5, 1.6, -0.65);
  gloss(g, 80, 48, 2.5, 1.6, -0.35);
}

function walking(g: Ctx) {
  g.translate(50, 50);
  g.rotate(0.54);
  g.translate(-50, -50);
  steps(g);
}

export function perch(g: Ctx) {
  g.beginPath();
  g.moveTo(14, 75);
  g.quadraticCurveTo(49, 76, 85, 53);
  stroke(g, COFFEE.edge, 14);
  stroke(g, WOOD.fill, 6);
  inset(g, 18, 5, 0.58, fly);
}

export function groom(g: Ctx) {
  oval(g, SKIN, 50, 52, 22, 18);
  oval(g, BERRY, 36, 47, 9, 10);
  oval(g, BERRY, 64, 47, 9, 10);
  g.beginPath();
  g.moveTo(29, 81);
  g.lineTo(17, 59);
  g.quadraticCurveTo(14, 54, 21, 49);
  g.lineTo(32, 42);
  g.moveTo(71, 81);
  g.lineTo(83, 59);
  g.quadraticCurveTo(86, 54, 79, 49);
  g.lineTo(68, 42);
  stroke(g, WOOD.edge, 13);
  stroke(g, SKIN.fill, 6);
  line(g, HONEY.edge, 5, [37, 27, 31, 18]);
  line(g, HONEY.edge, 5, [63, 27, 69, 18]);
  gloss(g, 48, 44, 4, 2.6);
}

function sleepy(g: Ctx) {
  poly(g, NIGHT, [44, 15, 83, 15, 83, 25, 59, 48, 83, 48, 83, 58, 43, 58, 43, 48, 67, 25, 44, 25]);
  poly(g, SKY, [15, 55, 41, 55, 41, 63, 27, 77, 41, 77, 41, 85, 14, 85, 14, 77, 29, 63, 15, 63]);
  gloss(g, 53, 20, 5, 2, 0);
}

export const needs = {
  "need-hungry": (g: Ctx) => {
    inset(g, 0, 8, 1, (ctx) => dish(ctx, HONEY));
    poly(g, SUGAR, [39, 51, 45, 40, 58, 43, 63, 52, 53, 58, 42, 57]);
  },
  "need-thirsty": (g: Ctx) => {
    inset(g, 5, 30, 0.9, (ctx) => dish(ctx, SKY));
    drop(g, WATER, 52, 31, 18);
  },
  "need-crop": (g: Ctx) => {
    g.beginPath();
    g.moveTo(40, 28);
    g.quadraticCurveTo(36, 18, 41, 14);
    g.lineTo(53, 14);
    g.quadraticCurveTo(52, 31, 62, 34);
    g.bezierCurveTo(97, 45, 90, 85, 59, 85);
    g.bezierCurveTo(20, 87, 12, 71, 17, 53);
    g.quadraticCurveTo(19, 42, 36, 40);
    g.quadraticCurveTo(44, 38, 40, 28);
    g.closePath();
    paint(g, SKIN);
    g.beginPath();
    g.moveTo(25, 58);
    g.quadraticCurveTo(35, 49, 51, 58);
    g.quadraticCurveTo(65, 66, 78, 57);
    g.bezierCurveTo(78, 82, 29, 85, 25, 58);
    paint(g, HONEY, 3.5);
    gloss(g, 33, 48, 6, 2.8);
  },
  "need-sleepy": sleepy,
  "need-awake": eye,
} as const;

export function hourglass(g: Ctx) {
  g.beginPath();
  g.moveTo(24, 21);
  g.quadraticCurveTo(24, 35, 43, 48);
  g.quadraticCurveTo(46, 50, 43, 53);
  g.quadraticCurveTo(24, 66, 24, 79);
  g.lineTo(76, 79);
  g.quadraticCurveTo(76, 66, 57, 53);
  g.quadraticCurveTo(54, 50, 57, 47);
  g.quadraticCurveTo(76, 34, 76, 21);
  g.closePath();
  paint(g, SUGAR);
  poly(g, HONEY, [33, 36, 67, 36, 50, 49]);
  poly(g, HONEY, [32, 74, 50, 58, 68, 74]);
  box(g, WOOD, 20, 15, 60, 10, 4);
  box(g, WOOD, 20, 75, 60, 10, 4);
  gloss(g, 37, 20, 7, 2, 0);
}

export const activities = {
  "act-resting": (g: Ctx) => {
    line(g, SKY.edge, 5, [17, 89, 77, 89]);
    inset(g, -4, 5, 0.94, fly);
    box(g, NIGHT, 76, 19, 4, 15, 2);
    box(g, NIGHT, 89, 19, 4, 15, 2);
  },
  "act-sleeping": moon,
  "act-walking": walking,
  "act-backing": (g: Ctx) => {
    inset(g, 8, 17, 0.83, walking);
    inset(g, 34, -11, 0.63, (ctx) => arrow(ctx, Math.PI, AQUA));
  },
  "act-turning": (g: Ctx) => {
    g.beginPath();
    g.moveTo(30, 77);
    g.lineTo(30, 49);
    g.quadraticCurveTo(30, 33, 46, 33);
    g.lineTo(68, 33);
    stroke(g, AQUA.edge, 19);
    stroke(g, AQUA.fill, 10);
    poly(g, AQUA, [61, 17, 85, 33, 61, 49]);
    gloss(g, 42, 32, 6, 2.5);
  },
  "act-grooming": groom,
  "act-feeding": (g: Ctx) => {
    inset(g, 9, 0, 0.57, fly);
    drop(g, HONEY, 69, 64, 22);
  },
  "act-tasting": (g: Ctx) => {
    drop(g, HONEY, 28, 66, 19);
    oval(g, SKIN, 73, 31, 19, 17, -0.27);
    oval(g, BERRY, 69, 27, 10, 11, -0.27);
    gloss(g, 66, 23, 3.5, 2.2);
    g.beginPath();
    g.moveTo(68, 47);
    g.quadraticCurveTo(64, 59, 57, 58);
    g.quadraticCurveTo(49, 56, 45, 63);
    stroke(g, COFFEE.edge, 11);
    stroke(g, SKIN.fill, 5);
  },
  "act-singing": (g: Ctx) => {
    inset(g, 13, 4, 0.74, wings);
    g.beginPath();
    g.moveTo(12, 42);
    g.quadraticCurveTo(8, 55, 18, 64);
    g.moveTo(88, 42);
    g.quadraticCurveTo(92, 55, 82, 64);
    g.moveTo(31, 70);
    g.quadraticCurveTo(50, 82, 69, 70);
    stroke(g, NIGHT.edge, 4.5);
  },
  "act-flying": (g: Ctx) => {
    inset(g, 20, 0, 0.83, fly);
    line(g, WATER.edge, 4.5, [11, 53, 23, 53]);
    line(g, WATER.edge, 4.5, [17, 69, 29, 69]);
  },
  "act-falling": (g: Ctx) => {
    inset(g, 14, 0, 0.59, fly);
    inset(g, 46, 42, 0.57, (ctx) => arrow(ctx, Math.PI / 2, NIGHT));
    line(g, SKY.edge, 4.5, [21, 60, 21, 78]);
    line(g, SKY.edge, 4.5, [36, 64, 36, 87]);
  },
  "act-waiting": hourglass,
} as const;
