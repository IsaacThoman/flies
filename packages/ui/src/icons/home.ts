import { fly } from "./activity.ts";
import { foodPair } from "./food.ts";
import { book } from "./notebook.ts";
import { AQUA, HONEY, INK, NIGHT, SKY, SUGAR, WATER } from "./palette.ts";
import { album, globe, postcard, table } from "./places.ts";
import { box, gloss, inset, line, oval, paint } from "./shapes.ts";
import type { Ctx } from "./shapes.ts";
import { eye, moon } from "./sky.ts";

function tv(g: Ctx) {
  line(g, INK.edge, 6, [38, 84, 62, 84]);
  line(g, INK.edge, 6, [50, 73, 50, 83]);
  box(g, INK, 11, 19, 78, 57, 10);
  box(g, WATER, 19, 27, 62, 41, 6);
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
  "home-places": postcard,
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
    tv(g);
    inset(g, 27, 27, 0.44, (ctx) => moon(ctx, NIGHT));
    gloss(g, 26, 32, 4, 2);
  },
  "settings-display": (g: Ctx) => {
    tv(g);
    inset(g, 23, 20, 0.54, eye);
  },
  "settings-controls": (g: Ctx) => {
    g.beginPath();
    g.moveTo(29, 29);
    g.lineTo(71, 29);
    g.bezierCurveTo(88, 29, 89, 52, 90, 65);
    g.bezierCurveTo(91, 81, 78, 85, 68, 71);
    g.lineTo(61, 64);
    g.lineTo(39, 64);
    g.lineTo(32, 71);
    g.bezierCurveTo(22, 85, 9, 81, 10, 65);
    g.bezierCurveTo(11, 52, 12, 29, 29, 29);
    g.closePath();
    paint(g, SUGAR);
    line(g, SKY.edge, 6, [31, 43, 31, 59]);
    line(g, SKY.edge, 6, [23, 51, 39, 51]);
    oval(g, AQUA, 65, 51, 5);
    oval(g, HONEY, 77, 46, 5);
    gloss(g, 49, 38, 7, 2);
  },
  "settings-about": (g: Ctx) => {
    oval(g, SKY, 50, 50, 36);
    oval(g, SUGAR, 50, 32, 5);
    box(g, SUGAR, 45, 45, 10, 25, 5);
    gloss(g, 30, 28, 6, 2.7, -0.6);
  },
} as const;
