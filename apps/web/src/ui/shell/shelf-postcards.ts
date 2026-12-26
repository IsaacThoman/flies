import { Group, KIT_HIT, Target, drawIcon, instrumentFont, paintKeycap, uiPreferences } from "@fly/ui";
import type { Card, Quad, Sprite } from "@fly/ui";
import { placeInfo } from "../../places/catalog.ts";
import type { PlaceId } from "../../places/catalog.ts";
import { PlateKey, chevron, lettering } from "./plate.ts";
import type { PlateScreen } from "./plate.ts";
import type { ShelfOptions } from "./shelf.ts";

const GAP = 18;
const ASPECT = 16 / 9;
const TURN_SPACE = 41;
const LIFT_SPACE = 14;
const PEEK_SPACE = 40;
const PEEK_EDGE = 10;
const MIN_PHOTO = 44;
const SIDE_LABEL = 128;
/** A photograph plus 5 du of frame above and below. */
export const MIN_PRINT_HEIGHT = MIN_PHOTO + 10;

type PrintRow = { visible: number; edge: number; w: number; h: number };

class Postcard extends PlateKey {
  readonly placeId: PlaceId;
  readonly picture: Card;
  #caption?: Card;
  #image?: HTMLImageElement;
  #loading = false;

  constructor(screen: PlateScreen, place: PlaceId, parent: Quad) {
    super(screen, "place:" + place, placeInfo(place).name, parent);
    this.group = "Places";
    this.placeId = place;
    this.picture = this.card("picture", 1, 1, (g, w, h) => {
      const image = this.#image;
      g.beginPath();
      g.roundRect(0, 0, w, h, 5);
      g.clip();
      if (image) g.drawImage(image, 0, 0, w, h);
      else {
        g.fillStyle = screen.theme.housing;
        g.fillRect(0, 0, w, h);
        const icon = Math.min(w, h) * 0.84;
        g.translate((w - icon) / 2, (h - icon) / 2);
        drawIcon(g, `place-${place}`, icon);
      }
    });
    this.picture.hittable = false;
  }

  load(load: ShelfOptions["loadPostcard"]) {
    if (!load || this.#image || this.#loading) return;
    this.#loading = true;
    void load(this.placeId).then((image) => {
      this.#image = image;
      this.picture.invalidate();
    }, () => { this.#loading = false; });
  }

  protected override describeContents() { return { selected: this.selected }; }

  // Keep names on the cap unless the edge of the row could cut one in half.
  // A separate caption can disappear during a turn without repainting the cap.
  arrange(x: number, y: number, w: number, h: number, peek: number) {
    this.place(x, y, w, h);
    const side = w > h * ASPECT;
    if (!this.#caption && peek > 0 && (side || w - 2 * peek < SIDE_LABEL * uiPreferences.textScale)) {
      this.#caption = this.card("caption", 1, 1, (g, w, h) => this.#letter(g, w, h));
      this.#caption.hittable = false;
      this.#caption.motion().opacity.tune(0.18);
      this.picture.motion().dx.tune(0.24);
      this.invalidate();
    }
    if (this.#caption) {
      const left = side ? this.picture.w + 5 : 0, top = side ? 0 : this.picture.h + 5;
      this.resize(this.#caption, w - left, h - top);
      this.#caption.place(left, top, w - left, h - top);
    }
  }

  override invalidate() {
    super.invalidate();
    this.#caption?.invalidate();
  }

  // Fade the name out before sliding the previous photograph to the near edge.
  preview(distance: number, snap: boolean) {
    if (!this.#caption) return;
    const name = Math.max(0, 1 - 2 * Math.abs(distance));
    const x = Math.min(1, Math.max(0, -2 * distance - 1)) * (this.root.w - this.picture.w - 10);
    const opacity = this.#caption.motion().opacity;
    const dx = this.picture.motion().dx;
    if (snap) { opacity.snap(name); dx.snap(x); }
    else { opacity.to(name); dx.to(x); }
  }

  protected override layout(w: number, h: number) {
    super.layout(w, h);
    const width = Math.min(w - 10, (h - 10) * ASPECT);
    const height = width / ASPECT;
    this.resize(this.picture, width, height);
    this.picture.place(5, 5, width, height);
  }

  protected override paint(g: CanvasRenderingContext2D, w: number, h: number) {
    paintKeycap(g, 0, 0, w, h, this.screen.night, this.selected);
    if (!this.#caption) this.#letter(g, w, h);
  }

  #letter(g: CanvasRenderingContext2D, w: number, h: number) {
    const { theme } = this.screen;
    const side = this.root.w > this.root.h * ASPECT;
    const left = side && !this.#caption ? this.picture.w + 5 : 0;
    const top = side || this.#caption ? 0 : this.picture.h + 5;
    const size = side ? (w - left < 140 * uiPreferences.textScale ? 16 : 22) : 18;
    lettering(g, this.label, (w + left) / 2, (h + top) / 2, w - left - 14,
      this.selected ? theme.cap : theme.ink, size, 600);
  }
}

/** Every print is a real action, including the ones just beyond the clip.
 *  Focus scrolls that same row for the remote, a drag and assistive tech. */
export class Postcards {
  readonly cards: Postcard[];
  readonly #window = new Group();
  readonly #rail = new Group();
  readonly #arrows: Card[];
  readonly #zoom: Sprite;
  #index = 0;
  #visible = 1;
  #pitch = 1;
  #origin = 0;
  #first = 0;

  constructor(screen: PlateScreen, parent: Quad, options: ShelfOptions) {
    const { layer } = screen.surface.kit;
    layer.add(this.#window, parent).clipChildren = true;
    layer.add(this.#rail, this.#window).motion().dx.tune(0.24);
    this.cards = options.places.map((place) => {
      const card = new Postcard(screen, place, this.#rail);
      card.onActivate = () => {
        options.choose(place);
        // The host may decline travel while the previous world is settling.
        if (screen.shown) return;
        const q = card.picture;
        if (!uiPreferences.reduceMotion && !q.culled && q.wx < q.cx1 && q.wx + q.w > q.cx0) {
          const w = q.w * q.wa, h = q.h * q.wd;
          this.#zoom.visible = true;
          this.#zoom.image = q.image;
          this.#zoom.place(q.wx, q.wy, w, h);
          const motion = this.#zoom.motion();
          motion.scale.tune(0.26).snap(1).to(Math.max(layer.width / w, layer.height / h));
          motion.dx.tune(0.26).snap(0).to((layer.width - w) / 2 - q.wx);
          motion.dy.tune(0.26).snap(0).to((layer.height - h) / 2 - q.wy);
        }
      };
      return card;
    });
    this.#zoom = layer.sprite(this.cards[0].picture.image, screen.surface.root);
    this.#zoom.visible = false;
    this.#arrows = [-1, 1].map((step) => {
      const arrow = layer.card("shelf:turn:" + step, 44, 44, (g, w, h) => {
        chevron(g, w / 2, h / 2, step, screen.theme.ink, 7);
      }, parent);
      arrow.owner = screen.id;
      arrow.hittable = false;
      const hit = layer.add(new Target(), arrow);
      hit.owner = screen.id;
      hit.is(KIT_HIT, step, 0, "turn").place(0, 0, 44, 44);
      return arrow;
    });
  }

  get current() { return this.cards[this.#index]; }
  get scrolls() { return this.#visible < this.cards.length; }

  enter(place: PlaceId, load: ShelfOptions["loadPostcard"]) {
    this.#zoom.visible = false;
    const here = Math.max(0, this.cards.findIndex((card) => card.placeId === place));
    this.cards.forEach((card, i) => {
      card.selected = i === here;
      card.load(load);
    });
    this.focus(here, true);
  }

  #columns(width: number, pad: number, side: boolean, peek: boolean) {
    const count = this.cards.length;
    if (count === 1 || width < 440) return 1;
    // A longer name or larger type may need one fewer print between the arrows.
    const g = this.cards[0].screen.surface.kit.g;
    g.font = instrumentFont(14, 600);
    let min = 104;
    for (const card of this.cards) min = Math.max(min, Math.ceil(g.measureText(placeInfo(card.placeId).name).width) + 14);
    if (side) min += Math.ceil(MIN_PHOTO * ASPECT) + 10;
    if (count <= 4 && count * min + (count - 1) * GAP <= width - 2 * pad) return count;
    const room = width - 2 * (peek ? PEEK_SPACE : TURN_SPACE + LIFT_SPACE);
    return Math.max(1, Math.min(4, Math.floor((room + GAP) / (min + GAP))));
  }

  measure(width: number, limit: number, coarse: boolean, pad: number): PrintRow {
    const count = this.cards.length;
    // When the name no longer fits below the photograph, let the
    // neighbouring print move off the row before shrinking the type.
    const line = Math.ceil(22 * uiPreferences.textScale);
    const single = coarse && count > 1 && width < 440;
    const side = (count === 1 && (width >= 440 || limit < 96)) || limit < MIN_PRINT_HEIGHT + line ||
      (single && (limit - line - 10) * ASPECT < SIDE_LABEL);
    const visible = this.#columns(width, pad, side, coarse && side);
    const scrolls = visible < count;
    const peek = coarse && scrolls && (visible === 1 || side);
    const inset = scrolls ? TURN_SPACE + LIFT_SPACE : count === 1 ? Math.ceil(width * 0.03) + 10 : pad;
    const gaps = (visible - 1) * GAP;
    const slot = peek && visible === 1 ? width * 0.69 : (width - 2 * (peek ? PEEK_SPACE : inset) - gaps) / visible;
    const caption = side ? 0 : line;
    const image = (Math.min(limit, 160) - caption - 10) * ASPECT;
    const maxWidth = side ? Math.max(MIN_PHOTO * ASPECT, slot - 10 - SIDE_LABEL) : slot - 10;
    const photo = Math.min(image, maxWidth);
    const h = photo / ASPECT + caption + 10;
    const w = side ? Math.min(slot, Math.max(photo / 0.64, photo + SIDE_LABEL) + 10) : photo + 10;
    const margin = (width - w * visible - gaps) / 2;
    const edge = !scrolls ? 0 : peek ? PEEK_EDGE : Math.max(TURN_SPACE, margin - LIFT_SPACE);
    return { visible, edge, w, h };
  }

  layout(width: number, { visible, edge, w, h }: PrintRow, y: number) {
    this.#visible = visible;
    const clip = this.#window.place(edge, 0, width - 2 * edge, h + y + LIFT_SPACE);
    // A narrow phone can borrow from the gap down to the width of a lifted outline.
    const gap = edge === PEEK_EDGE && (clip.w - w) / 2 < GAP + 14 ? 12 : GAP;
    this.#pitch = w + gap;
    this.#origin = (clip.w - visible * this.#pitch + gap) / 2;
    this.#rail.place(0, 0, this.#pitch * this.cards.length, clip.h);
    const peek = edge === PEEK_EDGE ? this.#origin - gap : 0;
    this.cards.forEach((card, i) => card.arrange(i * this.#pitch, y, w, h, peek));
    this.#arrows[0].place(0, y + h / 2 - 22, 44, 44);
    this.#arrows[1].place(width - 44, y + h / 2 - 22, 44, 44);
    this.focus(this.#index, true);
  }

  focus(index: number, snap = false) {
    this.#index = Math.max(0, Math.min(this.cards.length - 1, index));
    this.#first = Math.max(0, Math.min(this.cards.length - this.#visible, this.#index - Math.floor(this.#visible / 2)));
    const dx = this.#origin - this.#first * this.#pitch;
    const spring = this.#rail.motion().dx;
    if (snap) this.#rail.dx = spring.snap(dx).value;
    else spring.to(dx);
    this.#previews(this.#first, snap);
    this.#arrows[0].visible = this.#window.x >= TURN_SPACE && this.#first > 0;
    this.#arrows[1].visible = this.#window.x >= TURN_SPACE && this.#first + this.#visible < this.cards.length;
  }

  #previews(first: number, snap: boolean) {
    const last = first + this.#visible - 1;
    for (let i = 0; i < this.cards.length; i++) {
      const distance = i < first ? i - first : i > last ? i - last : 0;
      this.cards[i].preview(this.#window.x === PEEK_EDGE ? distance : 0, snap);
    }
  }

  step(direction: number) { this.focus(this.#index + direction); }

  turn(direction: number) {
    const centre = this.#first + Math.floor(this.#visible / 2);
    this.focus(centre + direction);
  }

  drag(dx: number, start: number) {
    const spring = this.#rail.motion().dx;
    const end = this.#origin - (this.cards.length - this.#visible) * this.#pitch;
    this.#rail.dx = spring.snap(Math.max(end, Math.min(this.#origin, start + dx))).value;
    this.#previews((this.#origin - this.#rail.dx) / this.#pitch, true);
  }

  get offset() { return this.#rail.dx; }
  release(dx: number) {
    const distance = Math.abs(dx);
    if (distance < 18) this.focus(this.#index);
    else this.turn(-Math.sign(dx) * Math.max(1, Math.round(distance / this.#pitch)));
  }
}
