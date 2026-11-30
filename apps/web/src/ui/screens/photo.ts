import { Button, Group, IconBubble, KIT_HIT, LabelPill, Scrim, Sparkle, Surface, Target, TYPE, Widget, slideIn } from "@fly/ui";
import type { Kit, KitButton, KitPoint, Sprite } from "@fly/ui";
import type { Frame } from "../../display.ts";
import { TV_FRAME } from "../../display.ts";
import type { Photos } from "../../journal/photos.ts";
import type { Notebook } from "../../notebook/notebook.ts";
import { safeRect } from "../layout.ts";
import { RewardLane } from "../shell/reward-lane.ts";
import { STRINGS } from "../strings.ts";
import { AlbumPrint } from "./album-print.ts";
import type { framingHint } from "./photo-model.ts";
import { photoOffer } from "./photo-model.ts";

const WORDS = STRINGS.photo;
const PRINT_SIDE = 12;
const PRINT_TOP = 25;
const PRINT_FOOT = 12;
const HINT_COLORS = {
  hidden: [0, 0, 0],
  searching: [0.87, 0.97, 1],
  close: [1, 0.84, 0.48],
  ready: [1, 0.66, 0.19],
} as const;


type PhotoFocus = "shutter" | "offer" | "print";

type Actions = {
  back(): void;
  snap(): void;
  zoom(direction: -1 | 1): void;
  album(id: string): void;
  refused(): void;
  changed(): void;
};

class PhotoZoom extends Widget {
  readonly #icon: Sprite;
  readonly #hit: Target;

  constructor(surface: Surface, id: string, label: string, icon: "minus" | "plus", parent: Group, action: () => void) {
    super(surface, id, parent);
    this.#icon = this.layer.sprite(this.kit.icon(icon), this.root);
    this.#hit = this.layer.add(new Target(), this.root).is(KIT_HIT, 0, 0, id);
    this.#hit.owner = surface.owner;
    this.semantic = { name: label, group: "Photo zoom" };
    this.onActivate = action;
  }

  protected layout(w: number, h: number) {
    this.#icon.place((w - 20) / 2, (h - 20) / 2, 20, 20);
    this.#hit.place(0, 0, w, h);
  }
}

export class PhotoMode {
  readonly surface: Surface;
  readonly #actions: Actions;
  readonly #finder: Group;
  readonly #vignette: Sprite;
  readonly #corners: Scrim[];
  readonly #reticle: Sprite;
  readonly #track: Scrim;
  readonly #fill: Scrim;
  readonly #knob: Scrim;
  readonly #flash: Scrim;
  readonly #back: IconBubble;
  readonly #shutter: IconBubble;
  readonly #lane = new RewardLane();
  readonly #printLane: Group;
  readonly #result: Group;
  readonly #print: AlbumPrint;
  readonly #new: LabelPill;
  readonly #zoomOut: PhotoZoom;
  readonly #zoomIn: PhotoZoom;
  readonly #offerButton: Button;
  readonly #reward: Sparkle;
  #frame: Frame | null = null;
  #photos: Photos | null = null;
  #notebook: Notebook | null = null;
  #unsubscribePhoto?: () => void;
  #unsubscribeNotebook?: () => void;
  #offer: ReturnType<typeof photoOffer> = null;
  #journalVersion = -1;
  #attaching = false;
  #shutterReady = true;
  #zoom = 0;
  #hint: ReturnType<typeof framingHint> = "hidden";
  #warmth = 0;

  constructor(kit: Kit, actions: Actions) {
    this.#actions = actions;
    const layer = kit.layer;
    const surface = this.surface = new Surface(kit, "photo");
    surface.root.visible = false;
    this.#finder = layer.add(new Group(), surface.content);
    const vignette = layer.icon("photo:vignette", 128, 128, (g, w, h) => {
      const fade = g.createRadialGradient(w / 2, h / 2, w * 0.28, w / 2, h / 2, w * 0.7);
      fade.addColorStop(0, "rgba(7, 26, 41, 0)");
      fade.addColorStop(0.66, "rgba(7, 26, 41, 0.23)");
      fade.addColorStop(1, "rgba(7, 26, 41, 0.52)");
      g.fillStyle = fade;
      g.fillRect(0, 0, w, h);
    });
    this.#vignette = layer.sprite(vignette, this.#finder);
    this.#corners = Array.from({ length: 8 }, () => layer.add(new Scrim(0.9, 0.99, 1, 0.9), this.#finder));
    for (const mark of this.#corners) mark.radius = 1;
    const ring = layer.icon("photo:reticle", 48, 48, (g) => {
      g.beginPath();
      g.arc(24, 24, 17, 0, Math.PI * 2);
      g.lineWidth = 5;
      g.strokeStyle = "rgba(20, 40, 59, 0.54)";
      g.stroke();
      g.lineWidth = 2.5;
      g.strokeStyle = "#fff";
      g.stroke();
    });
    this.#reticle = layer.sprite(ring, this.#finder);
    this.#reticle.visible = false;
    this.#track = layer.add(new Scrim(0.05, 0.17, 0.25, 0.62), this.#finder);
    this.#fill = layer.add(new Scrim(0.52, 0.92, 0.95, 0.95), this.#finder);
    this.#knob = layer.add(new Scrim(0.92, 1, 1, 1), this.#finder);
    this.#zoomOut = new PhotoZoom(surface, "photo-far", WORDS.far, "minus", this.#finder, () => actions.zoom(1));
    this.#zoomIn = new PhotoZoom(surface, "photo-near", WORDS.near, "plus", this.#finder, () => actions.zoom(-1));
    this.#track.radius = this.#fill.radius = 2;
    this.#knob.radius = 4;
    this.#flash = layer.add(new Scrim(0.93, 1, 1, 0), surface.content);
    this.#flash.motion().opacity.tune(0.22, 1);
    this.#back = new IconBubble(surface, "photo-back", { icon: "back" });
    this.#back.semantic = { name: "Back" };
    this.#back.onActivate = actions.back;
    this.#shutter = new IconBubble(surface, "photo-shutter", { icon: "slot-camera", jelly: true, tint: [0.26, 0.78, 0.89] });
    this.#shutter.semantic = { name: WORDS.shutter };
    this.#shutter.onActivate = actions.snap;

    this.#printLane = layer.add(new Group(), surface.content);
    this.#printLane.visible = false;
    this.#printLane.clipChildren = true;
    this.#result = layer.add(new Group(), this.#printLane);
    this.#result.originX = 0.5;
    this.#result.originY = 0.65;
    this.#print = new AlbumPrint(surface, "photo-print", this.#result, "preview");
    this.#print.onActivate = () => {
      if (this.#print.entry) actions.album(this.#print.entry.id);
    };
    this.#new = new LabelPill(kit, "photo", "new", this.#result);
    this.#new.text = WORDS.fresh;
    this.#offerButton = new Button(surface, "photo-offer", { primary: true, labelSize: TYPE.label });
    this.#offerButton.onActivate = () => { void this.#attach(); };
    this.#reward = new Sparkle(kit, this.#printLane, 7);
    this.#result.visible = this.#offerButton.root.visible = false;
  }

  enter(pointing: boolean) {
    const root = this.surface.root;
    root.visible = true;
    this.#buttonReady();
    this.#checkPrint();
    slideIn(this.#finder, 0, 0, 0.36).motion().scale.tune(0.36).snap(1.035).to(1);
    this.#select("shutter", !pointing);
  }

  leave() {
    this.surface.root.visible = false;
    this.surface.showFocus(false);
    this.#flash.motion().opacity.snap(0);
    this.#reticle.visible = false;
    this.#reward.clear();
  }

  watch(photos: Photos | null, notebook: Notebook | null) {
    if (photos === this.#photos && notebook === this.#notebook) return;
    this.#unsubscribePhoto?.();
    this.#unsubscribeNotebook?.();
    this.#photos = photos;
    this.#notebook = notebook;
    this.#journalVersion = -1;
    this.#clearPrint();
    this.#select("shutter", this.surface.showingFocus);
    this.#unsubscribePhoto = photos?.onPhoto((entry) => {
      if (!entry.size) return;
      const journal = photos.journal;
      if (!journal) return;
      this.#attaching = false;
      this.#journalVersion = journal.changes;
      this.#lane.reset();
      this.#result.visible = true;
      this.#print.show(entry, (photo) => journal.picture(photo));
      this.#refreshOffer();
      slideIn(this.#result, 5, -24, 0.48).motion().rotation.tune(0.5, 0.68).snap(-0.12).to(0);
    });
    this.#unsubscribeNotebook = notebook?.onPhotograph(({ entryId, photo }) => {
      if (photo?.[0] === this.#print.entry?.id && entryId === this.#offer?.entry.id) {
        this.#reward.burst(this.#result.x + this.#result.w / 2, this.#result.y + this.#result.h / 2, 34);
      }
      this.#refreshOffer();
    });
  }

  layout(frame: Frame) {
    this.#frame = frame;
    const safe = safeRect(frame);
    const { width, height } = frame.design;
    // The TV's safe area is its title-safe area, already well in from the edge.
    const margin = frame === TV_FRAME ? 8 : frame.coarse ? 13 : 23;
    const left = safe.x + margin;
    const right = safe.x + safe.w - margin;
    const top = safe.y + margin;
    const bottom = safe.y + safe.h - margin;
    const mid = (left + right) / 2;
    this.#finder.place(0, 0, width, height);
    this.#vignette.place(0, 0, width, height);
    this.#flash.place(0, 0, width, height);
    const arm = Math.min(27, safe.w * 0.07);
    const c = this.#corners;
    c[0].place(left, top, arm, 2);
    c[1].place(left, top, 2, arm);
    c[2].place(right - arm, top, arm, 2);
    c[3].place(right - 2, top, 2, arm);
    c[4].place(left, bottom - 2, arm, 2);
    c[5].place(left, bottom - arm, 2, arm);
    c[6].place(right - arm, bottom - 2, arm, 2);
    c[7].place(right - 2, bottom - arm, 2, arm);

    const portrait = safe.w < safe.h * 0.9;
    const shutter = frame.coarse ? 54 : 56;
    const showOffer = this.#offerButton.root.visible;
    const offerMax = Math.max(1, right - left - 24);
    const offer = this.#offer;
    if (offer) {
      const full = WORDS.add(offer.entry.name);
      const short = Button.widthFor(this.surface.kit, { label: full, labelSize: TYPE.label }) > offerMax;
      this.#offerButton.label = short ? WORDS.addShort(offer.entry.name) : full;
      this.#offerButton.icon = short ? "home-notebook" : undefined;
    }
    const offerW = Math.min(offerMax, Button.widthFor(this.surface.kit, { label: this.#offerButton.label, labelSize: TYPE.label, icon: this.#offerButton.icon }));
    const offerX = right - offerW - 12;
    const stack = !portrait && showOffer && offerX < mid + shutter / 2 + 12;
    const controlsY = bottom - shutter - 10 - (portrait && showOffer ? 48 : 0);
    const shutterX = mid - (portrait ? 13 : 0);
    this.#back.place(left + 12, controlsY + (shutter - 44) / 2, 44, 44);
    this.#shutter.place(shutterX - shutter / 2, controlsY, shutter, shutter);

    this.#track.place(mid - 45, top + 16, 90, 4);
    this.#zoomOut.place(mid - 83, top, 44, 36);
    this.#zoomIn.place(mid + 39, top, 44, 36);
    this.#setZoom();
    const offerY = portrait ? bottom - 46 : stack ? controlsY - 58 : controlsY + 2;
    this.#offerButton.place(portrait ? mid - offerW / 2 : offerX, offerY, offerW, 44);

    const print = this.#print.entry;
    const printRight = right - 12;
    const printMax = portrait ? printRight - shutterX - shutter / 2 - 11 : safe.w < 690 ? 132 : 182;
    const ratio = print?.w && print.h ? print.w / print.h : frame.aspect;
    const printBottom = portrait ? (showOffer ? offerY - 10 : bottom - 10) : (showOffer ? offerY : controlsY) - 10;
    const apertureW = Math.max(1, Math.min(printMax, (right - left) * 0.54) - 12);
    const apertureH = Math.max(1, Math.min(portrait ? 112 : 130, printBottom - top - 33));
    const imageW = Math.min(apertureW, apertureH * ratio);
    const printW = imageW + 12;
    const printH = imageW / ratio + 33;
    this.#result.place(PRINT_SIDE, PRINT_TOP, printW, printH);
    this.#print.place(0, 0, printW, printH);
    this.#new.placeAt(32, -8);
  }

  point(point: KitPoint) {
    if (point.type === "down") {
      const widget = point.hit?.id && this.surface.widgets.get(point.hit.id);
      this.surface.focusOn(widget || this.#shutter);
      this.surface.showFocus(false);
    }
    return this.surface.point(point);
  }

  press(button: KitButton, repeat: boolean) {
    if (button === "up" || button === "down") {
      this.surface.showFocus(true);
      this.#actions.zoom(button === "up" ? -1 : 1);
      return;
    }
    if (repeat) return;
    if (button === "back") this.#actions.back();
    else if (button === "select") {
      this.surface.showFocus(true);
      this.surface.focus.current?.select();
    }
    else if (button === "right" && this.#print.entry) {
      this.#select(this.surface.focus.current === this.#shutter && this.#offerButton.focusable ? "offer" : "print");
    } else if (button === "left") {
      this.#select(this.surface.focus.current === this.#print && this.#offerButton.focusable ? "offer" : "shutter");
    }
  }

  snap() {
    this.#select("shutter", false);
    this.#shutter.select();
  }

  flash() {
    this.#flash.motion().opacity.snap(0.68).to(0);
  }

  hint(hint: ReturnType<typeof framingHint>) {
    this.#hint = hint;
  }

  get hasPrint() { return this.#print.entry !== undefined; }

  update(dt: number, zoom: number, x: number, y: number, radius = 0) {
    this.#checkPrint();
    this.#buttonReady();
    this.#zoom += (zoom - this.#zoom) * Math.min(1, dt * 12);
    this.#setZoom();
    this.#placePrint(x, y, radius);
    const ring = this.#reticle;
    const d = 30;
    const { w, h } = this.#finder;
    const rx = (x + 1) * w / 2 - d / 2;
    const ry = (1 - y) * h / 2 - d / 2;
    const safe = this.#frame?.safe;
    // Keep the cue centred on the fly. Moving it in from a cut edge would point away from the fly.
    ring.visible = safe !== undefined && this.#hint !== "hidden"
      && rx >= safe.left && ry >= safe.top && rx + d <= w - safe.right && ry + d <= h - safe.bottom;
    if (ring.visible) {
      ring.place(rx, ry, d, d);
      const target = this.#hint === "ready" ? 2 : this.#hint === "close" ? 1 : 0;
      this.#warmth += (target - this.#warmth) * Math.min(1, dt * 12);
      const cold = this.#warmth < 1 ? HINT_COLORS.searching : HINT_COLORS.close;
      const warm = this.#warmth < 1 ? HINT_COLORS.close : HINT_COLORS.ready;
      const t = this.#warmth < 1 ? this.#warmth : this.#warmth - 1;
      ring.tint(cold[0] + t * (warm[0] - cold[0]), cold[1] + t * (warm[1] - cold[1]), cold[2] + t * (warm[2] - cold[2]));
    }
    this.surface.update(dt);
  }

  // The print can move out of the reward lane while the fly crosses it.
  get accessPrint() {
    return this.hasPrint ? { id: this.#print.id, name: WORDS.openPrint, kind: "action" as const } : undefined;
  }

  openPrint() {
    if (this.hasPrint) this.#print.select();
  }

  get accessBody() {
    return WORDS.framingHint[this.#hint];
  }

  #placePrint(ndcX: number, ndcY: number, radius: number) {
    if (!this.hasPrint) return;
    const lane = this.#lane;
    const topLeft = this.#corners[0];
    const topRight = this.#corners[2];
    const bottomLeft = this.#corners[4];
    const { w, h } = this.#finder;
    lane.begin(topLeft.x + 6, topLeft.y + 34, topRight.x + topRight.w - 6, bottomLeft.y - 8, (ndcX + 1) * w / 2, (1 - ndcY) * h / 2, radius);
    const back = this.#back.root;
    const shutter = this.#shutter.root;
    const offer = this.#offerButton.root;
    lane.block(back.x, back.y, back.w, back.h);
    lane.block(shutter.x, shutter.y, shutter.w, shutter.h);
    if (offer.visible) lane.block(offer.x, offer.y, offer.w, offer.h);
    const width = this.#result.w + PRINT_SIDE * 2;
    const height = this.#result.h + PRINT_TOP + PRINT_FOOT;
    const visible = lane.place(width, height, true, true);
    this.#printLane.visible = visible;
    if (visible) this.#printLane.place(lane.x, lane.y, width, height);
    else if (this.surface.focus.current === this.#print) this.#select(this.#offerButton.focusable ? "offer" : "shutter", this.surface.showingFocus);
  }

  publish(data: DOMStringMap) {
    data.photoPrint = this.#print.entry?.id ?? "";
    data.photoReady = String(this.#print.ready);
    data.photoOffer = this.#offer?.entry.id ?? "";
    data.photoNew = String(!!this.#offer?.fresh);
    const focus = this.surface.focus.current;
    data.photoFocus = focus === this.#print ? "print" : focus === this.#offerButton ? "offer"
      : focus === this.#shutter ? "shutter" : focus?.id ?? "";
    data.photoHint = this.#hint;
    data.photoZoom = this.#zoom.toFixed(3);
  }

  #buttonReady() {
    const ready = this.#photos?.canSnap ?? false;
    if (ready === this.#shutterReady) return;
    this.#shutterReady = ready;
    this.#shutter.semantic!.disabled = !ready;
    this.#shutter.root.motion().opacity.tune(0.14).to(ready ? 1 : 0.45);
    this.#actions.changed();
  }

  #setZoom() {
    const { x, y, w, h } = this.#track;
    this.#fill.place(x, y, Math.max(2, w * this.#zoom), h);
    this.#knob.place(x + w * this.#zoom - 4, y - 2, 8, 8);
  }

  #select(focus: PhotoFocus, visible = true) {
    const widget = focus === "print" ? this.#print : focus === "offer" ? this.#offerButton : this.#shutter;
    const changed = this.surface.focus.current !== widget;
    this.surface.focusOn(widget);
    this.surface.showFocus(visible);
    if (changed && this.surface.root.visible) this.#actions.changed();
  }

  #checkPrint() {
    const print = this.#print.entry;
    const journal = this.#photos?.journal;
    if (!print || !journal || journal.changes === this.#journalVersion) return;
    this.#journalVersion = journal.changes;
    if (!journal.entries.some((entry) => entry.id === print.id && entry.size > 0)) {
      this.#clearPrint();
      this.#select("shutter", this.surface.showingFocus);
      this.#actions.changed();
    }
  }

  #clearPrint() {
    const wasShowing = this.#result.visible;
    this.#offer = null;
    this.#attaching = false;
    this.#print.show(undefined);
    this.#result.visible = this.#offerButton.root.visible = this.#printLane.visible = false;
    this.#new.show(false);
    if (wasShowing && this.#frame) this.layout(this.#frame);
  }

  #refreshOffer() {
    const print = this.#print.entry;
    const notebook = this.#notebook;
    const linked = !!(print && notebook?.hasPhoto(print.id));
    this.#offer = print && notebook && !linked ? photoOffer(print, notebook.state) : null;
    const offer = this.#offer;
    this.#new.show(!!offer?.fresh);
    this.#offerButton.root.visible = !!offer || linked;
    this.#offerButton.label = linked ? WORDS.added : offer ? WORDS.add(offer.entry.name) : "";
    this.#offerButton.semantic = offer ? { name: WORDS.add(offer.entry.name) } : undefined;
    this.#offerButton.icon = linked ? "check" : undefined;
    this.#offerButton.enabled = !!offer && !this.#attaching;
    if (this.surface.focus.current === this.#offerButton && !offer) this.#select("shutter", this.surface.showingFocus);
    if (this.#frame) this.layout(this.#frame);
    if (this.surface.root.visible) this.#actions.changed();
  }

  async #attach() {
    const photos = this.#photos;
    const entry = this.#offer?.entry;
    const print = this.#print.entry;
    if (!photos || !entry || !print || this.#attaching) return;
    this.#attaching = true;
    this.#offerButton.enabled = false;
    const kept = await photos.attach(entry.id, print.id).catch(() => false);
    if (photos !== this.#photos || print !== this.#print.entry) return;
    this.#attaching = false;
    this.#refreshOffer();
    if (!kept) this.#actions.refused();
  }
}
