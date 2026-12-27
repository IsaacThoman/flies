import { AQUA, BERRY, COFFEE, HONEY, HONEY_SHADE, JAM, LEAF, SUGAR, SUGAR_SHADE, WATER, WATER_SHADE, WHITE } from "./palette.ts";
import type { Hue } from "./palette.ts";
import { box, gloss, inset, line, oval, paint, poly, stroke } from "./shapes.ts";
import type { Ctx } from "./shapes.ts";

export function dish(g: Ctx, hue: Hue) {
  g.beginPath();
  g.moveTo(11, 46);
  g.bezierCurveTo(15, 81, 85, 81, 89, 46);
  g.closePath();
  paint(g, hue);
  oval(g, hue, 50, 46, 39, 19);
  oval(g, { fill: hue.edge, edge: hue.edge }, 50, 48, 25, 8);
  gloss(g, 37, 34, 10, 2.8, -0.2);
}

export function drop(g: Ctx, hue: Hue, x = 50, y = 53, r = 30) {
  g.beginPath();
  g.moveTo(x, y - 1.35 * r);
  g.bezierCurveTo(x + 5, y - 1.35 * r, x + r, y - 0.27 * r, x + r, y + 0.15 * r);
  g.bezierCurveTo(x + r, y + 1.3 * r, x - r, y + 1.3 * r, x - r, y + 0.15 * r);
  g.bezierCurveTo(x - r, y - 0.27 * r, x - 5, y - 1.35 * r, x, y - 1.35 * r);
  g.closePath();
  const shade = hue === HONEY ? HONEY_SHADE : WATER_SHADE;
  const body = g.createLinearGradient(x, y, x, y + r);
  body.addColorStop(0, hue.fill);
  body.addColorStop(1, shade);
  paint(g, hue, 4.5, body);
  gloss(g, x - r * 0.47, y + r * 0.06, r * 0.22, r * 0.105, -0.99);
}

export function cube(g: Ctx, stained = false) {
  g.beginPath();
  g.moveTo(14, 37);
  g.quadraticCurveTo(14, 32, 19, 29);
  g.lineTo(54, 15);
  g.quadraticCurveTo(59, 13, 64, 16);
  g.lineTo(82, 29);
  g.quadraticCurveTo(86, 32, 86, 37);
  g.lineTo(86, 64);
  g.quadraticCurveTo(86, 69, 81, 71);
  g.lineTo(47, 86);
  g.quadraticCurveTo(42, 88, 38, 85);
  g.lineTo(19, 72);
  g.quadraticCurveTo(14, 69, 14, 64);
  g.closePath();
  paint(g, SUGAR);
  g.beginPath();
  g.moveTo(84, 35);
  g.lineTo(43, 51);
  g.lineTo(43, 85);
  g.lineTo(83, 68);
  g.closePath();
  g.fillStyle = SUGAR_SHADE;
  g.fill();
  line(g, SUGAR.edge, 3.5, [16, 34, 43, 51, 84, 35]);
  line(g, SUGAR.edge, 3.5, [43, 51, 43, 85]);
  if (stained) {
    g.beginPath();
    g.moveTo(41, 35);
    g.bezierCurveTo(40, 28, 51, 27, 55, 24);
    g.bezierCurveTo(64, 22, 75, 30, 69, 35);
    g.bezierCurveTo(66, 39, 57, 37, 53, 41);
    g.quadraticCurveTo(41, 44, 41, 35);
    paint(g, COFFEE, 2.5);
  }
  gloss(g, 29, 32, 7, 3, -0.37);
}

export function berry(g: Ctx) {
  poly(g, LEAF, [38, 32, 31, 19, 46, 22, 53, 13, 60, 24, 74, 21, 65, 35]);
  oval(g, BERRY, 50, 68, 17, 16);
  oval(g, BERRY, 37, 54, 15, 16);
  oval(g, BERRY, 64, 54, 15, 16);
  oval(g, BERRY, 28, 41, 13, 14);
  oval(g, BERRY, 53, 38, 14, 14);
  oval(g, BERRY, 73, 42, 12, 13);
  oval(g, BERRY, 49, 56, 14, 14);
  gloss(g, 45, 51, 5, 3);
}

export function vial(g: Ctx) {
  g.beginPath();
  g.moveTo(36, 31);
  g.lineTo(36, 42);
  g.quadraticCurveTo(22, 50, 22, 63);
  g.lineTo(22, 76);
  g.quadraticCurveTo(22, 85, 32, 85);
  g.lineTo(68, 85);
  g.quadraticCurveTo(78, 85, 78, 76);
  g.lineTo(78, 63);
  g.quadraticCurveTo(78, 50, 64, 42);
  g.lineTo(64, 31);
  g.closePath();
  paint(g, AQUA);
  box(g, SUGAR, 31, 16, 38, 16, 5);
  drop(g, WATER, 50, 63, 13);
}

export function foodPair(g: Ctx, lesson = false) {
  inset(g, 0, 33, 0.67, cube);
  if (lesson) inset(g, 42, 4, 0.62, vial);
  else drop(g, HONEY, 71, 45, 18);
}

export const foods = {
  "food-sugar": cube,
  "food-honey": (g: Ctx) => drop(g, HONEY),
  "food-water": (g: Ctx) => drop(g, WATER),
  "food-berry": berry,
  "food-coffee": (g: Ctx) => {
    oval(g, COFFEE, 76, 52, 12, 12);
    box(g, SUGAR, 12, 31, 59, 47, 16);
    oval(g, COFFEE, 41.5, 33, 29.5, 11);
    gloss(g, 33, 32, 10, 2.8, -0.1);
  },
  "food-laced": (g: Ctx) => cube(g, true),
  "food-jam": (g: Ctx) => {
    g.beginPath();
    g.moveTo(14, 69);
    g.bezierCurveTo(14, 58, 27, 62, 29, 51);
    g.bezierCurveTo(30, 43, 44, 50, 47, 31);
    g.bezierCurveTo(65, 35, 59, 49, 73, 55);
    g.bezierCurveTo(87, 57, 91, 74, 79, 79);
    g.bezierCurveTo(65, 85, 32, 85, 19, 78);
    g.quadraticCurveTo(14, 75, 14, 69);
    paint(g, JAM);
    gloss(g, 44, 55, 8, 3, -0.6);
    oval(g, BERRY, 67, 69, 3);
  },
  "food-banana": (g: Ctx) => {
    g.beginPath();
    g.moveTo(16, 58);
    g.bezierCurveTo(39, 69, 68, 56, 72, 27);
    g.lineTo(73, 18);
    g.quadraticCurveTo(79, 15, 84, 21);
    g.bezierCurveTo(93, 58, 69, 86, 35, 80);
    g.quadraticCurveTo(16, 76, 16, 64);
    g.closePath();
    paint(g, HONEY);
    g.beginPath();
    g.moveTo(30, 72);
    g.quadraticCurveTo(63, 76, 76, 48);
    stroke(g, HONEY.edge, 3);
    gloss(g, 55, 64, 8, 2.5, -0.45);
  },
  "food-orange": (g: Ctx) => {
    g.beginPath();
    g.moveTo(9, 43);
    g.lineTo(91, 43);
    g.bezierCurveTo(89, 91, 12, 91, 9, 43);
    g.closePath();
    paint(g, { fill: "#f8a44e", edge: "#b8732c" });
    const flesh = { fill: "#ffd083", edge: "#e79a46" };
    g.beginPath();
    g.moveTo(17, 47);
    g.lineTo(83, 47);
    g.bezierCurveTo(77, 79, 22, 79, 17, 47);
    g.closePath();
    paint(g, flesh, 2);
    line(g, "#fff4cf", 2.5, [31, 69, 49, 47, 50, 75]);
    line(g, "#fff4cf", 2.5, [50, 47, 68, 69]);
    gloss(g, 38, 51, 9, 1.8);
  },
  "food-strawberry": (g: Ctx) => {
    g.beginPath();
    g.moveTo(24, 28);
    g.bezierCurveTo(5, 39, 33, 83, 50, 88);
    g.bezierCurveTo(68, 82, 94, 39, 75, 27);
    g.bezierCurveTo(64, 21, 41, 23, 24, 28);
    g.closePath();
    paint(g, { fill: "#ed747d", edge: "#9e3c58" });
    poly(g, LEAF, [25, 22, 45, 23, 50, 13, 56, 23, 76, 23, 59, 38, 48, 29, 35, 37]);
    for (const [x, y] of [[33, 48], [51, 45], [66, 46], [42, 62], [58, 63], [50, 75]]) {
      oval(g, { fill: "#ffe7a0", edge: "#9e3c58" }, x, y, 2, 3, -0.24);
    }
    gloss(g, 32, 41, 5, 2.3, -0.56);
  },
  "food-lemonade": (g: Ctx) => {
    poly(g, SUGAR, [24, 25, 78, 25, 69, 84, 33, 84]);
    poly(g, HONEY, [30, 46, 72, 46, 67, 80, 35, 80]);
    line(g, AQUA.edge, 3, [25, 24, 76, 24]);
    oval(g, HONEY, 73, 29, 14, 14);
    oval(g, SUGAR, 73, 29, 8, 8);
    line(g, HONEY.edge, 2.5, [68, 25, 78, 34]);
    gloss(g, 32, 55, 2.5, 10, -0.16);
  },
  "food-scent-drops": vial,
  "food-ketchup": (g: Ctx) => {
    const red = { fill: "#ec705b", edge: "#993f36" };
    g.beginPath();
    g.moveTo(37, 30);
    g.quadraticCurveTo(32, 45, 30, 71);
    g.quadraticCurveTo(29, 86, 41, 88);
    g.lineTo(59, 88);
    g.quadraticCurveTo(71, 86, 70, 71);
    g.quadraticCurveTo(68, 45, 63, 30);
    g.closePath();
    paint(g, red);
    box(g, JAM, 38, 22, 24, 12, 4);
    box(g, red, 45, 12, 10, 12, 3);
    oval(g, { fill: "#ffeace", edge: "#ac6749" }, 50, 61, 14, 18);
    oval(g, red, 50, 63, 8, 6);
    gloss(g, 37, 47, 3, 6, 0.2);
  },
  // A cruet of pale vinegar with a cork: the smell of acetic acid, which ketchup gives off too.
  "food-vinegar": (g: Ctx) => {
    const glass = { fill: "#e8f6f2", edge: "#5d8f86" };
    g.beginPath();
    g.moveTo(43, 24);
    g.lineTo(43, 40);
    g.quadraticCurveTo(29, 50, 29, 68);
    g.quadraticCurveTo(29, 88, 50, 88);
    g.quadraticCurveTo(71, 88, 71, 68);
    g.quadraticCurveTo(71, 50, 57, 40);
    g.lineTo(57, 24);
    g.closePath();
    paint(g, glass);
    g.beginPath();
    g.moveTo(32, 62);
    g.quadraticCurveTo(50, 57, 68, 62);
    g.quadraticCurveTo(70, 84, 50, 84);
    g.quadraticCurveTo(30, 84, 32, 62);
    g.closePath();
    paint(g, { fill: "#f1d27a", edge: "#b08a2c" }, 2.5);
    box(g, { fill: "#c99a62", edge: "#7c5a32" }, 41, 12, 18, 14, 4);
    gloss(g, 38, 58, 3, 8, 0.25);
  },
  "food-soda": (g: Ctx) => {
    box(g, AQUA, 29, 16, 42, 70, 8);
    oval(g, SUGAR, 50, 18, 20, 7);
    oval(g, WATER, 52, 18, 6, 2.5);
    g.beginPath();
    g.moveTo(35, 66);
    g.bezierCurveTo(50, 68, 49, 46, 65, 49);
    stroke(g, WHITE, 4);
    oval(g, { fill: WHITE, edge: AQUA.edge }, 43, 50, 4, 4);
    oval(g, { fill: WHITE, edge: AQUA.edge }, 57, 36, 3, 3);
    gloss(g, 35, 34, 2, 6);
  },
  "food-clear": (g: Ctx) => {
    box(g, COFFEE, 59, 11, 14, 48, 7);
    poly(g, HONEY, [52, 46, 73, 50, 81, 78, 31, 83, 35, 66]);
    line(g, HONEY.edge, 3, [50, 61, 43, 79]);
    line(g, HONEY.edge, 3, [63, 60, 61, 79]);
    line(g, WHITE, 4, [44, 60, 50, 53]);
    line(g, AQUA.edge, 4, [13, 71, 23, 68]);
  },
} as const;

