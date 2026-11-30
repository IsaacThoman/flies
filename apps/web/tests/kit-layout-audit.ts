import assert from "node:assert/strict";
import { Card, HitMap, SIZE, Sprite, TYPE, Target } from "@fly/ui";
import type { Quad, UiLayer } from "@fly/ui";
import type { Frame } from "../src/display.ts";
import type { Rect } from "../src/ui/layout.ts";
import { measuredCanvas, writtenOn } from "./canvas.ts";
import { nunitoWidth } from "./layout-font.ts";
import { outsideSafe, quadOverflows } from "./tv-safe-bounds.ts";

const overlap = (a: Rect, b: Rect) =>
  Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 2 &&
  Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 2;

const contains = (a: Rect, b: Rect) =>
  a.x <= b.x + 1 && a.y <= b.y + 1 && a.x + a.w >= b.x + b.w - 1 && a.y + a.h >= b.y + b.h - 1;

function project(q: Quad, x: number, y: number, w: number, h: number): Rect {
  const left = q.wx + q.wa * x + q.wc * y;
  const top = q.wy + q.wb * x + q.wd * y;
  const ax = q.wa * w, bx = q.wc * h, ay = q.wb * w, by = q.wd * h;
  return {
    x: left + Math.min(0, ax) + Math.min(0, bx), y: top + Math.min(0, ay) + Math.min(0, by),
    w: Math.abs(ax) + Math.abs(bx), h: Math.abs(ay) + Math.abs(by),
  };
}

// Names and metadata in single-line cards retain their full accessible text.
const nameEllipsis = /^(?:fly-book:(?:profile-name|heading|fly-book-fly-\d+:name)|name:name-field:text|album:facts|notebook:book:entry:\d+:caption|home:footer|online:room:[^:]+:row)$/;
// Scroll and swipe shields share space with their children and pagers.
const shield = /^(?:places:shade|places:panel|places:grid|album:grid|book:entries|stamps|palette|in-hand)$/;

const under = (q: Quad, root: Quad) => {
  for (let item: Quad | null = q; item; item = item.parent) if (item === root) return true;
  return false;
};

export function auditLayout(layer: UiLayer, frame: Frame, where: string, root?: Quad) {
  const members = root ? layer.quads.filter((q) => under(q, root)) : layer.quads;
  const quads = members.map((q) => ({
    ...q,
    name: q === layer.legacy ? "legacy overlay" : "image" in q
      ? (q.image as { name: string }).name : `${q.constructor.name} in ${q.parent?.constructor.name}`,
  }));
  const { checked, failures } = quadOverflows(quads, frame);
  assert.ok(checked > 0, `${where} should have visible kit geometry`);
  const problems = failures.map(({ name, rect }) => `outside safe area: ${name} ${JSON.stringify(rect)}`);
  const targets: { id: string; rect: Rect }[] = [];
  const texts: { name: string; rect: Rect; text: string; q: Quad }[] = [];
  for (const q of members) {
    if (q.culled || q.wOpacity < 0.05 || q.w <= 0 || q.h <= 0) continue;
    const target = (id: string, x: number, y: number, w: number, h: number) => {
      if (shield.test(id)) return;
      const rect = project(q, x, y, w, h);
      const clip = { x: q.cx0, y: q.cy0, w: q.cx1 - q.cx0, h: q.cy1 - q.cy0 };
      // The leading and trailing rows of a scroll viewport are intentionally clipped.
      if (!contains(clip, rect)) return;
      targets.push({ id, rect });
      const minimum = frame.coarse ? SIZE.target : 24;
      if (Math.min(w, h) + 0.5 < minimum)
        problems.push(`small target ${id}: ${w.toFixed(1)}×${h.toFixed(1)}`);
      if (outsideSafe(rect, frame)) problems.push(`unsafe target: ${id}`);
    };
    if (q instanceof Target) {
      const hit = q.hits.get(0);
      if (q.hittable && hit?.id) target(hit.id, 0, 0, q.w, q.h);
    }
    if (!(q instanceof Card)) continue;
    const hits = new HitMap();
    const g = measuredCanvas(nunitoWidth);
    q.image.paint(g, q.image.w, q.image.h, hits);
    for (const line of writtenOn(g)) {
      if (!line.text) continue;
      const { text, x, y, size, width, align } = line;
      const left = align === "center" ? x - width / 2 : align === "right" || align === "end" ? x - width : x;
      const rect = { x: left, y: y - size * 0.44, w: width, h: size * 0.88 };
      const name = q.image.name;
      if (!name.startsWith("why:") && size + 0.01 < TYPE.min) problems.push(`small type ${name}: ${text}`);
      const roomTitle = name === "visit:title" && where === "Visit / joined table";
      if (text.endsWith("…") && !nameEllipsis.test(name) && !roomTitle) problems.push(`ellipsis ${name}: ${text}`);
      if (!contains({ x: 0, y: 0, w: q.image.w, h: q.image.h }, rect))
        problems.push(`clipped text ${name}: ${text}`);
      const bounds = project(q, rect.x, rect.y, rect.w, rect.h);
      if (contains({ x: q.cx0, y: q.cy0, w: q.cx1 - q.cx0, h: q.cy1 - q.cy0 }, bounds)) {
        if (outsideSafe(bounds, frame)) problems.push(`unsafe text ${name}: ${text}`);
        texts.push({ name, text, q, rect: bounds });
      }
    }
    if (!q.hittable) continue;
    for (let i = 0; i < hits.count; i++) {
      const hit = hits.get(i)!;
      if (hit.id) target(hit.id, hit.x, hit.y, hit.w, hit.h);
    }
  }
  for (const [i, a] of targets.entries()) for (const b of targets.slice(i + 1)) {
    if (a.id !== b.id && overlap(a.rect, b.rect))
      problems.push(`overlapping targets: ${a.id} / ${b.id}`);
  }
  for (const [i, a] of texts.entries()) for (const b of texts.slice(i + 1)) {
    if (overlap(a.rect, b.rect)) problems.push(`overlapping text: ${a.name} (${a.text}) / ${b.name} (${b.text})`);
  }
  for (const q of members) {
    if (!(q instanceof Sprite) || q.culled || q.wOpacity < 0.05) continue;
    const art = q.image.name;
    const bounds = project(q, 0, 0, q.w, q.h);
    for (const { name, text, rect, q: label } of texts) {
      const photo = art === "test wide photo" && name === "notebook:detail";
      const groupLock = art === "icon:lock" && q.parent === label.parent && name.startsWith("build-mode:group-");
      if ((photo || groupLock) && overlap(bounds, rect))
        problems.push(`art covers text ${name}: ${text}`);
    }
  }
  const unique = [...new Set(problems)];
  assert.deepEqual(unique, [], where);
}
