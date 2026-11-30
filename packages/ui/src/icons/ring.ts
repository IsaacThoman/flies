import { foodPair } from "./food.ts";
import { AQUA, BERRY, HONEY, INK, JAM, NAIL, SKIN, SKY, SUGAR, WATER, WHITE, WOOD } from "./palette.ts";
import { box, gloss, line, oval, paint, poly, stroke } from "./shapes.ts";
import type { Ctx } from "./shapes.ts";
import { partlySunny } from "./sky.ts";

export function fingertip(g: Ctx) {
  g.beginPath();
  g.moveTo(67, 12);
  g.quadraticCurveTo(81, 12, 86, 24);
  g.quadraticCurveTo(88, 31, 79, 44);
  g.lineTo(52, 78);
  g.bezierCurveTo(39, 96, 13, 84, 23, 64);
  g.lineTo(49, 25);
  g.quadraticCurveTo(57, 13, 67, 12);
  g.closePath();
  paint(g, SKIN);
  g.beginPath();
  g.moveTo(36, 57);
  g.quadraticCurveTo(43, 52, 51, 62);
  g.quadraticCurveTo(55, 66, 50, 73);
  g.bezierCurveTo(40, 89, 21, 78, 30, 65);
  g.closePath();
  paint(g, NAIL, 3);
  gloss(g, 64, 25, 7, 3, -0.5);
}

export function breeze(g: Ctx, strong = false) {
  g.beginPath();
  g.moveTo(12, 48);
  g.lineTo(55, 48);
  g.bezierCurveTo(75, 48, 75, 23, 60, 23);
  g.quadraticCurveTo(50, 23, 49, 32);
  g.moveTo(20, 64);
  g.lineTo(68, 64);
  g.bezierCurveTo(87, 64, 90, 82, 77, 83);
  if (strong) {
    g.moveTo(16, 33);
    g.lineTo(38, 33);
    g.moveTo(29, 80);
    g.lineTo(54, 80);
  }
  stroke(g, strong ? SKY.edge : WATER.edge, 11);
  stroke(g, strong ? SKY.fill : WATER.fill, 5.5);
  line(g, WHITE, 2.8, [17, 47, 29, 47]);
}

export function camera(g: Ctx) {
  box(g, SKY, 28, 21, 30, 21, 6);
  box(g, INK, 12, 33, 76, 49, 10);
  oval(g, WATER, 50, 57, 18);
  oval(g, SKY, 50, 57, 9);
  gloss(g, 45, 51, 5, 2.5, -0.55);
  box(g, HONEY, 68, 40, 11, 8, 3);
}

export const ring = {
  "slot-food": foodPair,
  "slot-feather": (g: Ctx) => {
    g.beginPath();
    g.moveTo(29, 68);
    g.bezierCurveTo(20, 44, 47, 14, 84, 12);
    g.bezierCurveTo(82, 32, 76, 46, 66, 56);
    g.lineTo(54, 56);
    g.lineTo(59, 64);
    g.quadraticCurveTo(44, 73, 29, 68);
    g.closePath();
    paint(g, JAM);
    g.beginPath();
    g.moveTo(18, 87);
    g.quadraticCurveTo(38, 57, 68, 29);
    stroke(g, JAM.edge, 4.5);
    gloss(g, 51, 31, 9, 3, -0.6);
  },
  "slot-finger": fingertip,
  "slot-breeze": breeze,
  "slot-ball": (g: Ctx) => {
    oval(g, SUGAR, 50, 50, 36);
    g.beginPath();
    g.moveTo(41, 34);
    g.quadraticCurveTo(61, 38, 81, 32);
    g.arc(50, 50, 36, -Math.PI / 6, 1.25);
    g.quadraticCurveTo(58, 60, 41, 34);
    paint(g, BERRY, 3.5);
    g.beginPath();
    g.moveTo(41, 34);
    g.quadraticCurveTo(30, 63, 26, 77);
    g.arc(50, 50, 36, 2.3, 4.47);
    g.quadraticCurveTo(35, 22, 41, 34);
    paint(g, HONEY, 3.5);
    oval(g, SUGAR, 41, 34, 8, 6, -0.4);
    gloss(g, 28, 35, 6, 3, -0.9);
  },
  "slot-camera": camera,
  "slot-build": (g: Ctx) => {
    poly(g, SKY, [12, 62, 60, 42, 88, 58, 88, 69, 41, 88, 12, 73]);
    line(g, SKY.edge, 3.5, [13, 62, 41, 77, 87, 58]);
    poly(g, WOOD, [25, 32, 55, 18, 75, 30, 75, 52, 45, 65, 25, 53]);
    line(g, WOOD.edge, 3.5, [26, 32, 45, 43, 74, 30]);
    line(g, WOOD.edge, 3.5, [45, 43, 45, 64]);
    gloss(g, 46, 29, 7, 3, -0.4);
  },
  "slot-sky": partlySunny,
} as const;

export const breezes = {
  "breeze-gentle": breeze,
  "breeze-strong": (g: Ctx) => breeze(g, true),
} as const;

function viewfinder(g: Ctx, size: number, hue: typeof SKY) {
  const a = 50 - size;
  const b = 50 + size;
  const k = 12;
  g.beginPath();
  g.moveTo(a, a + k);
  g.lineTo(a, a);
  g.lineTo(a + k, a);
  g.moveTo(b - k, a);
  g.lineTo(b, a);
  g.lineTo(b, a + k);
  g.moveTo(b, b - k);
  g.lineTo(b, b);
  g.lineTo(b - k, b);
  g.moveTo(a + k, b);
  g.lineTo(a, b);
  g.lineTo(a, b - k);
  stroke(g, hue.edge, 9);
  stroke(g, hue.fill, 4);
  line(g, WHITE, 2.5, [a + 4, a - 1, a + 9, a - 1]);
}

export const framing = {
  "frame-close": (g: Ctx) => {
    viewfinder(g, 31, SKY);
    oval(g, WATER, 50, 50, 17);
  },
  "frame-follow": (g: Ctx) => {
    viewfinder(g, 34, AQUA);
    oval(g, AQUA, 50, 50, 11);
    line(g, AQUA.edge, 4.5, [50, 30, 50, 39]);
    line(g, AQUA.edge, 4.5, [50, 61, 50, 70]);
    line(g, AQUA.edge, 4.5, [30, 50, 39, 50]);
    line(g, AQUA.edge, 4.5, [61, 50, 70, 50]);
  },
  "frame-wide": (g: Ctx) => {
    viewfinder(g, 36, SKY);
    oval(g, WATER, 50, 50, 6);
  },
  "frame-whole": (g: Ctx) => {
    viewfinder(g, 37, SKY);
    line(g, WOOD.edge, 5, [31, 57, 31, 73]);
    line(g, WOOD.edge, 5, [69, 57, 69, 73]);
    poly(g, WOOD, [24, 53, 42, 39, 63, 39, 77, 53, 77, 60, 24, 60]);
    line(g, WOOD.edge, 3, [26, 53, 75, 53]);
  },
} as const;
