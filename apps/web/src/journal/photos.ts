// The fly's journal, kept as its life goes on: its firsts, each with a
// picture taken as it happens, and the player's own photos (Photo mode).
//
// A first's picture is taken from a frame that shows the fly well, as the
// camera already films it (the player's camera in play, the cameraman's in the
// screensaver and behind the menu), within a few seconds of it, so it never
// interrupts play or moves the camera; with no such frame in time it is kept
// without one. The player's photo is the next frame, framed as they framed it.

import type { Notebook } from "../notebook/notebook.ts";
import type { PhotoAssessment } from "./framing.ts";
import type { Picture } from "./capture.ts";
import { Photographer, pictureSize } from "./capture.ts";
import type { Life } from "../life.ts";
import type { Moment } from "./moments.ts";
import { Journal, SMALL } from "./store.ts";
import type { Adding, Entry, JournalStorage, Keeping } from "./store.ts";

/** Seconds after a first within which its picture is taken, if a frame shows the fly well. */
export const MOMENT_WAIT = 10;
/** Arriving somewhere, the picture waits this long (s) for the place to be seen, and the camera to settle. */
export const ARRIVAL_DELAY = 3;
export const ARRIVAL_WAIT = 60;
type Pending = { moment: Moment; at: number; place: string; due: number; until: number; target: Life | null; onPicture?: (id: string, picture: Picture) => void; onMissed?: () => void };

/** What `wants` says of this frame: take the player's photo, a first's, or nothing. */
export type Shot = "own" | "moment" | null;

type Options = { notebook?: Notebook; onOpen?: (journal: Journal) => void };

export class Photos {
  /** The followed fly owns this album, including pictures of companions. */
  readonly album: string;
  journal: Journal | null = null;
  keeping: Keeping = SMALL;
  #photographer: Photographer | null = null;
  readonly #notebook?: Notebook;
  readonly #listeners = new Set<(photo: Entry) => void>();
  readonly #pending: Pending[] = [];
  #own = 0;
  #shooting: Shot = null;
  #shootingMoment = -1;
  /** The player's photos taken, and firsts kept, since launch. */
  taken = 0;
  kept = 0;

  /** Opens the journal for `fly` on the current save store. */
  constructor(where: Promise<JournalStorage>, fly: string, { notebook, onOpen }: Options = {}) {
    this.album = fly;
    this.#notebook = notebook;
    void where
      .then(async (where) => {
        const { keeping } = where;
        this.keeping = keeping;
        this.journal = "album" in where
          ? Journal.openAlbum(where.album, fly, keeping.budget, notebook)
          : await Journal.open(where.shelf, fly, keeping.budget, notebook);
        this.#photographer = new Photographer(keeping.quality);
        onOpen?.(this.journal);
      })
      .catch((error: unknown) => console.warn("The journal couldn't be opened", error));
  }

  /** A newly saved player photo, including its ranked matches and score. */
  onPhoto(listener: (photo: Entry) => void) {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  /** Only an offered entry in a photo still in the album can be upgraded. */
  async attach(entryId: string, photoId: string): Promise<boolean> {
    const { journal } = this;
    const notebook = this.#notebook;
    if (!journal || !notebook) return false;
    return journal.withPhoto(photoId, ({ assessment }) =>
      !!assessment?.matches.includes(entryId) && notebook.photographKept(entryId, photoId, assessment.score.stars));
  }

  /** A sighting is already kept by its observer. Only the picture waits for a frame. */
  record(moment: Moment, at: number, time: number, place: string, target: Life | null, onPicture?: (id: string, picture: Picture) => void, onMissed?: () => void) {
    const arrival = moment.kind === "place";
    this.#pending.push({
      moment, at, place, target, onPicture, onMissed,
      due: time + (arrival ? ARRIVAL_DELAY : 0),
      until: time + (arrival ? ARRIVAL_WAIT : MOMENT_WAIT),
    });
  }

  get canSnap() {
    return !!this.journal && !!this.#photographer && !this.#photographer.busy && this.#own === 0;
  }

  /** Accept a shutter only when the next frame can be read. */
  snap(): boolean {
    if (!this.canSnap) return false;
    this.#own = 1;
    return true;
  }

  cancelSnap() {
    this.#own = 0;
  }

  /**
   * Before this frame's world is drawn: whether to take a picture of it, the
   * player's whenever one is waiting, a first's only if the frame shows the
   * fly well (`good`, asked only then). Its firsts out of time are kept
   * without a picture. Once a frame: it allocates nothing.
   */
  wants(time: number, place: string, good: (target: Life | null) => boolean): Shot {
    this.#shooting = null;
    const pending = this.#pending;
    if (!pending.length && !this.#own) return null;
    this.#expire(time);
    if (!this.#photographer || this.#photographer.busy) return null;
    if (this.#own > 0) this.#shooting = "own";
    else {
      for (let i = 0; i < pending.length; i++) {
        const p = pending[i];
        if (p.due > time || p.place !== place || !good(p.target)) continue;
        this.#shootingMoment = i;
        this.#shooting = "moment";
        break;
      }
    }
    return this.#shooting;
  }

  /** After the world is drawn, before anything over it: takes the picture `wants` asked for, of the frame (`width` by `height` pixels, shown at `aspect`). */
  shoot(renderer: Parameters<Photographer["take"]>[0], width: number, height: number, aspect: number, place: string, assessment?: PhotoAssessment) {
    const shot = this.#shooting;
    const photographer = this.#photographer;
    this.#shooting = null;
    if (!shot || !photographer) return;
    if (shot === "own") {
      this.#own--;
      const at = Date.now();
      const { w, h } = pictureSize(aspect, Math.min(this.keeping.own, Math.max(width, height)));
      photographer.take(renderer, width, height, w, h, (picture) => {
        if (picture) void this.#keep({ kind: "photo", key: "", label: "", at, place, assessment }, picture);
      });
      return;
    }
    const [p] = this.#pending.splice(this.#shootingMoment, 1);
    const { w, h } = pictureSize(aspect, this.keeping.auto);
    photographer.take(renderer, width, height, w, h, (picture) => void this.#keep({ ...p.moment, at: p.at, place: p.place }, picture, p.onPicture, p.onMissed));
  }

  /** Once a frame: a little more of a picture encoded. */
  update() {
    this.#photographer?.update();
  }

  /** Keep unpictured sightings and let an encoding finish before putting this album away. */
  finish(): boolean {
    this.#expire(Infinity);
    this.#photographer?.update();
    return this.#photographer?.busy ?? false;
  }

  /** Pictures taken from frames so far: the only frames the journal draws anything in. */
  get shots() {
    return this.#photographer?.shots ?? 0;
  }

  /** Encoding time spent so far, ms. */
  get costMs() {
    return this.#photographer?.costMs ?? 0;
  }

  /** What there is to say of it, for scripts and tests: entries in the journal, firsts waiting for a picture, photos waiting to be taken, and whether one is being taken. */
  get state() {
    const busy = this.#photographer?.busy ? "taking" : "idle";
    return this.journal ? `${busy} pending ${this.#pending.length} own ${this.#own}` : "closed";
  }

  contextLost() {
    this.#photographer?.contextLost();
  }

  #expire(time: number) {
    const pending = this.#pending;
    for (let i = pending.length - 1; i >= 0; i--) {
      const p = pending[i];
      if (time <= p.until) continue;
      pending.splice(i, 1);
      void this.#keep({ ...p.moment, at: p.at, place: p.place }, null, undefined, p.onMissed);
    }
  }

  async #keep(what: Omit<Adding, "picture">, picture: Picture | null, onPicture?: (id: string, picture: Picture) => void, onMissed?: () => void) {
    const journal = this.journal;
    if (!journal) return onMissed?.();
    const kept = await journal.add({ ...what, picture });
    if (kept?.size && picture) onPicture?.(kept.id, picture);
    else onMissed?.();
    if (!kept) return;
    if (kept.kind === "photo") {
      this.taken++;
      for (const listener of this.#listeners) listener(kept);
    } else this.kept++;
  }
}
