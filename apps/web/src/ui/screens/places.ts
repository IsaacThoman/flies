import { Button, Grid, Group, IconBubble, KIT_HIT, MOTION, Panel, RADIUS, Scrim, Sparkle, Surface, Target, TYPE, Widget, lines, measure, paragraph, slideIn, slideOut, uiPreferences, write } from "@fly/ui";
import type { Card, HitMap, Kit, KitPoint } from "@fly/ui";
import type { RemoteButton } from "@fly/contracts";
import type { Frame } from "../../display.ts";
import type { Notebook } from "../../notebook/notebook.ts";
import type { PlaceId } from "../../places/catalog.ts";
import { drawSealCount, sealDescription, sealIcon, sealMoments, sealMomentIcon, waxSeal } from "../seals.ts";
import { STRINGS } from "../strings.ts";
import { momentLabel } from "./notebook-model.ts";
import { POSTCARD_ORDER, placeCards, placesLayout } from "./places-model.ts";
import type { PlaceCardState } from "./places-model.ts";
import type { Point, Screen, ScreenId } from "./types.ts";

const WORDS = STRINGS.places;
const LEAVE: KitPoint = { type: "leave", x: 0, y: 0, dx: 0, dy: 0, tap: false, hit: null };
const HEADER = 53;
const PREVIEW_SHADE = 0.37;

function postcardDetails(state: PlaceCardState) {
  if (state.seal) return sealDescription(state.seal);
  return [state.home ? WORDS.home : "", state.here ? WORDS.here : ""].filter(Boolean).join(". ");
}

export function openPlaces(shell: { open(screen: ScreenId): void }) {
  shell.open("places");
}

interface PlacesHost {
  readonly shape: Frame;
  readonly here: PlaceId;
  readonly settings: { place: PlaceId };
  readonly notebook: Notebook;
  readonly glyphs: unknown;
  readonly placesAvailable: boolean;
  travelTo(place: PlaceId): void;
  makeHome(place: PlaceId): void;
  takePlaceReveal(place: PlaceId): boolean;
  back(): void;
}

function paper(g: CanvasRenderingContext2D, w: number, h: number, top: string, bottom: string) {
  const fill = g.createLinearGradient(0, 0, 0, h);
  fill.addColorStop(0, top);
  fill.addColorStop(1, bottom);
  g.fillStyle = "rgba(26,64,81,0.24)";
  g.beginPath();
  g.roundRect(1, 2, w - 2, h - 2, 10);
  g.fill();
  g.fillStyle = fill;
  g.beginPath();
  g.roundRect(1, 1, w - 2, h - 3, 10);
  g.fill();
  g.strokeStyle = "rgba(70,131,151,0.42)";
  g.stroke();
  g.beginPath();
  g.roundRect(2, 2, w - 4, h - 5, 9);
  g.strokeStyle = "rgba(255,255,255,0.65)";
  g.stroke();
}

function artwork(g: CanvasRenderingContext2D, w: number, h: number, state: PlaceCardState, image?: HTMLImageElement) {
  paper(g, w, h, "#fffffb", "#eaf4f6");
  const caption = h >= 120 ? 31 : 24;
  const inset = 6;
  const width = Math.max(1, w - 2 * inset);
  const height = Math.max(1, h - caption - inset);
  g.save();
  g.beginPath();
  g.roundRect(inset, inset, width, height, 5);
  g.clip();
  g.fillStyle = state.colour;
  g.fillRect(inset, inset, width, height);
  if (image) {
    const scale = Math.max(width / image.width, height / image.height);
    const iw = image.width * scale, ih = image.height * scale;
    g.drawImage(image, (w - iw) / 2, inset + (height - ih) / 2, iw, ih);
  }
  g.restore();
  write(g, state.name, 10, h - caption / 2, { size: w < 180 ? TYPE.min : TYPE.label, width: w - 20 });
}

function envelope(g: CanvasRenderingContext2D, w: number, h: number, state: PlaceCardState, preview: boolean) {
  const seal = state.seal!;
  const label = seal.moment ? momentLabel(seal.moment) : "";
  const compact = !preview && (h < 114 || measure(g, label, TYPE.min) > w - 12);
  paper(g, w, h, "#eff8f8", "#deedef");
  const fold = h * (preview ? 0.38 : compact ? 0.53 : 0.46);
  g.save();
  g.beginPath();
  g.roundRect(1, 1, w - 2, h - 2, 10);
  g.clip();
  g.strokeStyle = "#bbd2d8";
  g.beginPath();
  g.moveTo(0, h);
  g.lineTo(w * 0.37, fold - 1);
  g.moveTo(w, h);
  g.lineTo(w * 0.63, fold - 1);
  g.stroke();
  g.beginPath();
  g.moveTo(0, 6);
  g.lineTo(w * 0.45, fold);
  g.quadraticCurveTo(w * 0.5, fold + 7, w * 0.55, fold);
  g.lineTo(w, 6);
  g.closePath();
  const gloss = g.createLinearGradient(0, 0, 0, fold);
  gloss.addColorStop(0, "#fbfefe");
  gloss.addColorStop(1, "#deedf0");
  g.fillStyle = gloss;
  g.fill();
  g.stroke();
  g.restore();
  const cx = w / 2;
  const d = preview ? Math.min(68, h * 0.29) : Math.min(36, h * 0.30);
  const nameSize = preview && h >= 165 ? TYPE.emphasis : TYPE.min;
  const stamp = w - measure(g, state.name, nameSize) >= 52;
  if (stamp) sealIcon(g, `place-${state.id}`, w - 17, 17, 22);
  write(g, state.name, cx, preview ? Math.max(16, h * 0.14) : 15,
    { size: nameSize, align: "center", width: w - (stamp ? 48 : 10) });
  waxSeal(g, sealMomentIcon(seal), cx, fold, d, state.colour);
  if (preview) {
    const words = STRINGS.seals;
    const textY = Math.max(fold + d / 2 + 16, h * 0.64);
    // Both moments where they fit in two lines; else the one to set up, as on the small card.
    const both = `${words.opensWhen}: ${sealMoments(seal)}`;
    const opens = lines(g, both, w - 24, TYPE.label, 2).join(" ") === both ? both : `${words.opensWhen}: ${label}`;
    const titleH = seal.moment ? paragraph(g, opens, cx, textY, w - 24,
      { size: TYPE.label, align: "center", lines: 2 }) : 0;
    write(g, seal.moment ? words.orAtCount(seal.count, seal.have) : words.atCount(seal.count, seal.have),
      cx, textY + titleH / 2 + 20, { size: TYPE.min, align: "center", width: w - 18, ink: "soft" });
  } else {
    if (!compact && label) write(g, label, cx, h - 35,
      { size: TYPE.min, align: "center", width: w - 12 });
    drawSealCount(g, seal, cx, h - 15);
  }
}

class Postcard extends Widget {
  readonly #picture: Card;
  readonly #window: Group;
  readonly #underlay: Group;
  readonly #badge: Card;
  readonly #badgeIcon;
  readonly #scenery;
  readonly #target: Target;
  #sparkle?: Sparkle;
  #pocket?: Card;
  #openEnvelope?: Card;
  #revealing = 0;
  readonly #preview: boolean;
  #state: PlaceCardState;
  image?: HTMLImageElement;

  constructor(surface: Surface, id: string, parent: Group, state: PlaceCardState, focusable = true) {
    super(surface, id, parent, focusable);
    this.#state = state;
    this.#preview = !focusable;
    this.#window = this.layer.add(new Group(), this.root);
    this.#window.clipChildren = true;
    this.#underlay = this.layer.add(new Group(), this.#window);
    this.#picture = this.card("print", 1, 1, (g, w, h) => {
      if (this.#state.seal) envelope(g, w, h, this.#state, this.#preview);
      else artwork(g, w, h, this.#state, this.image);
    }, this.#window);
    this.#badge = this.card("badge", 66, 25, (g, w, h) => {
      paper(g, w, h, "#fffffb", "#eef9fb");
      write(g, this.#state.home ? WORDS.home : WORDS.here, 23, h / 2, { size: TYPE.min, width: w - 25 });
    });
    this.#badgeIcon = this.layer.sprite(this.kit.icon(state.home ? "place-house" : `place-${state.id}`), this.root);
    this.#scenery = this.layer.sprite(this.kit.icon(`place-${state.id}`), this.root);
    this.#target = this.layer.add(new Target(), this.root).is(KIT_HIT, 0, 0, this.id);
    this.#target.owner = surface.owner;
    this.#target.visible = focusable;
    this.#picture.hittable = this.#badge.hittable = false;
    this.setState(state, undefined);
  }

  setState(state: PlaceCardState, image: HTMLImageElement | undefined) {
    if (state.id !== this.#state.id || image !== this.image) {
      this.#picture.invalidate();
      this.#scenery.image = this.kit.icon(`place-${state.id}`);
    }
    const previous = this.#state.seal;
    if (state.seal?.have !== previous?.have || state.seal?.count !== previous?.count ||
        state.seal?.moment !== previous?.moment) this.#picture.invalidate();
    if (state.home !== this.#state.home) {
      this.#badge.invalidate();
      this.#badgeIcon.image = this.kit.icon(state.home ? "place-house" : `place-${state.id}`);
    }
    this.#state = state;
    this.image = image;
    this.#scenery.visible = !state.seal && !image;
    this.#badge.visible = this.#badgeIcon.visible = (state.home || state.here) && !state.seal;
  }

  protected override describeContents() {
    return { name: this.#state.name, description: postcardDetails(this.#state) };
  }

  reveal() {
    this.#revealing = MOTION.rise * 2;
    const w = this.root.w;
    const h = this.root.h * 0.57;
    this.#openEnvelope = this.card("open-envelope", w, this.root.h, (g, w, h) => {
      paper(g, w, h, "#dbecef", "#f0f8fa");
      g.fillStyle = "#f4fafb";
      g.strokeStyle = "#bdd2d7";
      g.beginPath();
      g.moveTo(1, h * 0.47);
      g.lineTo(w / 2, 4);
      g.lineTo(w - 1, h * 0.47);
      g.closePath();
      g.fill();
      g.stroke();
    }, this.#underlay);
    this.#openEnvelope.hittable = false;
    this.#pocket = this.card("pocket", w, h, (g, w, h) => {
      paper(g, w, h, "#f9fcfc", "#e0eef2");
      g.strokeStyle = "#b8d0d6";
      g.beginPath();
      g.moveTo(7, h - 5);
      g.lineTo(w / 2, h * 0.32);
      g.lineTo(w - 7, h - 5);
      g.stroke();
    }, this.#window);
    this.#pocket.hittable = false;
    this.#pocket.place(0, this.root.h - h, w, h);
    slideIn(this.#picture, 0, h);
    this.#sparkle ??= new Sparkle(this.kit, this.root, 6);
    this.#sparkle.burst(w / 2, this.root.h / 2, Math.min(42, this.root.h / 4));
  }

  override update(dt: number) {
    if (this.#revealing <= 0) return;
    const was = this.#revealing;
    this.#revealing -= dt;
    if (was > MOTION.rise * 1.5 && this.#revealing <= MOTION.rise * 1.5 && this.#pocket) {
      slideOut(this.#pocket, 0, this.#pocket.h * 0.65);
      if (this.#openEnvelope) slideOut(this.#openEnvelope, 0, this.#pocket.h * 0.65);
    }
    if (this.#revealing > 0) return;
    if (this.#pocket) this.layer.remove(this.#pocket);
    if (this.#openEnvelope) this.layer.remove(this.#openEnvelope);
    this.#pocket = this.#openEnvelope = undefined;
    this.#sparkle?.clear();
  }

  protected layout(w: number, h: number) {
    // Cap the atlas footprint on phones, whose stacked prints are larger than the TV's.
    this.#window.place(0, 0, w, h);
    const density = this.#preview ? 1 : Math.min(1, 246 / w, 160 / h);
    this.resize(this.#picture, w * density, h * density);
    this.#picture.place(0, 0, w, h);
    this.#badge.place(w - 73, 9, 66, 25);
    this.#badgeIcon.place(w - 69, 13, 17, 17);
    const d = Math.min(48, h / 2);
    this.#scenery.place((w - d) / 2, h * 0.43 - d / 2 - 2, d, d);
    this.#target.place(0, 0, w, h);
  }
}

export class PlacesScreen implements Screen {
  readonly id = "places" as const;
  readonly surface: Surface;
  readonly #host: PlacesHost;
  readonly #scrim: Scrim;
  readonly #sheet: Group;
  readonly #header: Panel;
  readonly #heading: Card;
  readonly #back: IconBubble;
  readonly #goHome: Button;
  readonly #preview: Surface;
  readonly #shade: Scrim;
  readonly #shadeTarget: Target;
  readonly #panel: Panel;
  readonly #panelTarget: Target;
  readonly #loadImage: (id: PlaceId) => Promise<HTMLImageElement>;
  readonly #detail: Group;
  readonly #large: Postcard;
  readonly #close: IconBubble;
  readonly #travel: Button;
  readonly #makeHome: Button;
  readonly #images = new Map<PlaceId, HTMLImageElement | null>();
  #cards: PlaceCardState[];
  #frame: Frame;
  #layout: ReturnType<typeof placesLayout>;
  #grid: Grid | null = null;
  #selected = -1;
  #revision = -1;
  #notebook: Notebook | null = null;
  #home: PlaceId | null = null;
  #here: PlaceId | null = null;
  #canTravel = false;
  #closing = false;
  #disposed = false;
  #locked = "";

  get pane() { return this.#sheet; }

  constructor(kit: Kit, host: PlacesHost, loadImage: (id: PlaceId) => Promise<HTMLImageElement>) {
    this.#host = host;
    this.#loadImage = loadImage;
    this.#frame = host.shape;
    this.#layout = placesLayout(host.shape);
    this.#cards = placeCards(host.notebook.state, host.settings.place, host.here);
    this.surface = new Surface(kit, this.id);
    this.surface.root.visible = false;
    this.#scrim = kit.layer.add(new Scrim(0.035, 0.12, 0.20, 0.26), this.surface.content);
    this.#sheet = kit.layer.add(new Group(), this.surface.content);
    this.#header = new Panel(this.surface, "places:header", { radius: RADIUS.control }, this.#sheet);
    this.#heading = kit.layer.card("places:heading", 120, 40, (g, w, h) => {
      write(g, STRINGS.home.places, 0, h / 2, { size: TYPE.heading, width: w - 2 });
    }, this.#sheet);
    this.#heading.hittable = false;
    this.#back = new IconBubble(this.surface, "places:back", { icon: "back" }, this.#sheet);
    this.#back.semantic = { name: "Back" };
    this.#back.onActivate = () => host.back();
    this.#goHome = new Button(this.surface, "places:go-home", { label: WORDS.goHome, icon: "place-house", labelSize: TYPE.min }, this.#sheet);
    this.#goHome.onActivate = () => host.travelTo(host.settings.place);

    this.#preview = new Surface(kit, this.id, "none", this.surface.root);
    this.#preview.semanticModal = true;
    this.#preview.root.visible = false;
    this.#shade = kit.layer.add(new Scrim(0.04, 0.10, 0.16, PREVIEW_SHADE), this.#preview.content);
    const shield = kit.layer.add(new Target(), this.#shade).is(KIT_HIT, 0, 0, "places:shade");
    shield.owner = this.id;
    this.#shadeTarget = shield;
    this.#detail = kit.layer.add(new Group(), this.#preview.content);
    this.#detail.originX = this.#detail.originY = 0.5;
    this.#panel = new Panel(this.#preview, "places:panel", { radius: 16 }, this.#detail);
    this.#panel.glass.solid = true;
    this.#panelTarget = kit.layer.add(new Target(), this.#detail).is(KIT_HIT, 0, 0, "places:panel");
    this.#panelTarget.owner = this.id;
    this.#large = new Postcard(this.#preview, "places:preview", this.#detail, this.#cards[0], false);
    this.#close = new IconBubble(this.#preview, "places:close", { icon: "back" }, this.#detail);
    this.#close.semantic = { name: "Close postcard" };
    this.#close.onActivate = () => this.closeDetail();
    this.#travel = new Button(this.#preview, "places:travel", { label: WORDS.travel, primary: true }, this.#detail);
    this.#travel.onActivate = () => this.#host.travelTo(this.#cards[this.#selected].id);
    this.#makeHome = new Button(this.#preview, "places:make-home", { label: WORDS.makeHome, labelSize: TYPE.min }, this.#detail);
    this.#makeHome.onActivate = () => {
      this.#host.makeHome(this.#cards[this.#selected].id);
      this.closeDetail();
    };
  }

  get accessSurface() { return this.#selected >= 0 ? this.#preview : this.surface; }

  get accessBody() {
    const state = this.#cards[this.#selected];
    return state ? [state.name, postcardDetails(state)].filter(Boolean).join(". ") : undefined;
  }

  enter() {
    this.surface.root.visible = true;
    this.layout(this.#host.shape);
    this.#refresh();
    const here = POSTCARD_ORDER.findIndex((place) => place.id === this.#here);
    this.#grid?.focusIndex(Math.max(0, here));
    this.surface.showFocus(!!this.#host.glyphs);
    slideIn(this.#sheet, 0, 24);
  }

  showPlace(id: PlaceId) {
    const index = this.#cards.findIndex((card) => card.id === id);
    if (index < 0) return;
    this.#grid?.focusIndex(index);
    this.#show(index);
  }

  dispose() {
    this.#disposed = true;
    this.#preview.dispose();
    this.surface.dispose();
  }

  layout(frame: Frame) {
    this.#frame = frame;
    if (!this.surface.root.visible) return;
    const next = placesLayout(frame);
    if (!this.#grid || next.columns !== this.#layout.columns || next.rows !== this.#layout.rows) {
      const saved = this.surface.focus.current?.id;
      this.#grid?.dispose();
      this.#grid = new Grid(this.surface, "places:grid", {
        count: POSTCARD_ORDER.length, columns: next.columns, rows: next.rows, gap: next.portrait ? 14 : 20,
        peek: false, pagingAtFoot: true, rememberFocus: true,
        cell: (index, parent) => {
          const card = new Postcard(this.surface, `places:${POSTCARD_ORDER[index].id}`, parent, this.#cards[index]);
          card.onActivate = () => this.#show(index);
          card.setState(this.#cards[index], this.#images.get(POSTCARD_ORDER[index].id) ?? undefined);
          return card;
        },
      }, this.#sheet);
      this.#grid.onPage = () => this.#revealPage();
      const index = POSTCARD_ORDER.findIndex(({ id }) => saved === `places:${id}`);
      if (index >= 0) this.#grid.focusIndex(index);
    }
    this.#layout = next;
    const { x, y, w, h } = next;
    this.#scrim.place(0, 0, frame.design.width, frame.design.height);
    this.#scrim.opacity = next.side ? 0.14 : 0.26;
    this.#shade.place(0, 0, frame.design.width, frame.design.height);
    this.#shadeTarget.place(0, 0, frame.design.width, frame.design.height);
    this.#sheet.place(x, y, w, h);
    this.#header.place(0, -4, w, 46);
    this.#heading.place(56, 0, 120, 40);
    this.#back.place(8, 0, 40, 40);
    this.#goHome.place(w - 114, 1, 108, 36);
    this.#grid.place(0, HEADER, w, Math.max(1, h - HEADER));
    if (this.#selected >= 0 || this.#closing) this.#layoutDetail();
    this.#revealPage();
  }

  #layoutDetail() {
    const { x, y, w, h, portrait } = this.#layout;
    const width = Math.max(1, Math.min(w - 12, 400));
    const height = Math.max(1, Math.min(h - 6, 335));
    this.#detail.place(x + (w - width) / 2, y + (portrait ? h - height : (h - height) / 2), width, height);
    this.#panel.place(0, 0, width, height);
    this.#panelTarget.place(0, 0, width, height);
    const cardY = 45;
    const footer = this.#travel.root.visible || this.#makeHome.root.visible ? 69 : 12;
    this.#large.place(12, cardY, width - 24, Math.max(1, height - cardY - footer));
    this.#close.place(8, 4, 36, 36);
    const both = this.#travel.root.visible && this.#makeHome.root.visible;
    const actionY = height - 57;
    const buttonWidth = Math.max(1, Math.min(142, (width - 30) / 2));
    this.#travel.place(both ? width / 2 + 9 : (width - buttonWidth) / 2, actionY, buttonWidth, 38);
    this.#makeHome.place(both ? width / 2 - buttonWidth - 9 : (width - buttonWidth) / 2, actionY, buttonWidth, 38);
  }

  #show(index: number) {
    const card = this.#cards[index];
    this.#selected = index;
    this.#closing = false;
    this.#preview.root.visible = true;
    this.#large.setState(card, this.#images.get(card.id) ?? undefined);
    this.#travel.root.visible = this.#canTravel && !card.seal && !card.here;
    this.#makeHome.root.visible = this.#canTravel && !card.seal && !card.home;
    this.#layoutDetail();
    const cell = this.#grid!.cells[index].root;
    const x = cell.wx + (cell.wa * cell.w + cell.wc * cell.h) / 2;
    const y = cell.wy + (cell.wb * cell.w + cell.wd * cell.h) / 2;
    const detail = this.#detail;
    const m = detail.motion();
    m.scale.tune(MOTION.grow, 0.83).snap(Math.min(cell.w / detail.w, cell.h / detail.h)).to(1);
    slideIn(detail, x - detail.x - detail.w / 2, y - detail.y - detail.h / 2, MOTION.grow);
    this.#shade.motion().opacity.snap(0).to(PREVIEW_SHADE);
    this.#sheet.motion().opacity.to(0.08);
    cell.motion().opacity.to(0);
    this.surface.ring.motion().opacity.to(0);
    this.#preview.focusOn(this.#travel.root.visible ? this.#travel : this.#makeHome.root.visible ? this.#makeHome : this.#close);
    this.#preview.showFocus(this.surface.showingFocus);
  }

  closeDetail() {
    if (this.#selected < 0) return false;
    const cell = this.#grid!.cells[this.#selected].root;
    const x = cell.wx + (cell.wa * cell.w + cell.wc * cell.h) / 2;
    const y = cell.wy + (cell.wb * cell.w + cell.wd * cell.h) / 2;
    const detail = this.#detail;
    if (!uiPreferences.reduceMotion) detail.motion().scale.to(Math.min(cell.w / detail.w, cell.h / detail.h));
    slideOut(detail, x - detail.x - detail.w / 2, y - detail.y - detail.h / 2, MOTION.grow);
    this.#shade.motion().opacity.to(0);
    this.#sheet.motion().opacity.to(1);
    cell.motion().opacity.to(1);
    this.surface.showFocus(this.#preview.showingFocus);
    this.surface.ring.motion().opacity.to(this.surface.showingFocus ? 1 : 0);
    this.#preview.showFocus(false);
    this.#preview.point(LEAVE);
    this.#selected = -1;
    this.#closing = true;
    return true;
  }

  press(button: RemoteButton, repeat: boolean) {
    const surface = this.#selected >= 0 ? this.#preview : this.surface;
    surface.point(LEAVE);
    if (surface.press(button, repeat) === "back" && !this.closeDetail()) this.#host.back();
  }

  point(point: Point) {
    if (this.#closing) return;
    const surface = this.#selected >= 0 ? this.#preview : this.surface;
    if (point.type === "hover" || point.type === "down") surface.showFocus(false);
    if (point.type === "down" && point.hit?.id) {
      const widget = surface.widgets.get(point.hit.id);
      if (widget?.focusable) surface.focusOn(widget);
    }
    if (point.type === "up" && point.tap && point.hit?.id === "places:shade") this.closeDetail();
    else surface.point(point);
    if (point.type === "up" && this.#frame.coarse) surface.point(LEAVE);
  }

  swipe(dx: number) {
    if (this.#selected < 0) this.#grid?.turn(dx > 0 ? 1 : -1);
  }

  update(dt: number) {
    if (!this.surface.root.visible) return false;
    this.#refresh();
    this.surface.update(dt);
    if (this.#preview.root.visible) this.#preview.update(dt);
    if (this.#closing && this.#detail.motion().opacity.settled) {
      this.#preview.root.visible = false;
      this.#closing = false;
      this.#revealPage();
    }
    return false;
  }

  draw(_g: CanvasRenderingContext2D, _t: number, _hits: HitMap) {}

  publish(data: DOMStringMap) {
    const surface = this.#selected >= 0 ? this.#preview : this.surface;
    data.placesPage = String(this.#grid?.page ?? 0);
    data.placesFocus = surface.focus.current?.id ?? "";
    data.placesDetail = this.#cards[this.#selected]?.id ?? "";
    data.placesLocked = this.#locked;
  }

  #refresh() {
    const { notebook, settings, here, placesAvailable } = this.#host;
    if (this.#notebook === notebook && this.#revision === notebook.revision && this.#home === settings.place && this.#here === here && this.#canTravel === placesAvailable) return;
    this.#notebook = notebook;
    this.#revision = notebook.revision;
    this.#home = settings.place;
    this.#here = here;
    this.#canTravel = placesAvailable;
    this.#goHome.root.visible = placesAvailable && here !== settings.place;
    this.#cards = placeCards(notebook.state, settings.place, here);
    this.#locked = this.#cards.flatMap(({ id, seal }) => seal ? [`${id}:${seal.count}`] : []).join(",");
    this.#cards.forEach((state, i) => {
      if (!state.seal) this.#load(state.id);
      (this.#grid?.cells[i] as Postcard | undefined)?.setState(state, this.#images.get(state.id) ?? undefined);
    });
    if (this.#selected >= 0) {
      const state = this.#cards[this.#selected];
      this.#large.setState(state, this.#images.get(state.id) ?? undefined);
      this.#travel.root.visible = placesAvailable && !state.seal && !state.here;
      this.#makeHome.root.visible = placesAvailable && !state.seal && !state.home;
      this.#layoutDetail();
      if (!this.#preview.focus.current?.focusable) this.#preview.focusOn(this.#close);
    }
    this.#revealPage();
  }

  #revealPage() {
    const grid = this.#grid;
    if (!grid || !this.surface.root.visible || this.#preview.root.visible) return;
    const first = grid.page * grid.perPage;
    for (let i = first; i < Math.min(first + grid.perPage, this.#cards.length); i++) {
      const state = this.#cards[i];
      const card = grid.cells[i] as Postcard;
      if (card.root.w > 0 && !state.seal && this.#images.get(state.id) && this.#host.takePlaceReveal(state.id)) {
        card.reveal();
      }
    }
  }

  #load(id: PlaceId) {
    if (this.#images.has(id)) return;
    this.#images.set(id, null);
    void this.#loadImage(id).then((image) => {
      if (this.#disposed) return;
      this.#images.set(id, image);
      const index = POSTCARD_ORDER.findIndex((place) => place.id === id);
      const state = this.#cards[index];
      (this.#grid?.cells[index] as Postcard | undefined)?.setState(state, image);
      if (index === this.#selected) this.#large.setState(state, image);
      this.#revealPage();
    }, () => this.#images.delete(id));
  }
}
