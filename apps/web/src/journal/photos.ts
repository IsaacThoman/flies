// The fly's journal, kept as its life goes on: its firsts, each with a
// picture taken as it happens, and the player's own photos (Photo mode).
//
// A first's picture is taken from a frame that shows the fly well, as the
// camera already films it (the player's camera in play, the cameraman's in the
// screensaver and behind the menu), within a few seconds of it, so it never
// interrupts play or moves the camera; with no such frame in time it is kept
// without one. The player's photo is the next frame, framed as they framed it.

import type { Notebook } from "../notebook/notebook.ts";
import type { FramingScore, PhotoAssessment } from "./framing.ts";
import { framingQuality } from "./framing.ts";
import type { HeldFrame, Picture } from "./capture.ts";
import { Photographer, pictureSize } from "./capture.ts";
import type { Life } from "../life.ts";
import { momentFrame, rankMomentFrame } from "./moment-frame.ts";
import type { Moment } from "./moments.ts";
import { Journal, SMALL } from "./store.ts";
import type { Adding, Entry, JournalStorage, Keeping } from "./store.ts";

/** Seconds after a first within which its picture is taken, if a frame shows the fly well. */
export const MOMENT_WAIT = 10;
/** Arriving somewhere, the picture waits this long (s) for the place to be seen, and the camera to settle. */
export const ARRIVAL_DELAY = 3;
export const ARRIVAL_WAIT = 60;
type Pending = {
  subject?: Moment;
  place: string;
  due: number;
  until: number;
  target: Life | null;
  complete: (picture: Picture | null) => void;
  preview?: true;
  held: HeldFrame | null;
  holds: number;
  best: number;
  ready: boolean;
};

type Shot = "own" | "moment" | "hold" | null;
type Frame = FramingScore | boolean;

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
  #shootingMoment: Pending | null = null;
  #candidate = 0;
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
  async attach(entryId: string, photoId: string, choose = false): Promise<boolean> {
    const { journal } = this;
    const notebook = this.#notebook;
    if (!journal || !notebook) return false;
    return journal.withPhoto(photoId, ({ assessment }) =>
      !!assessment?.matches.includes(entryId) && notebook.photographKept(entryId, photoId, assessment.score.stars, choose));
  }

  /** A sighting is already kept by its observer. Only the picture waits for a frame. */
  record(moment: Moment, at: number, time: number, place: string, target: Life | null, onPicture?: (id: string, picture: Picture) => void, onMissed?: () => void, subject = moment) {
    const arrival = moment.kind === "place";
    this.#pending.push({
      subject, place, target,
      complete: (picture) => { void this.#keep({ ...moment, at, place }, picture, onPicture, onMissed); },
      due: time + (arrival ? ARRIVAL_DELAY : 0),
      until: time + (arrival ? ARRIVAL_WAIT : MOMENT_WAIT),
      held: null, holds: 0, best: -Infinity, ready: false,
    });
  }

  /** A short-lived print can use this frame without adding anything to the album. */
  preview(time: number, place: string, target: Life, complete: (picture: Picture | null) => void) {
    if (!this.#photographer || this.#photographer.busy) return complete(null);
    this.#pending.push({
      place, target, complete, preview: true, due: time, until: time + 0.15,
      held: null, holds: 0, best: -Infinity, ready: false,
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

  /** Before drawing the world, see whether it needs to be drawn without the pointer. */
  wants(time: number, place: string, frame: (target: Life | null, ranked: boolean, moment: Moment | undefined, fresh: boolean) => Frame): Shot {
    this.#shooting = null;
    const pending = this.#pending;
    if (!pending.length && !this.#own) return null;
    this.#expire(time);
    const photographer = this.#photographer;
    if (!photographer) return null;
    const busy = photographer.busy;
    if (!busy && this.#own > 0) return this.#shooting = "own";
    for (let i = 0; i < pending.length; i++) {
      const p = pending[i];
      const phase = momentFrame(time, p.due, p.until, p.holds);
      if (p.ready || phase === "develop") {
        if (busy) continue;
        this.#develop(p);
        return null;
      }
      if (p.place !== place || (phase !== "rank" && phase !== "fallback")) continue;
      const ranked = !p.target && phase === "rank";
      const score = frame(p.target, ranked, p.subject, time === p.due);
      if (!score) continue;
      const rank = score === true ? "develop" : rankMomentFrame(score, p.best, time - p.due, p.holds);
      if (!rank) continue;
      this.#shootingMoment = p;
      if (score !== true) this.#candidate = framingQuality(score);
      return this.#shooting = rank === "develop" ? "moment" : "hold";
    }
    return null;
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
    const p = this.#shootingMoment!;
    this.#shootingMoment = null;
    const { w, h } = pictureSize(aspect, this.keeping.auto);
    p.held = photographer.hold(renderer, width, height, w, h, p.held);
    p.holds++;
    p.best = this.#candidate;
    if (shot === "moment") {
      p.ready = true;
      if (!photographer.busy) this.#develop(p);
    }
  }

  /** Once a frame: a little more of a picture encoded. */
  update() {
    this.#photographer?.update();
  }

  /** Keep unpictured sightings and let an encoding finish before putting this album away. */
  finish(): boolean {
    this.#expire(Infinity);
    const photographer = this.#photographer;
    if (!photographer) return false;
    photographer.update();
    if (photographer.busy) return true;
    if (this.#pending.length) {
      this.#develop(this.#pending[0]);
      return true;
    }
    photographer.dispose();
    this.#photographer = null;
    return false;
  }

  /** Frame copies, including candidates that a better frame replaced. */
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
    for (const p of this.#pending) {
      p.held = null;
      p.holds = 0;
      p.best = -Infinity;
      p.ready = false;
    }
  }

  #develop(p: Pending) {
    this.#pending.splice(this.#pending.indexOf(p), 1);
    const held = p.held!;
    p.held = null;
    this.#photographer!.develop(held, p.complete);
  }

  #expire(time: number) {
    const pending = this.#pending;
    for (let i = pending.length - 1; i >= 0; i--) {
      const p = pending[i];
      if (p.held || time <= p.until) continue;
      pending.splice(i, 1);
      p.complete(null);
    }
  }

  async #keep(what: Omit<Adding, "picture">, picture: Picture | null, onPicture?: (id: string, picture: Picture) => void, onMissed?: () => void) {
    let kept: Entry | null | undefined;
    try {
      kept = await this.journal?.add({ ...what, picture });
    } catch (error) {
      console.warn("A journal entry couldn't be saved", error);
    }
    if (kept?.size && picture) onPicture?.(kept.id, picture);
    else onMissed?.();
    if (!kept) return;
    if (kept.kind === "photo") {
      this.taken++;
      for (const listener of this.#listeners) listener(kept);
    } else this.kept++;
  }
}
