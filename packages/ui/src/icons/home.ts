import { fly } from "./activity.ts";
import { controls } from "./controls.ts";
import { foodPair } from "./food.ts";
import { book } from "./notebook.ts";
import { AQUA, BERRY, HONEY, INK, NIGHT, SKY, SUGAR, WATER } from "./palette.ts";
import { album, globe, table } from "./places.ts";
import { box, gloss, inset, line, oval, paint, poly } from "./shapes.ts";
import type { Ctx } from "./shapes.ts";
import { eye, moon } from "./sky.ts";

function tv(g: Ctx) {
  line(g, INK.edge, 6, [38, 84, 62, 84]);
  line(g, INK.edge, 6, [50, 73, 50, 83]);
  box(g, INK, 11, 19, 78, 57, 10);
  box(g, WATER, 19, 27, 62, 41, 6);
}

function pinnedPostcard(g: Ctx) {
  box(g, SUGAR, 10, 24, 80, 55, 8);
  box(g, HONEY, 64, 31, 17, 17, 3);
  line(g, SUGAR.fill, 4, [69, 42, 76, 42]);
  line(g, SUGAR.edge, 3.5, [48, 35, 48, 69]);
  line(g, SKY.edge, 4, [56, 57, 80, 57]);
  line(g, SKY.edge, 4, [56, 66, 73, 66]);

  g.beginPath();
  g.moveTo(30, 66);
  g.bezierCurveTo(26, 55, 14, 47, 14, 35);
  g.bezierCurveTo(14, 14, 46, 14, 46, 35);
  g.bezierCurveTo(46, 47, 34, 55, 30, 66);
  g.closePath();
  paint(g, BERRY, 4.5, "#dd5b76");
  oval(g, SUGAR, 30, 35, 6);
  gloss(g, 22, 27, 4, 2, -0.65);
}

function gear(g: Ctx) {
  g.beginPath();
  for (let i = 0; i < 32; i++) {
    const angle = (i - 0.5) * (Math.PI / 16);
    const radius = i % 4 < 2 ? 37 : 28;
    const x = 50 + radius * Math.cos(angle);
    const y = 50 + radius * Math.sin(angle);
    if (i === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  }
  g.closePath();
  g.moveTo(63, 50);
  g.ellipse(50, 50, 13, 13, 0, 0, -Math.PI * 2, true);
  g.closePath();
  paint(g, SKY);
  gloss(g, 33, 30, 7, 2.7, -0.5);
}

export const homeTiles = {
  "home-fly": fly,
  "home-notebook": book,
  "home-album": album,
  "home-places": pinnedPostcard,
  "home-lessons": (g: Ctx) => foodPair(g, true),
  "home-visit": (g: Ctx) => {
    inset(g, 9, 3, 0.82, globe);
    inset(g, 3, 42, 0.62, table);
    inset(g, 46, 42, 0.62, table);
  },
  "home-watch": (g: Ctx) => {
    tv(g);
    inset(g, 26, 23, 0.48, fly);
    gloss(g, 26, 32, 4, 2);
  },
  "home-settings": gear,
} as const;

export const settings = {
  "settings-screensaver": (g: Ctx) => {
    inset(g, 21, 25, 0.79, tv);
    inset(g, 39, 42, 0.42, fly);
    inset(g, 2, 1, 0.52, moon);
    poly(g, SKY, [48, 10, 66, 10, 66, 15, 56, 25, 66, 25, 66, 30, 48, 30, 48, 25, 58, 15, 48, 15]);
  },
  "settings-display": (g: Ctx) => {
    tv(g);
    box(g, NIGHT, 52, 27, 29, 19, 4);
    gloss(g, 61, 33, 4, 1.6, 0);
    inset(g, 14, 29, 0.5, eye);
  },
  "settings-controls": (g: Ctx) => {
    inset(g, -17, 0, 1, controls.remote);
    box(g, SUGAR, 59, 48, 34, 24, 8);
    line(g, INK.edge, 4, [68, 56, 68, 64]);
    line(g, INK.edge, 4, [64, 60, 72, 60]);
    oval(g, AQUA, 83, 60, 4);
  },
  "settings-about": (g: Ctx) => {
    oval(g, SKY, 50, 50, 36);
    oval(g, SUGAR, 50, 32, 5);
    box(g, SUGAR, 45, 45, 10, 25, 5);
    gloss(g, 30, 28, 6, 2.7, -0.6);
  },
} as const;
