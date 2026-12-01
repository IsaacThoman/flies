import { font } from "../draw.ts";
import { AQUA, BERRY, HONEY, INK, LEAF, NIGHT, SKY, SUGAR } from "./palette.ts";
import type { Hue } from "./palette.ts";
import { fingertip } from "./ring.ts";
import { box, gloss, inset, line, oval, paint, poly, stroke } from "./shapes.ts";
import type { Ctx } from "./shapes.ts";

function label(g: Ctx, value: string, size: number, y = 51) {
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.font = font(size);
  g.fillStyle = INK.edge;
  g.fillText(value, 50, y);
}

function clickpad(g: Ctx) {
  oval(g, SKY, 50, 50, 35);
  oval(g, SUGAR, 50, 50, 23);
  g.beginPath();
  g.arc(50, 50, 16, 0, Math.PI * 2);
  stroke(g, AQUA.edge, 3.5);
  oval(g, AQUA, 50, 50, 8);
  gloss(g, 34, 27, 6, 2.5, -0.55);
  gloss(g, 48, 48, 3.5, 1.8);
}

function direction(g: Ctx, angle: number) {
  // Offset the pad away from the arrow so both fit in the same square as Click.
  const x = 50 - 8 * Math.cos(angle);
  const y = 50 - 8 * Math.sin(angle);
  oval(g, SKY, x, y, 30);
  oval(g, SUGAR, x, y, 17);
  gloss(g, x - 15, y - 18, 5, 2.2, -0.55);
  g.beginPath();
  g.arc(x, y, 26, angle - 0.82, angle + 0.82);
  stroke(g, AQUA.edge, 14);
  stroke(g, AQUA.fill, 9);
  g.translate(x, y);
  g.rotate(angle);
  poly(g, AQUA, [39, -10, 55, 0, 39, 10]);
}

function remoteButton(g: Ctx) {
  oval(g, INK, 50, 50, 35);
  gloss(g, 33, 28, 7, 2.5, -0.5);
}

function faceButton(g: Ctx, letter: string, hue: Hue) {
  oval(g, hue, 50, 50, 35);
  label(g, letter, 44, 51);
  gloss(g, 36, 27, 7, 2.5, -0.47);
}

function stick(g: Ctx, right: boolean) {
  const x = right ? 65 : 35;
  box(g, SUGAR, 12, 54, 76, 29, 12);
  oval(g, INK, 100 - x, 68, 10);
  box(g, INK, x - 8, 36, 16, 35, 6);
  oval(g, SKY, x, 34, 20, 15);
  gloss(g, x - 6, 29, 6, 2);
}

function keycap(g: Ctx, name: string, size: number) {
  box(g, SKY, 10, 25, 80, 54, 11);
  box(g, SUGAR, 10, 21, 80, 50, 11);
  label(g, name, size, 49);
  gloss(g, 28, 29, 7, 2);
}

export const controls = {
  remote: (g: Ctx) => {
    box(g, INK, 29, 10, 42, 80, 12);
    oval(g, SKY, 50, 32, 14);
    oval(g, SUGAR, 50, 32, 6);
    oval(g, AQUA, 42, 55, 3.5);
    oval(g, SUGAR, 58, 55, 3.5);
    line(g, SUGAR.fill, 4, [42, 68, 42, 77]);
    line(g, SUGAR.fill, 4, [58, 68, 58, 77]);
    gloss(g, 43, 23, 4, 2);
  },
  "remote-click": clickpad,
  "remote-hold-up": (g: Ctx) => {
    oval(g, SKY, 50, 55, 31);
    oval(g, SUGAR, 50, 55, 17);
    g.beginPath();
    g.arc(50, 55, 25, -2.12, -1.02);
    stroke(g, AQUA.edge, 9);
    g.beginPath();
    g.arc(50, 28, 17, 0, Math.PI * 2);
    stroke(g, AQUA.edge, 4);
    g.beginPath();
    g.arc(50, 28, 17, -Math.PI / 2, Math.PI * 0.8);
    stroke(g, AQUA.fill, 4);
    line(g, INK.edge, 4, [43, 30, 50, 23, 57, 30]);
  },
  "remote-swipe": (g: Ctx) => {
    box(g, SKY, 12, 21, 76, 58, 17);
    poly(g, AQUA, [24, 52, 43, 33, 43, 43, 64, 43, 64, 33, 80, 52, 64, 68, 64, 58, 43, 58, 43, 68]);
    gloss(g, 30, 32, 5, 2);
  },
  "remote-back": (g: Ctx) => {
    remoteButton(g);
    line(g, SUGAR.fill, 8, [54, 35, 38, 50, 54, 65]);
  },
  "remote-play-pause": (g: Ctx) => {
    remoteButton(g);
    poly(g, SUGAR, [30, 36, 30, 64, 49, 50]);
    line(g, SUGAR.fill, 6, [59, 39, 59, 61]);
    line(g, SUGAR.fill, 6, [70, 39, 70, 61]);
  },
  "remote-up": (g: Ctx) => direction(g, -Math.PI / 2),
  "remote-down": (g: Ctx) => direction(g, Math.PI / 2),
  "remote-left": (g: Ctx) => direction(g, Math.PI),
  "remote-right": (g: Ctx) => direction(g, 0),
  "pad-a": (g: Ctx) => faceButton(g, "A", LEAF),
  "pad-b": (g: Ctx) => faceButton(g, "B", BERRY),
  "pad-x": (g: Ctx) => faceButton(g, "X", SKY),
  "pad-y": (g: Ctx) => faceButton(g, "Y", HONEY),
  "pad-dpad": (g: Ctx) => {
    poly(g, INK, [36, 13, 64, 13, 64, 36, 87, 36, 87, 64, 64, 64, 64, 87, 36, 87, 36, 64,
      13, 64, 13, 36, 36, 36]);
    oval(g, NIGHT, 50, 50, 11);
    poly(g, SUGAR, [43, 29, 50, 21, 57, 29]);
    gloss(g, 24, 42, 5, 2, 0);
  },
  "pad-stick-left": (g: Ctx) => stick(g, false),
  "pad-stick-right": (g: Ctx) => stick(g, true),
  "pad-trigger": (g: Ctx) => {
    g.beginPath();
    g.moveTo(21, 40);
    g.quadraticCurveTo(21, 19, 39, 19);
    g.lineTo(69, 19);
    g.quadraticCurveTo(81, 19, 81, 31);
    g.lineTo(81, 60);
    g.quadraticCurveTo(80, 79, 60, 81);
    g.quadraticCurveTo(67, 51, 37, 51);
    g.lineTo(21, 51);
    g.closePath();
    paint(g, INK);
    box(g, SKY, 24, 29, 49, 18, 7);
    gloss(g, 37, 34, 7, 2);
  },
  "key-enter": (g: Ctx) => keycap(g, "Enter", 24),
  "key-escape": (g: Ctx) => keycap(g, "Esc", 28),
  "key-tab": (g: Ctx) => keycap(g, "Tab", 28),
  "key-space": (g: Ctx) => keycap(g, "Space", 23),
  "key-arrows": (g: Ctx) => {
    box(g, SUGAR, 37, 17, 26, 28, 5);
    box(g, SUGAR, 10, 52, 26, 28, 5);
    box(g, SUGAR, 37, 52, 26, 28, 5);
    box(g, SUGAR, 64, 52, 26, 28, 5);
    poly(g, SKY, [45, 34, 50, 28, 55, 34]);
    poly(g, SKY, [26, 61, 20, 66, 26, 71]);
    poly(g, SKY, [45, 64, 50, 70, 55, 64]);
    poly(g, SKY, [74, 61, 80, 66, 74, 71]);
    gloss(g, 47, 22, 4, 1.5);
  },
  mouse: (g: Ctx) => {
    box(g, SUGAR, 23, 13, 54, 74, 27);
    line(g, SKY.edge, 4.5, [25, 46, 75, 46]);
    box(g, SKY, 44, 22, 12, 17, 6);
    gloss(g, 35, 57, 3, 6, 0);
  },
  // The buttons that use what's in hand, as a hint shows them in the world: the remote with its clickpad lit, the
  // mouse with its button lit, and a tap spreading from where a finger touches (not a finger, which the Ring's
  // Fingertip already is).
  "remote-press": (g: Ctx) => {
    box(g, INK, 29, 10, 42, 80, 12);
    g.beginPath();
    g.arc(50, 32, 20, 0, Math.PI * 2);
    stroke(g, AQUA.fill, 3);
    oval(g, AQUA, 50, 32, 14);
    oval(g, SUGAR, 50, 32, 5);
    oval(g, SKY, 42, 57, 3.5);
    oval(g, SUGAR, 58, 57, 3.5);
    line(g, SUGAR.fill, 4, [42, 69, 42, 78]);
    line(g, SUGAR.fill, 4, [58, 69, 58, 78]);
    gloss(g, 43, 23, 4, 2);
  },
  "mouse-click": (g: Ctx) => {
    box(g, SUGAR, 23, 13, 54, 74, 27);
    // The left button: the body's rounded top, left of the middle, down to where the buttons end.
    g.beginPath();
    g.moveTo(25, 46);
    g.arc(50, 40, 25, Math.PI, Math.PI * 1.5);
    g.lineTo(50, 46);
    g.closePath();
    g.fillStyle = AQUA.fill;
    g.fill();
    line(g, SKY.edge, 4.5, [25, 46, 75, 46]);
    line(g, SKY.edge, 3.5, [50, 15, 50, 46]);
    gloss(g, 35, 57, 3, 6, 0);
  },
  tap: (g: Ctx) => {
    g.globalAlpha = 0.55;
    g.beginPath();
    g.arc(50, 50, 40, 0, Math.PI * 2);
    stroke(g, AQUA.fill, 4);
    g.globalAlpha = 1;
    g.beginPath();
    g.arc(50, 50, 28, 0, Math.PI * 2);
    stroke(g, AQUA.edge, 5);
    oval(g, AQUA, 50, 50, 15);
    gloss(g, 44, 43, 5, 2.2, -0.5);
  },
  touch: (g: Ctx) => {
    oval(g, AQUA, 36, 70, 26, 15);
    oval(g, SUGAR, 36, 70, 15, 7);
    inset(g, 2, 1, 0.85, fingertip);
    gloss(g, 24, 73, 4, 2);
  },
} as const;

