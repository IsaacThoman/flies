import type { PieceKind } from "@fly/world";

type BlueprintPiece = readonly [kind: PieceKind, x: number, z: number, turns?: number];

export const BLUEPRINT_IDS = ["blueprint-path", "blueprint-garden", "blueprint-maze", "blueprint-feeding-station"] as const;
export type BlueprintId = (typeof BLUEPRINT_IDS)[number];

/** Offsets are in mm; the optional local angle is in eighths of a turn. */
export const BLUEPRINTS: Readonly<Record<BlueprintId, readonly BlueprintPiece[]>> = {
  "blueprint-path": [
    ["tile-blue", 0, -15],
    ["tile-yellow", 0, 0],
    ["tile-red", 0, 15],
  ],
  "blueprint-garden": [
    ["leaf", 0, 0, 2],
    ["crumb", -12.5, -10],
    ["crumb", 12.5, 10, 2],
    ["tile-yellow", 0, 22.5],
  ],
  "blueprint-maze": [
    ["wall", -15, -7.5, 2],
    ["wall", -15, 12.5, 2],
    ["wall", 15, -12.5, 2],
    ["wall", 15, 7.5, 2],
    ["wall", -2.5, 2.5],
    ["wall", 2.5, -7.5],
  ],
  "blueprint-feeding-station": [
    ["dish-blue", -12.5, 0],
    ["dish-yellow", 12.5, 0],
    ["tile-yellow", 0, 17.5],
  ],
};

export const isBlueprintId = (id: string): id is BlueprintId => Object.hasOwn(BLUEPRINTS, id);
