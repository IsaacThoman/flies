import { fly, groom, perch, steps, wings } from "./activity.ts";
import { arrow, star } from "./actions.ts";
import { berry, drop } from "./food.ts";
import { leaf } from "./kit.ts";
import { AQUA, BERRY, COFFEE, GOLDEN, HONEY, INK, JAM, LEAF, SKIN, SKY, SUGAR, WATER, WHITE, WOOD } from "./palette.ts";
import { box, gloss, inset, line, oval, paint, poly, stroke } from "./shapes.ts";
import type { Ctx } from "./shapes.ts";
import { eye, partlySunny } from "./sky.ts";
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
  line(g, SKY.edge, 3.5, [26, 51, 41, 54]);
  line(g, SKY.edge, 3.5, [26, 61, 41, 64]);
  poly(g, BERRY, [26, 16, 38, 18, 38, 43, 32, 38, 26, 42]);
  inset(g, 47, 25, 0.4, fly);
  gloss(g, 31, 22, 3, 1.6);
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
  "chapter-feet": (g: Ctx) => {
    line(g, WOOD.edge, 5, [10, 83, 90, 83]);
    line(g, COFFEE.edge, 6, [27, 49, 35, 60, 25, 81, 15, 81]);
    line(g, COFFEE.edge, 6, [46, 51, 54, 67, 48, 81, 40, 81]);
    line(g, COFFEE.edge, 6, [66, 48, 76, 62, 79, 81, 88, 81]);
    oval(g, WOOD, 43, 43, 31, 13, 0.1);
    oval(g, SKIN, 71, 36, 15, 16);
    oval(g, BERRY, 74, 34, 9, 11);
    line(g, COFFEE.edge, 3.5, [77, 22, 83, 14]);
  },
  "chapter-air": wings,
  "chapter-resting": (g: Ctx) => {
    inset(g, 9, 23, 0.82, leaf);
    inset(g, 14, 0, 0.68, fly);
  },
  "chapter-weather": partlySunny,
  "chapter-hand": (g: Ctx) => {
    g.beginPath();
    g.moveTo(37, 90);
    g.lineTo(37, 76);
    g.lineTo(16, 53);
    g.quadraticCurveTo(11, 45, 18, 43);
    g.quadraticCurveTo(24, 42, 35, 53);
    g.lineTo(31, 26);
    g.quadraticCurveTo(31, 18, 38, 21);
    g.lineTo(44, 43);
    g.lineTo(44, 13);
    g.quadraticCurveTo(45, 6, 52, 11);
    g.lineTo(56, 40);
    g.lineTo(60, 16);
    g.quadraticCurveTo(64, 10, 69, 17);
    g.lineTo(68, 44);
    g.lineTo(75, 30);
    g.quadraticCurveTo(82, 23, 85, 32);
    g.lineTo(78, 62);
    g.quadraticCurveTo(74, 74, 66, 79);
    g.lineTo(66, 90);
    g.closePath();
    paint(g, SKIN);
    gloss(g, 50, 56, 9, 5, -0.5);
  },
  "chapter-together": twoFlies,
  "chapter-places": (g: Ctx) => {
    poly(g, SUGAR, [10, 29, 35, 21, 63, 31, 89, 22, 89, 72, 63, 81, 35, 72, 10, 81]);
    poly(g, LEAF, [11, 57, 27, 50, 46, 64, 35, 72, 11, 80]);
    line(g, SKY.edge, 2.5, [35, 22, 35, 72]);
    line(g, SKY.edge, 2.5, [63, 32, 63, 80]);
    line(g, AQUA.edge, 4, [18, 65, 36, 59, 53, 69, 75, 55]);
    oval(g, BERRY, 75, 47, 8, 9);
    gloss(g, 73, 44, 2.4, 1.6);
  },
  "chapter-memories": (g: Ctx) => {
    inset(g, 12, 35, 0.61, berry);
    g.beginPath();
    g.moveTo(63, 70);
    g.bezierCurveTo(97, 54, 47, 43, 68, 28);
    g.bezierCurveTo(75, 22, 84, 24, 86, 16);
    g.moveTo(75, 74);
    g.bezierCurveTo(101, 56, 68, 50, 78, 36);
    stroke(g, JAM.edge, 6);
    star(g, false, 53, 18, 10);
  },
} as const;

// The source shape stays recognizable in ink, even when the entry is unseen.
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
    g.save();
    try {
      g.translate(51, 81);
      g.scale(1, 0.37);
      const shade = g.createRadialGradient(0, 0, 2, 0, 0, 43);
      shade.addColorStop(0, `${INK.fill}e0`);
      shade.addColorStop(0.5, `${INK.fill}b0`);
      shade.addColorStop(1, `${INK.fill}00`);
      g.beginPath();
      g.arc(0, 0, 43, 0, Math.PI * 2);
      g.fillStyle = shade;
      g.fill();
    } finally {
      g.restore();
    }
    inset(g, 28, 54, 0.48, fly);

    g.beginPath();
    g.moveTo(7, 16);
    g.quadraticCurveTo(25, 17, 40, 29);
    g.quadraticCurveTo(46, 34, 52, 29);
    g.quadraticCurveTo(59, 18, 64, 23);
    g.lineTo(72, 28);
    g.quadraticCurveTo(83, 21, 93, 19);
    g.quadraticCurveTo(83, 32, 69, 37);
    g.quadraticCurveTo(64, 51, 49, 49);
    g.lineTo(36, 54);
    g.lineTo(38, 45);
    g.quadraticCurveTo(22, 32, 7, 16);
    g.closePath();
    paint(g, INK, 3);
    gloss(g, 30, 31, 6, 1.8, 0.55);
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
  "entry-peach": (g: Ctx) => {
    oval(g, GOLDEN, 50, 54, 31, 29, -0.13);
    g.beginPath();
    g.moveTo(49, 29);
    g.quadraticCurveTo(71, 49, 57, 78);
    stroke(g, GOLDEN.edge, 4);
    inset(g, 36, 5, 0.43, leaf);
  },
  "entry-grapes": (g: Ctx) => {
    inset(g, 22, 2, 0.45, leaf);
    for (const [x, y] of [[32, 39], [53, 32], [69, 45], [40, 58], [58, 61], [48, 78]]) oval(g, JAM, x, y, 11);
  },
  "entry-juice-ring": (g: Ctx) => {
    g.beginPath();
    g.ellipse(47, 62, 34, 17, -0.12, 0, Math.PI * 2);
    stroke(g, GOLDEN.edge, 8);
    drop(g, GOLDEN, 77, 28, 12);
  },
  "entry-plum": (g: Ctx) => {
    line(g, WOOD.edge, 5, [49, 31, 55, 17, 62, 12]);
    oval(g, JAM, 40, 57, 22, 32, 0.24);
    oval(g, BERRY, 67, 63, 17, 26, 0.27);
    oval(g, WOOD, 68, 63, 6, 13, 0.27);
  },
  "entry-fig": (g: Ctx) => {
    g.beginPath();
    g.moveTo(52, 9);
    g.quadraticCurveTo(53, 24, 73, 43);
    g.bezierCurveTo(94, 72, 68, 91, 48, 88);
    g.bezierCurveTo(18, 86, 10, 62, 29, 42);
    g.quadraticCurveTo(44, 26, 45, 10);
    g.closePath();
    paint(g, JAM);
    oval(g, BERRY, 51, 61, 20, 22, -0.08);
  },
  "entry-tomato": (g: Ctx) => {
    oval(g, BERRY, 51, 62, 36, 22);
    oval(g, BERRY, 52, 51, 32, 22);
    poly(g, LEAF, [39, 32, 52, 34, 57, 13, 64, 16, 62, 35, 79, 40, 62, 44, 53, 53, 50, 43, 34, 44, 44, 37]);
  },
  "entry-agar": (g: Ctx) => {
    oval(g, WATER, 50, 62, 39, 20);
    oval(g, JAM, 50, 55, 38, 20);
    oval(g, JAM, 50, 55, 30, 14);
  },
  "entry-grains": (g: Ctx) => {
    for (const [x, y, t] of [[24, 63, -0.4], [44, 50, 0.4], [40, 74, 0.8], [70, 63, -0.6], [66, 80, 0.25]]) oval(g, HONEY, x, y, 10, 5, t);
    drop(g, AQUA, 63, 29, 12);
  },
  "entry-bar": (g: Ctx) => {
    poly(g, WATER, [27, 11, 73, 11, 65, 54, 57, 62, 57, 78, 74, 84, 74, 89, 25, 89, 25, 84, 43, 78, 43, 62, 35, 54]);
    oval(g, GOLDEN, 76, 21, 13, 12);
    line(g, WATER.edge, 3, [33, 37, 65, 37]);
  },
  "entry-tart": (g: Ctx) => {
    poly(g, WOOD, [12, 63, 58, 29, 85, 44, 88, 70, 52, 86, 12, 76]);
    poly(g, BERRY, [12, 63, 58, 29, 85, 44, 51, 70]);
    oval(g, BERRY, 60, 30, 10);
  },
  "entry-syrup": (g: Ctx) => {
    box(g, WOOD, 12, 60, 76, 23, 4);
    g.beginPath();
    g.moveTo(24, 64);
    g.bezierCurveTo(23, 50, 27, 36, 45, 38);
    g.bezierCurveTo(60, 40, 56, 52, 69, 48);
    g.bezierCurveTo(83, 45, 87, 57, 77, 65);
    g.closePath();
    paint(g, HONEY);
  },
  "entry-mints": (g: Ctx) => {
    oval(g, AQUA, 32, 57, 17, 12, -0.57);
    oval(g, AQUA, 56, 43, 17, 11, 0.48);
    oval(g, AQUA, 67, 73, 18, 10, -0.24);
    gloss(g, 51, 40, 7, 2, 0.45);
  },
  "entry-spill": (g: Ctx) => {
    oval(g, COFFEE, 49, 74, 37, 12, -0.09);
    g.save();
    g.translate(51, 42);
    g.rotate(-0.87);
    box(g, WATER, -16, -22, 32, 44, 4);
    line(g, WATER.edge, 4, [-13, -15, 13, -15]);
    g.restore();
    drop(g, COFFEE, 83, 62, 8);
  },
  "entry-peach-perch": (g: Ctx) => {
    inset(g, 9, 25, 0.83, entries["entry-peach"]);
    inset(g, 38, 1, 0.49, fly);
  },
  "entry-saucer": (g: Ctx) => {
    oval(g, SKY, 50, 56, 41, 15);
    oval(g, SUGAR, 50, 52, 41, 14);
    oval(g, AQUA, 50, 52, 23, 6);
    gloss(g, 31, 46, 7, 1.8);
  },
  "entry-glass": (g: Ctx) => poly(g, AQUA, [16, 71, 24, 43, 41, 27, 61, 29, 84, 54, 82, 75, 53, 84]),
  "entry-trowel": (g: Ctx) => {
    poly(g, INK, [12, 75, 24, 50, 52, 44, 62, 54, 45, 76, 22, 86]);
    line(g, WOOD.edge, 14, [55, 53, 84, 19]);
  },
  "entry-forceps": (g: Ctx) => {
    g.beginPath();
    g.moveTo(15, 14);
    g.lineTo(47, 26);
    g.lineTo(82, 77);
    g.quadraticCurveTo(89, 90, 75, 87);
    g.lineTo(27, 48);
    g.lineTo(14, 22);
    g.moveTo(30, 32);
    g.lineTo(78, 79);
    stroke(g, INK.edge, 6);
  },
  "entry-menu": (g: Ctx) => {
    poly(g, SUGAR, [23, 11, 83, 25, 68, 90, 8, 76]);
    line(g, BERRY.edge, 6, [29, 31, 68, 40]);
    line(g, INK.edge, 4, [25, 47, 64, 56]);
    line(g, INK.edge, 4, [21, 61, 54, 69]);
  },
  "entry-meal-together": (g: Ctx) => {
    inset(g, 0, 4, 0.48, fly);
    inset(g, 52, 4, 0.48, fly);
    drop(g, HONEY, 50, 69, 17);
  },
  "entry-bump": (g: Ctx) => {
    inset(g, 10, 40, 0.55, fly);
    inset(g, 36, 11, 0.53, fly);
    star(g, false, 78, 26, 11);
  },
  "entry-ride": (g: Ctx) => {
    inset(g, 17, 21, 0.8, chapters["chapter-hand"]);
    inset(g, 7, 5, 0.53, fly);
  },
  "entry-forward": (g: Ctx) => {
    inset(g, 1, 13, 0.69, fly);
    inset(g, 50, 26, 0.5, (ctx) => arrow(ctx, -Math.PI / 4, AQUA));
  },
  "entry-backward": (g: Ctx) => {
    inset(g, 29, 13, 0.69, fly);
    inset(g, 1, 27, 0.5, (ctx) => arrow(ctx, -3 * Math.PI / 4, SKY));
  },
  "entry-sleep-rain": (g: Ctx) => {
    inset(g, 6, 27, 0.73, fly);
    drop(g, WATER, 18, 27, 11);
    drop(g, SKY, 81, 38, 14);
  },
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

function firstStamp(g: Ctx) {
  poly(g, BERRY, [30, 52, 51, 57, 38, 90, 30, 81, 19, 84]);
  poly(g, BERRY, [70, 52, 49, 57, 62, 90, 70, 81, 81, 84]);

  g.beginPath();
  g.moveTo(50, 15);
  for (let i = 0; i < 10; i++) {
    const petal = (i + 0.5) * Math.PI / 5 - Math.PI / 2;
    const valley = (i + 1) * Math.PI / 5 - Math.PI / 2;
    g.quadraticCurveTo(
      50 + 42 * Math.cos(petal), 42 + 42 * Math.sin(petal),
      50 + 27 * Math.cos(valley), 42 + 27 * Math.sin(valley),
    );
  }
  g.closePath();
  paint(g, GOLDEN);
  oval(g, HONEY, 50, 42, 22);
  line(g, HONEY.edge, 6, [43, 38, 51, 32, 51, 53]);
  line(g, HONEY.edge, 6, [44, 53, 58, 53]);
  gloss(g, 42, 26, 5, 2, -0.43);
}

export const stamps = {
  "stamp-first": firstStamp,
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
  // A day done: a sun with three ticks across it, one for each of the day's sightings. Never a clock: nothing here runs out.
  "stamp-today": (g: Ctx) => {
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4 + Math.PI / 8;
      line(g, HONEY.edge, 7, [50 + 33 * Math.cos(a), 50 + 33 * Math.sin(a), 50 + 43 * Math.cos(a), 50 + 43 * Math.sin(a)]);
    }
    oval(g, HONEY, 50, 50, 27);
    for (const x of [33, 50, 67]) line(g, HONEY.edge, 6, [x - 7, 50, x - 2, 56, x + 6, 44]);
    gloss(g, 41, 34, 6, 2.5, -0.5);
  },
} as const;
