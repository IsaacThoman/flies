// Per-fly observations made after Life steps. Events come from the actual
// world and body, and dwell and movement are kept across frames in scalars.

import { TABLE_RADIUS } from "@fly/world";
import type { Piece, PieceKind, Vec3 } from "@fly/world";
import type { Life } from "../life.ts";
import type { PlaceId } from "../places/catalog.ts";
import { CATALOG, ENTRY_BY_ID } from "./catalog.ts";
import type { NotebookEntry } from "./catalog.ts";

export type NotebookContext = {
  place: PlaceId;
  dayKey: string;
  night?: boolean;
  kit: readonly Piece[];
  rain: boolean;
  leaf: boolean;
  bubble: boolean;
  gust: boolean;
  shadow: boolean;
  snow: boolean;
  featherFace: boolean;
  swoop: boolean;
  onFinger: boolean;
  carried: boolean;
  peers: readonly Life[];
};

type PlaceContext = Pick<NotebookContext, "place" | "kit">;

export type VisibleCompany = (point: Vec3, peer?: Life) => boolean;

type Emit = (entry: NotebookEntry) => void;
export type WalkedOntoPiece = (kind: PieceKind, entry: NotebookEntry | undefined) => void;

const BY_PIECE = new Map<PieceKind, NotebookEntry>();
const BY_SPOT = new Map<PlaceId, NotebookEntry>();
for (const entry of CATALOG) {
  const detector = entry.detector;
  if (detector.kind === "piece") for (const kind of detector.pieces) BY_PIECE.set(kind, entry);
  if (detector.kind === "support") BY_SPOT.set(detector.place, entry);
}

const EDGE_BAND = 12;
const EDGE_START = (TABLE_RADIUS - EDGE_BAND) ** 2;
const EDGE_END = TABLE_RADIUS ** 2;
const CROSSING = TABLE_RADIUS * 1.5;
const HIGH_RISE = 25;
const NEAR = 8;
const NEAR_DWELL = 0.5;
const REST_DWELL = 2;
const WALK_METRE = 1000;

function close(p: Vec3, n: Vec3) {
  return Math.abs(n.y - p.y) < 2 && (n.x - p.x) ** 2 + (n.z - p.z) ** 2 <= NEAR ** 2;
}

export class NotebookObserver {
  readonly #found = new Set<string>();
  #placement = -1;
  #day = "";
  #place: PlaceId | null = null;
  #night = false;
  #walked = 0;
  #rest = 0;
  #near = 0;
  #asleep = false;
  #edge = false;
  #onFinger = false;
  #carried = false;
  #x = 0;
  #y = 0;
  #z = 0;
  #onFeet = false;
  #launchX = 0;
  #launchY = 0;
  #launchZ = 0;
  #launched = false;
  #powered = false;

  watch(life: Life, context: NotebookContext, dt: number, emit: Emit, walkedOntoPiece?: WalkedOntoPiece) {
    if (!(dt > 0)) return;
    const { body } = life;
    const { x, y, z } = body.position;
    const onFeet = body.onFeet;
    this.#onFinger = onFeet && context.onFinger;
    this.#carried = onFeet && context.carried;
    const placed = this.#placement !== life.placement;
    const asleep = !!life.rhythm?.asleep;
    const r2 = x * x + z * z;
    const onEdge = onFeet && context.place === "picnic" && body.surface.solid === -1 && r2 >= EDGE_START && r2 < EDGE_END;
    if (placed) {
      this.#placement = life.placement;
      this.#rest = this.#near = 0;
      this.#asleep = this.#launched = this.#powered = false;
      this.#edge = onEdge;
      this.#onFeet = false;
    }
    const night = !!context.night;
    if (this.#place !== context.place || this.#night !== night) {
      this.#place = context.place;
      this.#night = night;
      this.#found.clear();
    }
    if (this.#day !== context.dayKey) {
      this.#day = context.dayKey;
      this.#walked = 0;
    }
    if (onFeet && life.walkedStep > 0 && life.activity === "walking") {
      this.#emit(ENTRY_BY_ID.walk, emit);
      this.#walked += life.walkedStep;
      if (this.#walked >= WALK_METRE) this.#emit(ENTRY_BY_ID["walk:metre"], emit);
      if (onEdge && !this.#edge && !placed) this.#emit(ENTRY_BY_ID.edge, emit);
    }
    if (onFeet && life.walkedStep > 0 && life.activity === "backing" && body.groundSpeed < -0.2) this.#emit(ENTRY_BY_ID.backing, emit);
    const onto = life.walkedOnto;
    if (this.#onFinger && onto >= 0 && onto === body.surface.solid) this.#emit(ENTRY_BY_ID["finger:board"], emit);
    if (this.#carried) this.#emit(ENTRY_BY_ID["finger:ride"], emit);
    if (onFeet && (onto >= 0 || body.events.landed)) {
      const solid = onto >= 0 ? onto : body.surface.solid;
      const piece = this.#piece(life, context, solid);
      const entry = piece ? BY_PIECE.get(piece.kind) : this.#fixedSupport(life, context, solid);
      if (piece && onto >= 0 && !placed) walkedOntoPiece?.(piece.kind, entry);
      this.#emit(entry, emit);
    }

    if (body.events.jumped) {
      this.#emit(life.intent.takeOffAhead > 0 ? ENTRY_BY_ID["takeoff:forward"] : ENTRY_BY_ID["takeoff:backward"], emit);
      if (context.swoop) this.#emit(ENTRY_BY_ID.swoop, emit);
    } else if (body.events.tookOff && this.#onFeet && !onFeet) {
      this.#emit(ENTRY_BY_ID.ledge, emit);
    }
    if (body.events.tookOff && this.#onFeet) {
      this.#launched = true;
      this.#powered = false;
      this.#launchX = this.#x;
      this.#launchY = this.#y;
      this.#launchZ = this.#z;
    }
    if (this.#launched) {
      if (body.events.landed && onFeet && y - this.#launchY >= HIGH_RISE) this.#emit(ENTRY_BY_ID["land:high"], emit);
      if (!onFeet && life.activity === "flying") this.#powered = true;
      if (this.#powered && context.place === "picnic" && (x - this.#launchX) ** 2 + (z - this.#launchZ) ** 2 >= CROSSING ** 2) this.#emit(ENTRY_BY_ID["flight:crossing"], emit);
      if (onFeet) this.#launched = false;
    }
    this.#x = x;
    this.#y = y;
    this.#z = z;
    this.#edge = onEdge;
    this.#onFeet = onFeet;

    if (life.activity === "resting" && onFeet && !context.carried && life.walkedStep === 0 && Math.abs(body.turnRate) < 0.2) {
      this.#rest += dt;
      if (this.#rest >= REST_DWELL) this.#emit(ENTRY_BY_ID.rest, emit);
    } else this.#rest = 0;
    if (!asleep && this.#asleep && life.activity !== "waiting") this.#emit(ENTRY_BY_ID.wake, emit);
    if (context.rain && asleep && this.#asleep && context.place === "picnic") this.#emit(ENTRY_BY_ID["sleep:rain"], emit);
    this.#asleep = asleep;

    this.#weather(context, emit);
    if (context.featherFace) this.#emit(ENTRY_BY_ID["feather:face"], emit);
    if (life.crowd.count || context.peers.length) this.#company(life, context.peers, dt, emit);
    else this.#near = 0;
  }

  /** Visible states in order of specificity. Event-only sightings need
   * evidence a still image cannot supply, such as a day's distance. */
  photoEntries(life: Life, context: PlaceContext & Pick<NotebookContext, "peers">, visible: VisibleCompany) {
    const entries: NotebookEntry[] = [];
    const add = (entry: NotebookEntry | undefined) => { if (entry) entries.push(entry); };
    if (this.#mealWith(life, context.peers, visible)) add(ENTRY_BY_ID["company:meal"]);
    if (this.#carried) add(ENTRY_BY_ID["finger:ride"]);
    if (this.#onFinger) add(ENTRY_BY_ID["finger:board"]);
    if (life.body.onFeet) add(this.#support(life, context, life.body.surface.solid));
    if (this.#nearby(life, visible)) add(ENTRY_BY_ID["company:near"]);
    if (this.#rest > 0) add(ENTRY_BY_ID.rest);
    return entries;
  }

  #support(life: Life, context: PlaceContext, solid: number) {
    const piece = this.#piece(life, context, solid);
    return piece ? BY_PIECE.get(piece.kind) : this.#fixedSupport(life, context, solid);
  }

  #piece(life: Life, context: PlaceContext, solid: number): Piece | undefined {
    // Fixed solids can share a piece's name, but always come before the build.
    const base = life.world.place.solids.length - context.kit.length;
    if (solid >= base) return context.kit[solid - base];
  }

  #fixedSupport(life: Life, context: PlaceContext, solid: number) {
    const spot = BY_SPOT.get(context.place);
    const detector = spot?.detector;
    if (detector?.kind === "support" && life.world.solids[solid]?.name === detector.solid) return spot;
  }

  #weather(context: NotebookContext, emit: Emit) {
    const picnic = context.place === "picnic";
    if (context.rain && (picnic || context.place === "greenhouse")) this.#emit(ENTRY_BY_ID.rain, emit);
    if (!picnic) return;
    if (context.gust) this.#emit(ENTRY_BY_ID.gust, emit);
    if (context.shadow) this.#emit(ENTRY_BY_ID.shadow, emit);
    if (context.leaf) this.#emit(ENTRY_BY_ID["leaf:brush"], emit);
    if (context.bubble) this.#emit(ENTRY_BY_ID.bubble, emit);
    if (context.snow) this.#emit(ENTRY_BY_ID.snow, emit);
  }

  #company(life: Life, peers: readonly Life[], dt: number, emit: Emit) {
    if (life.crowd.touch > 0) this.#emit(ENTRY_BY_ID["company:bump"], emit);
    if (!this.#found.has("company:near")) {
      this.#near = this.#nearby(life) ? this.#near + dt : 0;
      if (this.#near >= NEAR_DWELL) this.#emit(ENTRY_BY_ID["company:near"], emit);
    }
    if (!this.#found.has("company:meal") && this.#mealWith(life, peers)) this.#emit(ENTRY_BY_ID["company:meal"], emit);
  }

  #nearby(life: Life, visible?: VisibleCompany) {
    const { body, crowd } = life;
    for (let i = 0; i < crowd.count; i++) {
      const n = crowd.neighbours[i];
      if (close(body.position, n) && (!visible || visible(n))) return true;
    }
    return false;
  }

  #mealWith(life: Life, peers: readonly Life[], visible?: VisibleCompany) {
    const bite = life.sweetBite;
    if (!bite) return false;
    for (let i = 0; i < peers.length; i++) {
      const peer = peers[i];
      if (peer === life || peer.sweetBite !== bite) continue;
      const n = peer.body.position;
      if (close(life.body.position, n) && (!visible || visible(n, peer))) return true;
    }
    return false;
  }

  #emit(entry: NotebookEntry | undefined, emit: Emit) {
    if (!entry || this.#found.has(entry.id)) return;
    this.#found.add(entry.id);
    emit(entry);
  }
}
