import { readFileSync } from "node:fs";

function advances(weight: number) {
  const font = readFileSync(new URL(`../src/ui/fonts/nunito-${weight}.ttf`, import.meta.url));
  const u16 = (at: number) => font.readUInt16BE(at);
  const u32 = (at: number) => font.readUInt32BE(at);
  const tables = new Map<string, number>();
  for (let i = 0; i < u16(4); i++) {
    const at = 12 + 16 * i;
    tables.set(font.toString("ascii", at, at + 4), u32(at + 8));
  }

  const units = u16(tables.get("head")! + 18);
  const metrics = u16(tables.get("hhea")! + 34);
  const hmtx = tables.get("hmtx")!;
  const cmap = tables.get("cmap")!;
  let mapping = 0;
  for (let i = 0; i < u16(cmap + 2); i++) {
    const at = cmap + u32(cmap + 8 + 8 * i);
    if (u16(at) === 4) { mapping = at; break; }
  }
  if (!mapping) throw new Error("Nunito has no Unicode BMP map");
  const count = u16(mapping + 6) / 2;
  const ends = mapping + 14;
  const starts = ends + 2 * count + 2;
  const deltas = starts + 2 * count;
  const offsets = deltas + 2 * count;
  const cache = new Map<string, number>();
  return (char: string) => {
    const saved = cache.get(char);
    if (saved !== undefined) return saved;
    const code = char.codePointAt(0)!;
    for (let i = 0; i < count; i++) {
      if (code > u16(ends + 2 * i)) continue;
      const start = u16(starts + 2 * i);
      if (code < start) break;
      const off = offsets + 2 * i;
      const range = u16(off);
      const index = range ? u16(off + range + 2 * (code - start)) : code;
      if (!index) break;
      const glyph = (index + u16(deltas + 2 * i)) & 0xffff;
      const advance = u16(hmtx + 4 * Math.min(glyph, metrics - 1)) / units;
      cache.set(char, advance);
      return advance;
    }
    return 0.65;
  };
}

const regular = advances(400);
const bold = advances(700);

// The layout needs glyph advances rather than rasterized pixels. Kerning is
// omitted so the fixture also works without a platform canvas or font loader.
export function nunitoWidth(text: string, size: number, weight: number) {
  let width = 0;
  const advance = weight >= 600 ? bold : regular;
  for (const char of text) width += advance(char);
  return width * size;
}
