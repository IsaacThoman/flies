// What the reward lane shows next, and what it lets go (docs/design.md,
// "Rewards"). A print belongs to its moment: it shows only while the player
// can still connect it to what they just saw, or it stays in the notebook as
// new. A stamp is pressed onto the next print; an unlock is something to use,
// so it always comes, in turn, whenever the lane is free.

import type { PieceKind } from "@fly/world";
import { ENTRY_BY_ID } from "../../notebook/catalog.ts";
import type { NotebookReward } from "../../notebook/notebook.ts";

/** Seconds after its moment that a print may still start: later, it is news in the notebook instead. */
export const FRESH = 20;
/** Seconds a print waits for its snapshot before it shows the entry's icon. */
export const PICTURE_WAIT = 6;
/** Seconds a stamp waits for a print to be pressed onto before it lands on a slip of its own. */
export const STAMP_WAIT = 25;

export type PrintItem = {
  readonly kind: "print";
  readonly sighting: string;
  readonly at: number;
  readonly day?: NotebookReward["day"];
  readonly rare?: true;
  /** The snapshot: undefined while it is being taken, null when there is none. */
  picture: HTMLImageElement | null | undefined;
  stamp: string | null;
  /** Other prints from the same few seconds, shown as a stack under this one. */
  more: number;
};
export type StampItem = { readonly kind: "stamp"; readonly stamp: string; readonly at: number };
/** What one moment unlocked, in one envelope. */
export type UnlockItem = { readonly kind: "unlock"; ids: readonly string[]; readonly at: number };
export type PieceItem = {
  readonly kind: "piece";
  readonly piece: PieceKind;
  readonly at: number;
  image: HTMLImageElement | null | undefined;
};
export type RewardItem = PrintItem | StampItem | UnlockItem | PieceItem;

function keepsPrint(item: PrintItem) {
  return !!item.day || item.rare;
}

export class RewardQueue {
  readonly #items: (PrintItem | UnlockItem)[] = [];
  readonly #pieces: PieceItem[] = [];
  readonly #stamps: { stamp: string; at: number }[] = [];

  get pending() {
    return this.#items.length > 0 || this.#stamps.length > 0 || this.#pieces.length > 0;
  }

  /** A grant as it happened. `quiet` sightings are kept in the book without a print. */
  add(reward: NotebookReward, quiet: boolean, now: number) {
    if (!quiet || reward.day) this.#items.push({
      kind: "print", sighting: reward.sighting, at: now, picture: undefined, stamp: null, more: 0,
      ...(reward.day ? { day: reward.day } : {}),
      ...(ENTRY_BY_ID[reward.sighting]?.rarity === "rare" ? { rare: true } : {}),
    });
    // A quiet sighting can complete a chapter of quiet things: that stamp is kept in the book. Count milestones still get their press.
    for (const stamp of reward.stamps) if (!stamp.startsWith("day:") && (!quiet || stamp === "first" || stamp.startsWith("entries:"))) this.#stamps.push({ stamp, at: now });
    if (reward.unlocks.length) this.#items.push({ kind: "unlock", ids: [...reward.unlocks], at: now });
  }

  piece(piece: PieceKind, at: number) {
    const item: PieceItem = { kind: "piece", piece, at, image: undefined };
    this.#pieces.push(item);
    return item;
  }

  /** Decoding belongs to this queued print, even if another print for the same sighting comes later. */
  awaitPicture(sighting: string): ((picture: HTMLImageElement | null) => void) | undefined {
    const item = this.#items.findLast((item): item is PrintItem =>
      item.kind === "print" && item.sighting === sighting && item.picture === undefined);
    if (!item) return;
    return (picture) => {
      if (item.picture === undefined && this.#items.includes(item)) item.picture = picture;
    };
  }

  /** Whether this sighting's print is still to come. */
  awaits(sighting: string) {
    return this.#items.some((item) => item.kind === "print" && item.sighting === sighting);
  }

  /**
   * This sighting's print is the only one, and first: the arrival's first
   * meal, or a place just arrived at. What else was seen meanwhile is news in
   * the book (and belongs to another moment, or another place); what was
   * earned is pressed onto this print.
   */
  lead(sighting: string) {
    this.#pieces.length = 0;
    const i = this.#items.findIndex((item) => item.kind === "print" && item.sighting === sighting);
    const first = i >= 0 ? this.#items.splice(i, 1)[0] : null;
    for (let j = this.#items.length - 1; j >= 0; j--) {
      const item = this.#items[j];
      if (item.kind === "print" && !keepsPrint(item)) this.#items.splice(j, 1);
    }
    if (first) this.#items.unshift(first);
  }

  /** The notebook has been opened: what it shows as new there is not played again. */
  seen() {
    this.#pieces.length = 0;
    for (let j = this.#items.length - 1; j >= 0; j--) if (this.#items[j].kind === "print") this.#items.splice(j, 1);
    this.#stamps.length = 0;
  }

  /** What `next` gave that couldn't be shown after all (no room on screen, or cut short): first again. */
  putBack(item: RewardItem) {
    if (item.kind === "stamp") this.#stamps.unshift({ stamp: item.stamp, at: item.at });
    else if (item.kind === "piece") this.#pieces.unshift(item);
    else {
      if (item.kind === "print" && item.stamp) this.#stamps.unshift({ stamp: item.stamp, at: item.at });
      if (item.kind === "print") item.stamp = null;
      this.#items.unshift(item);
    }
  }

  /** Something already met (a place the player has gone to) needs no envelope. */
  forget(id: string) {
    for (let j = this.#items.length - 1; j >= 0; j--) {
      const item = this.#items[j];
      if (item.kind !== "unlock" || !item.ids.includes(id)) continue;
      item.ids = item.ids.filter((other) => other !== id);
      if (!item.ids.length) this.#items.splice(j, 1);
    }
  }

  /** Another fly's notebook: nothing of this one's is shown. */
  clear() {
    this.#pieces.length = 0;
    this.#items.length = 0;
    this.#stamps.length = 0;
  }

  clearPieces() {
    this.#pieces.length = 0;
  }

  /** Lets go of prints too old to belong to their moment; carried stamps are kept for the next. */
  prune(now: number) {
    while (this.#pieces[0] && now - this.#pieces[0].at > FRESH) this.#pieces.shift();
    for (let j = this.#items.length - 1; j >= 0; j--) {
      const item = this.#items[j];
      if (item.kind === "print" && now - item.at > FRESH) this.#items.splice(j, 1);
    }
  }

  /** The next thing to show now, if any is ready: called only when the lane is free and the fly is in view. */
  next(now: number): RewardItem | null {
    this.prune(now);
    const items = this.#items;
    const first = items[0];
    if (first?.kind === "print") {
      if (first.picture === undefined && now - first.at < PICTURE_WAIT) return null;
      items.shift();
      first.picture ??= null;
      // Prints from the same few seconds collapse into one stack, its top the latest the player saw.
      for (let j = items.length - 1; j >= 0; j--) {
        const item = items[j];
        if (item.kind !== "print" || keepsPrint(item)) continue;
        items.splice(j, 1);
        first.more++;
      }
      if (!first.day) first.stamp = this.#stamps.shift()?.stamp ?? null;
      return first;
    }
    // A stamp earned by a quiet sighting waits a while for a print to be pressed onto, then lands alone.
    const stamp = this.#stamps[0];
    if (stamp && now - stamp.at >= STAMP_WAIT) {
      this.#stamps.shift();
      return { kind: "stamp", stamp: stamp.stamp, at: stamp.at };
    }
    if (first?.kind === "unlock") return items.shift()!;
    const piece = this.#pieces[0];
    if (!piece || (piece.image === undefined && now - piece.at < PICTURE_WAIT)) return null;
    return this.#pieces.shift()!;
  }
}
