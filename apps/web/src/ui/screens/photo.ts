import { Button, Glass, Group, IconBubble, KIT_HIT, LabelPill, Scrim, Sparkle, Surface, Target, TYPE, Widget, slideIn, uiPreferences, write } from "@fly/ui";
import type { Card, Kit, KitButton, KitPoint, Sprite } from "@fly/ui";
import type { Frame } from "../../display.ts";
import { TV_FRAME } from "../../display.ts";
import type { Photos } from "../../journal/photos.ts";
import { ENTRY_BY_ID } from "../../notebook/catalog.ts";
import type { Notebook } from "../../notebook/notebook.ts";
import { phoneLayout, safeRect } from "../layout.ts";
import { STRINGS } from "../strings.ts";
import { printCriteria } from "./album-model.ts";
import { entryIcon } from "./notebook-model.ts";
import { drawPrintCriteria } from "./photo-criteria.ts";
import { AlbumPrint } from "./album-print.ts";
import type { framingHint } from "./photo-model.ts";
import { photoOffer } from "./photo-model.ts";

const WORDS = STRINGS.photo;
const REVIEW_HOLD = 1.25;
const STARS_AT = 0.36;
const SIGHTING_AT = 0.65;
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
  readonly glass = new Glass();
  readonly #icon: Sprite;
  readonly #hit: Target;

  constructor(surface: Surface, id: string, label: string, icon: "minus" | "plus", parent: Group, action: () => void) {
    super(surface, id, parent);
    this.layer.add(this.glass, this.root);
    this.#icon = this.layer.sprite(this.kit.icon(icon), this.root);
    this.#hit = this.layer.add(new Target(), this.root).is(KIT_HIT, 0, 0, id);
    this.#hit.owner = surface.owner;
    this.semantic = { name: label, group: "Photo zoom" };
    this.onActivate = action;
  }

  protected layout(w: number, h: number) {
    this.glass.place((w - h) / 2, 0, h, h).radius = h / 2;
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
  readonly #result: Group;
  readonly #print: AlbumPrint;
  readonly #judging: Group;
  readonly #criteria: Card;
  readonly #offerBook: Sprite;
  readonly #offerGlyph: Sprite;
  readonly #offerCue: Sprite;
  readonly #offerLabel: LabelPill;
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
  #reviewTime = Infinity;
  #reviewing = false;
  #revealed = false;
  #spotlight = "";
  #thumbnailScale = 0.42;
  #subjectX = 0;
  #resultOnLeft = false;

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

    this.#result = layer.add(new Group(), surface.content);
    this.#result.originX = this.#result.originY = 1;
    this.#print = new AlbumPrint(surface, "photo-print", this.#result, "preview");
    this.#print.onActivate = () => {
      if (this.#print.entry) actions.album(this.#print.entry.id);
    };
    this.#judging = layer.add(new Group(), this.#result);
    const judgeGlass = layer.add(new Glass(), this.#judging);
    judgeGlass.radius = 12;
    judgeGlass.solid = true;
    this.#criteria = layer.card("photo:criteria", 1, 1, (g, w, h) => {
      const score = this.#print.entry?.assessment?.score;
      if (!score) return;
      write(g, WORDS.pictureScore, w / 2, 13, { size: TYPE.min, align: "center", width: w });
      g.save();
      g.translate(0, 24);
      drawPrintCriteria(g, w, h - 28, score);
      g.restore();
    }, judgeGlass);
    this.#criteria.hittable = false;
    this.#offerButton = new Button(surface, "photo-offer", { primary: true });
    this.#offerButton.onActivate = () => { void this.#attach(); };
    this.#offerBook = layer.sprite(kit.icon("home-notebook"), this.#offerButton.root);
    this.#offerGlyph = layer.sprite(kit.icon("home-notebook"), this.#offerButton.root);
    this.#offerCue = layer.sprite(kit.icon("chevron-right"), surface.content);
    this.#offerLabel = new LabelPill(kit, "photo", "offer", surface.content);
    this.#reward = new Sparkle(kit, surface.content, 7);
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
    this.#flash.opacity = this.#flash.motion().opacity.snap(0).value;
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
      this.#reviewTime = 0;
      this.#reviewing = true;
      this.#revealed = false;
      this.#spotlight = "";
      this.#resultOnLeft = Number.isFinite(this.#subjectX) && this.#subjectX > 0.2;
      this.#result.visible = true;
      this.#print.revealStars(false);
      this.#print.show(entry, (photo) => journal.picture(photo));
      this.#refreshOffer();
      this.#judging.opacity = this.#judging.motion().opacity.snap(0).value;
      const offer = this.#offerButton.root;
      offer.opacity = offer.motion().opacity.snap(0).value;
      const motion = slideIn(this.#result, 0, -18, 0.4).motion();
      this.#result.scale = motion.scale.snap(1).value;
      motion.rotation.tune(0.36, 0.78).snap(uiPreferences.reduceMotion ? 0 : 0.045).to(0);
    });
    this.#unsubscribeNotebook = notebook?.onPhotograph(({ entryId, photo }) => {
      if (photo?.[0] === this.#print.entry?.id && entryId === this.#offer?.entry.id) {
        this.#reward.burst(this.#offerButton.root.x + 36, this.#offerButton.root.y + 22, 26);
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
    const phone = phoneLayout(frame);
    const shutter = frame.coarse ? 54 : 56;
    const controlsY = bottom - shutter - 10;
    const backX = phone ? left : left + 12;
    const zoomW = 44;
    const gap = 5;
    const shutterX = phone ? Math.max(mid - shutter / 2, backX + 44 + 2 * gap + zoomW) : mid - shutter / 2;
    this.#back.place(backX, controlsY + (shutter - 44) / 2, 44, 44);
    this.#shutter.place(shutterX, controlsY, shutter, shutter);

    this.#track.place(mid - 45, top + 16, 90, 4);
    const zoomY = phone ? controlsY + (shutter - 44) / 2 : top;
    this.#zoomOut.glass.visible = this.#zoomIn.glass.visible = phone;
    this.#zoomOut.place(phone ? shutterX - gap - zoomW : mid - 83, zoomY, zoomW, phone ? 44 : 36);
    this.#zoomIn.place(phone ? shutterX + shutter + gap : mid + 39, zoomY, zoomW, phone ? 44 : 36);
    this.#setZoom();

    const trayRight = right - 8;
    const stackOffer = phone && trayRight - 74 < shutterX + shutter + gap + zoomW + 12;
    const offerY = stackOffer ? controlsY - 53 : controlsY + (shutter - 44) / 2;
    this.#offerButton.place(trayRight - 74, offerY, 74, 44);
    this.#offerBook.place(9, 9, 26, 26);
    this.#offerGlyph.place(36, 9, 26, 26);
    this.#offerCue.place(phone ? trayRight - 98 : shutterX + shutter + 7, offerY + (44 - 17) / 2, 17, 17);
    this.#offerLabel.placeAt(trayRight - Math.max(37, this.#offerLabel.width / 2), offerY - 35);

    const print = this.#print.entry;
    const ratio = print?.w && print.h ? print.w / print.h : frame.aspect;
    const resultW = Math.min(portrait ? 262 : 242, right - left - 16);
    const judgeH = 70;
    const judgeW = portrait ? Math.floor(resultW * 0.62) : resultW;
    const resultFoot = stackOffer ? 90 : 30;
    const imageH = Math.max(1, portrait
      ? Math.min(133, (resultW - judgeW - 18) / ratio, controlsY - top - Math.max(80, resultFoot + 33))
      : Math.min(114, (resultW - 12) / ratio, controlsY - top - 36 - judgeH - 27 - resultFoot));
    const printW = portrait ? resultW - judgeW - 6 : resultW;
    const printH = imageH + 33;
    const resultH = portrait ? Math.max(printH, judgeH) : judgeH + 5 + printH;
    const printX = portrait && !this.#resultOnLeft ? judgeW + 6 : 0;
    const judgeX = portrait && this.#resultOnLeft ? printW + 6 : 0;
    this.#result.originX = this.#resultOnLeft ? 0 : 1;
    this.#result.place(this.#resultOnLeft ? left + 8 : trayRight - resultW, controlsY - resultH - resultFoot, resultW, resultH);
    this.#judging.place(judgeX, portrait ? resultH - judgeH : 0, judgeW, judgeH);
    this.#criteria.parent!.place(0, 0, judgeW, judgeH);
    this.surface.kit.layer.resizeCard(this.#criteria, judgeW - 10, judgeH);
    this.#criteria.place(5, 0, judgeW - 10, judgeH);
    this.#print.place(printX, resultH - printH, printW, printH);
    this.#thumbnailScale = Math.min(1, (portrait ? 61 : 96) / printW);
    if (!this.#reviewing) this.#result.motion().scale.to(this.#thumbnailScale);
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
    const opacity = this.#flash.motion().opacity;
    this.#flash.opacity = opacity.snap(uiPreferences.reduceMotion ? 0.23 : 0.78).value;
    opacity.to(0);
  }

  hint(hint: ReturnType<typeof framingHint>) {
    this.#hint = hint;
  }

  get hasPrint() { return this.#print.entry !== undefined; }

  update(dt: number, zoom: number, x: number, y: number) {
    this.#checkPrint();
    this.#buttonReady();
    this.#zoom += (zoom - this.#zoom) * Math.min(1, dt * 12);
    this.#setZoom();
    this.#subjectX = x;
    this.#updateReview(dt);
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

  get accessPrint() {
    return this.hasPrint ? { id: this.#print.id, name: WORDS.openPrint, kind: "action" as const } : undefined;
  }

  openPrint() {
    if (this.hasPrint) this.#print.select();
  }

  get accessBody() {
    return this.#spotlight || WORDS.framingHint[this.#hint];
  }

  #updateReview(dt: number) {
    if (this.#reviewing && this.#print.ready) {
      this.#reviewTime += dt;
      const score = this.#print.entry?.assessment?.score;
      if (this.#reviewTime >= STARS_AT && !this.#revealed) {
        this.#revealed = true;
        this.#print.revealStars(true);
        this.#judging.motion().opacity.tune(0.21).to(1);
        if (score) {
          this.#spotlight = [WORDS.pictureScore, STRINGS.album.score(score.stars),
            ...printCriteria(score).map((value, i) => `${STRINGS.album.criteria[i]} ${Math.round(value * 100)} percent`)].join(". ");
          this.#actions.changed();
        }
        if (score?.stars === 3) this.#reward.burst(this.#result.x + this.#print.root.x + this.#print.root.w - 30, this.#result.y + this.#result.h - 14, 22);
      }
      if (this.#reviewTime >= SIGHTING_AT) this.#offerButton.root.motion().opacity.to(1);
      if (this.#reviewTime >= REVIEW_HOLD) {
        this.#reviewing = false;
        this.#judging.motion().opacity.tune(0.18).to(0);
        const motion = this.#result.motion();
        if (uiPreferences.reduceMotion) this.#result.scale = motion.scale.snap(this.#thumbnailScale).value;
        else motion.scale.tune(0.38, 0.91).to(this.#thumbnailScale);
      }
    }
    const cue = this.surface.showingFocus && this.surface.focus.current === this.#shutter && this.hasPrint;
    this.#offerCue.visible = cue;
    const offer = this.#offerButton;
    this.#offerLabel.show(offer.root.visible && (offer.hovered || offer.focused || this.#reviewing && this.#reviewTime >= SIGHTING_AT));
  }

  publish(data: DOMStringMap) {
    data.photoPrint = this.#print.entry?.id ?? "";
    data.photoReady = String(this.#print.ready);
    data.photoReview = this.#reviewing ? this.#revealed ? "score" : "print" : "";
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
    if (focus === "offer") widget.root.motion().opacity.to(1);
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
    this.#result.visible = this.#offerButton.root.visible = false;
    this.#offerLabel.show(false);
    this.#reviewing = false;
    this.#spotlight = "";
    if (wasShowing && this.#frame) this.layout(this.#frame);
  }

  #refreshOffer() {
    const print = this.#print.entry;
    const notebook = this.#notebook;
    const link = print && notebook ? print.assessment?.matches.find((id) => notebook.state.grants[id]?.[4]?.[0] === print.id) : undefined;
    this.#offer = print && notebook && !link ? photoOffer(print, notebook.state) : null;
    const offer = this.#offer;
    const entry = offer?.entry ?? ENTRY_BY_ID[link ?? print?.assessment?.matches[0] ?? ""];
    this.#judging.visible = !!print?.assessment;
    this.#print.previewGlyph = entry ? entryIcon(entry) : "home-album";
    this.#criteria.invalidate();
    this.#offerButton.root.visible = !!entry;
    this.#offerBook.image = this.surface.kit.icon(link ? "check" : "home-notebook");
    this.#offerGlyph.visible = !!entry;
    if (entry) this.#offerGlyph.image = this.surface.kit.icon(entryIcon(entry));
    this.#offerLabel.text = entry?.name ?? "";
    this.#offerButton.semantic = offer ? { name: WORDS.add(offer.entry.name) } : undefined;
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
