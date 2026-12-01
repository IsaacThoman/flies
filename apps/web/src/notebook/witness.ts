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
import type { NotebookContext, VisibleCompany, WalkedOntoPiece } from "./observer.ts";
import type { Notebook } from "./notebook.ts";

type RewardPicture = (entryId: string) => ((picture: Picture | null) => void) | undefined;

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
  readonly #rewardPicture: RewardPicture | undefined;
  #at = 0;
  #time = 0;
  #place: PlaceId = "picnic";
  #night = false;
  readonly #observed = new Set<string>();
  readonly #observeMoment = (key: string) => {
    if (this.#observed.has(key)) return;
    const entry = entryForMoment(key);
    if (!entry || !this.#notebook.state.grants[entry.id]) return;
    this.#observed.add(key);
    this.#notebook.observe(entry.id, this.#place, this.#night);
  };
  readonly #emit = (entry: NotebookEntry) => this.note(entry, this.#at, this.#time, this.#place);

  /** `rewardPicture` binds the snapshot to the print while the sighting is fresh. */
  constructor(notebook: Notebook, photos: Photos, life: Life, fly: string, followed: boolean, had: Iterable<string> = [], rewardPicture?: RewardPicture) {
    this.#notebook = notebook;
    this.#photos = photos;
    this.#life = life;
    this.#fly = fly;
    this.#followed = followed;
    this.#rewardPicture = rewardPicture;
    this.#moments = new Moments(had);
  }

  watch(context: NotebookContext, dt: number, at: number, time: number, walkedOntoPiece?: WalkedOntoPiece) {
    const night = !!context.night;
    if (this.#place !== context.place || this.#night !== night) this.#observed.clear();
    this.#at = at;
    this.#time = time;
    this.#place = context.place;
    this.#night = night;
    this.#moments.watch(this.#life, dt, this.#found, this.#observeMoment);
    this.#keepMoments(at, time, context.place);
    this.#observer.watch(this.#life, context, dt, this.#emit, walkedOntoPiece);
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

  /** A print must still show the activity or context named by its entry. */
  photoSubject(moment: Moment, context: Pick<NotebookContext, "place" | "kit" | "peers">, visible: VisibleCompany, fresh: boolean) {
    if (moment.kind === "place") return true;
    const key = moment.key.startsWith("notebook:") ? moment.key.slice(9) : moment.key;
    if (moment.kind === "climb") {
      const { body, world } = this.#life;
      return body.onFeet && world.solids[body.surface.solid]?.name === moment.label;
    }
    if (moment.kind === "meal") return this.#moments.photoKeys(this.#life).includes(key);
    if (this.photoMatches(context, visible).includes(key)) return true;
    // A social print needs both subjects even on the exact frame that granted it.
    if (key === "company:bump") return fresh && this.#observer.photoEntries(this.#life, context, visible)
      .some(({ id }) => id === "company:near");
    // Motion over time has no still frame of its own.
    if (!fresh) return false;
    const { activity, body } = this.#life;
    switch (key) {
      case "escape":
      case "takeoff:forward":
      case "takeoff:backward":
      case "ledge": return !body.onFeet && body.events.tookOff;
      case "backing": return activity === "backing";
      case "walk":
      case "edge": return activity === "walking";
      default: return false;
    }
  }

  arrived(place: PlaceId, at: number, time: number, night = false) {
    this.#moments.arrived(place, placeInfo(place).name, this.#found);
    this.#keepMoments(at, time, place);
    if (night) this.#notebook.observe(`place:${place}`, place, true);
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
    if (entry && place === this.#place) notebook.observe(entry.id, place, this.#night);
    const photos = this.#photos;
    const pictured = entry && granted ? this.#rewardPicture?.(entry.id) : undefined;
    const onPicture = entry && granted ? (id: string, picture: Picture) => {
      notebook.linkPicture(entry.id, fly, at, [photos.album, id]);
      pictured?.(picture);
    } : undefined;
    const onMissed = pictured ? () => pictured(null) : undefined;
    if (moment && this.#followed) {
      // Older journals still keep their own first per food, including grouped meals.
      photos.record(moment, at, time, place, null, onPicture, onMissed);
    } else if (entry && granted) {
      photos.record(
        { kind: moment?.kind === "place" ? "place" : "notebook", key: `notebook:${entry.id}`, label: entry.name },
        at, time, place, this.#followed ? null : this.#life,
        onPicture, onMissed, moment,
      );
    }
  }
}
