import type { Picture } from "../journal/capture.ts";
import type { Photos } from "../journal/photos.ts";
import { Moments } from "../journal/moments.ts";
import type { Moment } from "../journal/moments.ts";
import type { Life } from "../life.ts";
import { placeInfo } from "../places/catalog.ts";
import type { PlaceId } from "../places/catalog.ts";
import { entryForMoment } from "./catalog.ts";
import type { NotebookEntry } from "./catalog.ts";
import { NotebookObserver } from "./observer.ts";
import type { NotebookContext, VisibleCompany } from "./observer.ts";
import type { Notebook } from "./notebook.ts";

/** Each local fly keeps its own observation windows. The notebook credits the earliest witness. */
export class Witness {
  readonly #moments: Moments;
  readonly #found: Moment[] = [];
  readonly #observer = new NotebookObserver();
  readonly #notebook: Notebook;
  readonly #photos: Photos;
  readonly #life: Life;
  readonly #fly: string;
  readonly #followed: boolean;
  readonly #pictured: ((entryId: string, picture: Picture | null) => void) | undefined;
  #at = 0;
  #time = 0;
  #place: PlaceId = "picnic";
  readonly #emit = (entry: NotebookEntry) => this.note(entry, this.#at, this.#time, this.#place);

  /** `pictured` hears of each new sighting's snapshot, once it is kept (null: it was kept without one). */
  constructor(notebook: Notebook, photos: Photos, life: Life, fly: string, followed: boolean, had: Iterable<string> = [], pictured?: (entryId: string, picture: Picture | null) => void) {
    this.#notebook = notebook;
    this.#photos = photos;
    this.#life = life;
    this.#fly = fly;
    this.#followed = followed;
    this.#pictured = pictured;
    this.#moments = new Moments(had);
  }

  watch(context: NotebookContext, dt: number, at: number, time: number) {
    this.#moments.watch(this.#life, dt, this.#found);
    this.#keepMoments(at, time, context.place);
    this.#at = at;
    this.#time = time;
    this.#place = context.place;
    this.#observer.watch(this.#life, context, dt, this.#emit);
  }

  /** Most recognizable activity first, then supporting context. The live
   * observers have already had their chance to grant on this frame. */
  photoMatches(context: Pick<NotebookContext, "place" | "kit" | "peers">, visible: VisibleCompany): string[] {
    const ids: string[] = [];
    const grants = this.#notebook.state.grants;
    for (const key of this.#moments.photoKeys(this.#life)) {
      const entry = entryForMoment(key);
      if (entry && grants[entry.id]) ids.push(entry.id);
    }
    for (const entry of this.#observer.photoEntries(this.#life, context, visible)) {
      if (grants[entry.id]) ids.push(entry.id);
    }
    return ids;
  }

  arrived(place: PlaceId, at: number, time: number) {
    this.#moments.arrived(place, placeInfo(place).name, this.#found);
    this.#keepMoments(at, time, place);
  }

  note(entry: NotebookEntry, at: number, time: number, place: PlaceId) {
    this.#keep(entry, at, time, place);
  }

  #keepMoments(at: number, time: number, place: PlaceId) {
    for (let i = 0; i < this.#found.length; i++) {
      const moment = this.#found[i];
      this.#keep(entryForMoment(moment.key), at, time, place, moment);
    }
    this.#found.length = 0;
  }

  #keep(entry: NotebookEntry | undefined, at: number, time: number, place: PlaceId, moment?: Moment) {
    const fly = this.#fly;
    const notebook = this.#notebook;
    const granted = entry && notebook.grant(entry.id, at, fly, place);
    const photos = this.#photos;
    const pictured = this.#pictured;
    const onPicture = entry && granted ? (id: string, picture: Picture) => {
      notebook.linkPicture(entry.id, fly, at, [photos.album, id]);
      pictured?.(entry.id, picture);
    } : undefined;
    const onMissed = entry && granted && pictured ? () => pictured(entry.id, null) : undefined;
    if (moment && this.#followed) {
      // Older journals still keep their own first per food, including grouped meals.
      photos.record(moment, at, time, place, null, onPicture, onMissed);
    } else if (entry && granted) {
      photos.record(
        { kind: moment?.kind === "place" ? "place" : "notebook", key: `notebook:${entry.id}`, label: entry.name },
        at, time, place, this.#followed ? null : this.#life,
        onPicture, onMissed,
      );
    }
  }
}
