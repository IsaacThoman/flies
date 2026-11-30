import { curvedSteps, fly, groom, perch, steps, wings } from "./activity.ts";
import { arrow, star } from "./actions.ts";
import { berry } from "./food.ts";
import { leaf } from "./kit.ts";
import { AQUA, BERRY, GOLDEN, HONEY, INK, LEAF, SKY, SUGAR, WATER, WHITE, WOOD } from "./palette.ts";
import { fingertip } from "./ring.ts";
import { box, gloss, inset, line, oval, paint, poly, stroke } from "./shapes.ts";
import type { Ctx } from "./shapes.ts";
import { clock, eye, partlySunny } from "./sky.ts";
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
  "chapter-feet": curvedSteps,
  "chapter-air": wings,
  "chapter-resting": (g: Ctx) => {
    inset(g, 9, 23, 0.82, leaf);
    inset(g, 14, 0, 0.68, fly);
  },
  "chapter-weather": partlySunny,
  "chapter-hand": fingertip,
  "chapter-together": twoFlies,
  "chapter-places": (g: Ctx) => {
    poly(g, SUGAR, [10, 29, 35, 21, 63, 31, 89, 22, 89, 72, 63, 81, 35, 72, 10, 81]);
    poly(g, LEAF, [11, 57, 27, 50, 46, 64, 35, 72, 11, 80], 2);
    line(g, SKY.edge, 2.5, [35, 22, 35, 72]);
    line(g, SKY.edge, 2.5, [63, 32, 63, 80]);
    line(g, AQUA.edge, 4, [18, 65, 36, 59, 53, 69, 75, 55]);
    oval(g, BERRY, 75, 47, 8, 9);
    gloss(g, 73, 44, 2.4, 1.6);
  },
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
  "stamp-today": (g: Ctx) => {
    inset(g, 3, 12, 0.8, clock);
    star(g, false, 72, 29, 17);
  },
} as const;
