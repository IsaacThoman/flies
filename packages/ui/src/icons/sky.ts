import { AQUA, BERRY, GOLDEN, HONEY, NIGHT, SKY, SUGAR, WATER, WHITE } from "./palette.ts";
import type { Hue } from "./palette.ts";
import { box, gloss, line, oval, paint, poly } from "./shapes.ts";
import type { Ctx } from "./shapes.ts";

export function sun(g: Ctx, x = 50, y = 50, r = 23, hue = HONEY) {
  g.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4;
    const dx = Math.cos(a);
    const dy = Math.sin(a);
    g.moveTo(x + dx * (r + 7), y + dy * (r + 7));
    g.lineTo(x + dx * (r + 14), y + dy * (r + 14));
  }
  g.lineWidth = 5;
  g.strokeStyle = hue.edge;
  g.stroke();
  oval(g, hue, x, y, r);
  gloss(g, x - r * 0.31, y - r * 0.53, r * 0.32, r * 0.14);
}

export function moon(g: Ctx, hue: Hue = HONEY) {
  g.beginPath();
  g.moveTo(60, 13);
  g.bezierCurveTo(38, 30, 53, 68, 85, 64);
  g.bezierCurveTo(77, 83, 57, 91, 38, 84);
  g.bezierCurveTo(1, 71, 10, 15, 53, 12);
  g.quadraticCurveTo(56, 12, 60, 13);
  paint(g, hue);
  gloss(g, 31, 35, 8, 3, -0.94);
}

export function cloud(g: Ctx, y = 50, hue: Hue = SUGAR) {
  g.beginPath();
  g.moveTo(28, y + 20);
  g.bezierCurveTo(5, y + 20, 7, y - 9, 28, y - 9);
  g.bezierCurveTo(31, y - 32, 67, y - 36, 74, y - 7);
  g.bezierCurveTo(93, y - 11, 96, y + 20, 73, y + 20);
  g.closePath();
  paint(g, hue);
  gloss(g, 44, y - 15, 8, 3, -0.4);
}

export function partlySunny(g: Ctx) {
  sun(g, 60, 34, 16);
  cloud(g, 59);
}

export function clock(g: Ctx, away = false) {
  const x = away ? 43 : 50;
  const r = away ? 30 : 35;
  oval(g, SUGAR, x, 50, r);
  line(g, SKY.edge, 6, [x, 31, x, 50, x + 13, 55]);
  gloss(g, x - 13, 31);
  if (away) {
    poly(g, AQUA, [63, 61, 77, 61, 77, 52, 91, 67, 77, 82, 77, 73, 63, 73]);
  }
}

function horizon(g: Ctx, hue: Hue, motion: -1 | 0 | 1) {
  g.beginPath();
  g.moveTo(23, 65);
  g.bezierCurveTo(23, 30, 77, 30, 77, 65);
  g.closePath();
  paint(g, hue);
  gloss(g, 41, 48, 8, 3, -0.45);
  line(g, NIGHT.edge, 5, [13, 66, 87, 66]);
  line(g, NIGHT.edge, 4, [31, 80, 69, 80]);
  if (motion === 0) return;
  const tip = motion < 0 ? 13 : 34;
  line(g, hue.edge, 4, [50, tip - 17 * motion, 50, tip]);
  line(g, hue.edge, 4, [41, tip - 8 * motion, 50, tip, 59, tip - 8 * motion]);
}

function rain(g: Ctx, heavy: boolean) {
  cloud(g, 39, heavy ? SKY : SUGAR);
  g.beginPath();
  for (let x = 33; x <= 75; x += 14) {
    g.moveTo(x, 67);
    g.lineTo(x - 7, heavy ? 86 : 77);
  }
  g.strokeStyle = SKY.edge;
  g.lineWidth = heavy ? 6 : 4.5;
  g.stroke();
}

export const times = {
  "time-now": clock,
  "time-morning": (g: Ctx) => horizon(g, HONEY, -1),
  "time-noon": sun,
  "time-golden": (g: Ctx) => horizon(g, GOLDEN, 0),
  "time-dusk": (g: Ctx) => horizon(g, BERRY, 1),
  "time-night": (g: Ctx) => {
    moon(g, NIGHT);
    poly(g, HONEY, [74, 13, 77, 23, 87, 27, 77, 31, 74, 41, 70, 31, 61, 27, 70, 23]);
  },
} as const;

export const weather = {
  "weather-now": (g: Ctx) => {
    box(g, SUGAR, 38, 13, 24, 61, 12);
    oval(g, SUGAR, 50, 71, 15);
    line(g, BERRY.edge, 8, [50, 36, 50, 70]);
    oval(g, BERRY, 50, 71, 8);
    line(g, SKY.edge, 4, [63, 27, 75, 27]);
    line(g, SKY.edge, 4, [63, 41, 72, 41]);
    gloss(g, 46, 24, 2, 5, 0);
  },
  "weather-clear": sun,
  "weather-overcast": (g: Ctx) => cloud(g, 54, SKY),
  "weather-mist": (g: Ctx) => {
    cloud(g, 39);
    line(g, WATER.edge, 5, [15, 69, 69, 69]);
    line(g, WATER.edge, 5, [32, 81, 84, 81]);
  },
  "weather-rain": (g: Ctx) => rain(g, false),
  "weather-heavy-rain": (g: Ctx) => rain(g, true),
  "weather-storm": (g: Ctx) => {
    cloud(g, 39, NIGHT);
    poly(g, HONEY, [52, 47, 69, 47, 56, 63, 68, 63, 41, 89, 47, 70, 36, 70]);
  },
  "weather-snow": (g: Ctx) => {
    cloud(g, 37);
    line(g, SKY.edge, 4.5, [50, 59, 50, 88]);
    line(g, SKY.edge, 4.5, [37, 66, 63, 81]);
    line(g, SKY.edge, 4.5, [63, 66, 37, 81]);
    gloss(g, 50, 73, 3, 3);
  },
  "weather-sleet": (g: Ctx) => {
    cloud(g, 36, WATER);
    line(g, SKY.edge, 5, [34, 63, 26, 76]);
    line(g, SKY.edge, 5, [57, 65, 49, 78]);
    oval(g, SUGAR, 36, 83, 4);
    oval(g, SUGAR, 67, 74, 4);
  },
} as const;

export function eye(g: Ctx) {
  g.beginPath();
  g.moveTo(11, 50);
  g.bezierCurveTo(31, 18, 68, 16, 89, 50);
  g.bezierCurveTo(70, 81, 31, 82, 11, 50);
  g.closePath();
  paint(g, SUGAR);
  oval(g, AQUA, 50, 50, 16);
  oval(g, NIGHT, 50, 50, 7);
  gloss(g, 44, 44, 4, 4);
}

export function sparkle(g: Ctx, x = 50, y = 50, r = 35) {
  g.beginPath();
  g.moveTo(x, y - r);
  g.quadraticCurveTo(x + r * 0.22, y - r * 0.2, x + r, y);
  g.quadraticCurveTo(x + r * 0.22, y + r * 0.22, x, y + r);
  g.quadraticCurveTo(x - r * 0.22, y + r * 0.22, x - r, y);
  g.quadraticCurveTo(x - r * 0.22, y - r * 0.2, x, y - r);
  paint(g, HONEY);
  line(g, WHITE, 4, [x - r * 0.25, y - 2, x - 3, y - r * 0.29]);
}
