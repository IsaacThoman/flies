import type { RemoteButton, WeatherAttribution } from "@fly/contracts";
import { Scrim, uiPreferences } from "@fly/ui";
import type { Card, Kit } from "@fly/ui";
import type { Frame } from "../../display.ts";
import NOTICES from "../notices.json" with { type: "json" };
import { safeRect } from "../layout.ts";
import type { Point, Shell } from "../screens/types.ts";
import { STRINGS } from "../strings.ts";
import { ArrowKey, PlateKey, PlateScreen, lettering, tint, wrapLines } from "./plate.ts";

type Block = { heading?: string; body: string };
declare const __FLY_PRIVACY__: readonly Block[] | null;
const policy = typeof __FLY_PRIVACY__ === "undefined" ? null : __FLY_PRIVACY__;
const withdrawn = [{ body: "This privacy policy is no longer available." }];
type Article = "about" | "privacy" | number;

/** Read the same scoped copy as offline/sw.ts, without a request to the host. */
async function webPolicy(cacheName: string, fallback: readonly Block[] | null) {
  try {
    const kept = await caches.match("privacy/index.html", { cacheName });
    if (kept?.status === 404 || kept?.status === 410) return withdrawn;
    if (!kept?.ok) return fallback;
    // The generated document stays inert. Only text and link destinations
    // reach the canvas and the accessibility tree.
    const template = document.createElement("template");
    template.innerHTML = await kept.text();
    const article = template.content.querySelector("main") ?? template.content;
    const pages: Block[] = [];
    for (const p of article.querySelectorAll("p")) {
      for (const link of p.querySelectorAll("a[href]")) link.append(` (${link.getAttribute("href")})`);
      const title = p.previousElementSibling;
      pages.push({ heading: title?.matches("h2,h3") ? title.textContent : undefined, body: p.textContent });
    }
    return pages.length ? pages : withdrawn;
  } catch { return fallback; }
}

export const ABOUT: readonly Block[] = [
  {
    heading: "One fly, 166,700 neurons",
    body: "Scientists mapped the connections in the brain and nerve cord of one male fruit fly. A simulation of that wiring guides this fly’s movements.",
  },
  {
    heading: "What the fly senses",
    body: "Its antennae pick up smells and air currents. Its feet and mouthparts taste food. A brush of the feather bends tiny bristles. Each dot in the Eyes view shows how much light reaches one facet of an eye.",
  },
  {
    heading: "What the neurons do",
    body: "About 6.2 million pairs of neurons are connected. Each simulated neuron adds up incoming signals and fires when it reaches a threshold. Some cells give movement commands. The giant fibre can trigger a jump. Two neurons called DNa02 steer the fly. MN9 helps it extend its mouthparts to feed.",
  },
  {
    heading: "Reading the activity",
    body: "Go Inside to see the nervous system. Zoom to Brain for a closer look. Blue marks sensory input, red marks output to muscles and glands, and amber marks the cells in between. A region brightens as its average firing rate rises. Each region has its own scale. A few active cells can be hard to see in a large region.",
  },
  {
    heading: "Looking back",
    body: "The Trace shows tools and sensory signals above the line and actions below it. Rewind shows activity before and after an action. Timing alone can’t tell us what caused it. The fly carries on while you look back.",
  },
  {
    heading: "What the body adds",
    body: "A separate model handles gravity, drag, foot placement, landings and turns away from walls. A simulated reflex keeps the wings beating briefly after take-off. Hatching on the Trace marks that help. Small movements of the head and antennae are animated.",
  },
  {
    heading: "Hunger and sleep",
    body: "The two dials estimate hunger and sleep pressure. Hunger makes the fly more sensitive to sugar. Sleep pressure builds while it’s awake and falls as it sleeps. Natural pace favours activity near dawn and dusk. Lively reduces daytime rest. The fly’s clock follows your device even when you turn the light wheel.",
  },
  {
    heading: "Smell memory",
    body: "When a smell coincides with signals for food or fright, some connections in the brain’s mushroom body weaken. Bars on the Shelf show how much they’ve weakened since the fly’s first day. Smells can share connections, so a bar can’t tell you which meal or fright left the mark. These changes persist between visits. They don’t change what this model does.",
  },
  {
    heading: "Where the model falls short",
    body: "The neurons are simplified. The model adds background activity and a reward signal for sugar. The fly can turn towards a smell, but it doesn’t follow a scent upwind. A touch on its back can make it back away where a real fly would groom.",
  },
  {
    heading: "Credits",
    body: "The wiring and the shapes of the nervous system come from the FlyEM male CNS connectome at Janelia Research Campus, published under CC BY 4.0 (male-cns.janelia.org). This model simplifies the anatomy and wiring. For some flies it swaps left and right for both sensations and commands. The neuron model follows Shiu et al., “A Drosophila computational brain model reveals sensorimotor processing”, Nature 634 (2024).",
  },
];

/** tvOS cannot open the attribution page. Keep the mark, modification notice, legal text and URL together. */
export function weatherBlock(a: WeatherAttribution): Block {
  return {
    heading: "\uF8FF Weather",
    body: `With real weather on, ${a.service} provides local conditions and the times of sunrise and sunset for your Apple TV. The simulation modifies Apple’s data to set the weather and light in the scene. ${a.legalText} Other data sources are listed at ${a.legalPage}`,
  };
}

const COPY = STRINGS.about;
type Line = { text: string; heading: boolean };

export class AboutScreen extends PlateScreen {
  readonly id = "about" as const;
  readonly #title: Card;
  readonly #page: Card;
  readonly #backButton: ArrowKey;
  readonly #acknowledgements: PlateKey;
  readonly #privacy: PlateKey | null;
  #policy: readonly Block[] | null;
  #reading?: ReturnType<typeof webPolicy>;
  readonly #previous: ArrowKey;
  readonly #next: ArrowKey;
  readonly #counter: Card;
  readonly #track = new Scrim(0, 0, 0, 0.22);
  readonly #thumb = new Scrim(0, 0, 0, 0.85);
  #lines: Line[] = [];
  #line = 23;
  #rows = 1;
  #step = 0;
  #notice: Article = "about";
  #offset = 0;
  #aboutOffset = 0;
  #from: number | null = null;

  constructor(shell: Shell, kit: Kit, getNight?: () => boolean, privacy = policy) {
    super(shell, kit, "about", getNight);
    this.#title = this.art("title", (g, w, h) =>
      lettering(g, this.accessName, 0, h / 2, w, this.theme.ink, 24, 600, "left"));
    this.#page = this.art("page", (g, w) => {
      const start = Math.floor(this.#offset / this.#line);
      // Keep a heading with at least one line of its paragraph.
      let rows = this.#rows;
      while (rows > 0 && this.#lines[start + rows - 1]?.heading) rows--;
      for (let i = 0; i < (rows || this.#rows); i++) {
        const line = this.#lines[start + i];
        if (line?.text) lettering(g, line.text, 0, (i + 0.5) * this.#line, w,
          line.heading ? this.theme.ink : this.theme.soft, line.heading ? 18 : 16, line.heading ? 600 : 500, "left");
      }
    });
    kit.layer.add(this.#track, this.panel.root);
    kit.layer.add(this.#thumb, this.panel.root);
    this.#backButton = new ArrowKey(this, "back", STRINGS.actions.back);
    this.#backButton.onActivate = () => this.#back();
    this.#policy = privacy;
    this.#acknowledgements = new PlateKey(this, "acknowledgements", privacy ? "Notices" : COPY.notices);
    this.#acknowledgements.onActivate = () => this.#showNotice(0);
    this.#privacy = privacy ? new PlateKey(this, "privacy", "Privacy") : null;
    if (this.#privacy) this.#connectPrivacy(this.#privacy);
    this.#previous = new ArrowKey(this, "previous-notice", "Previous acknowledgement");
    this.#previous.onActivate = () => this.#turn(-1);
    this.#next = new ArrowKey(this, "next-notice", "Next acknowledgement");
    this.#next.direction = 1;
    this.#next.onActivate = () => this.#turn(1);
    this.#counter = this.art("counter", (g, w, h) => {
      if (typeof this.#notice === "number") {
        lettering(g, COPY.noticeCount(this.#notice + 1, NOTICES.length), w / 2, h / 2, w, this.theme.soft, 16, 500, "center", true);
      }
    });
    this.#showNotice("about");
  }

  get accessName() {
    if (this.#notice === "privacy") return "Privacy policy";
    return this.#notice === "about" ? COPY.title : COPY.notices;
  }

  get accessBody() {
    return this.#blocks().map(({ heading, body }) =>
      heading ? `${heading.replace(/^\uF8FF /, "Apple ")}. ${body}` : body,
    ).join("\n\n");
  }

  override enter() {
    this.#aboutOffset = 0;
    this.#from = null;
    this.#showNotice("about");
  }

  layout(frame: Frame) {
    const safe = safeRect(frame);
    const w = Math.min(628, Math.max(1, safe.w - 16));
    const h = Math.min(628, Math.max(1, safe.h - 16));
    this.placePlate(frame, w, h);
    const pad = w < 380 ? 16 : 24;
    const key = frame.coarse ? 40 : 44;
    const space = h < 310 ? 10 : 16;
    this.#backButton.place(pad, space, key, key);
    const titleX = pad + key + 14;
    this.placeArt(this.#title, titleX, space, w - titleX - pad, key);
    const top = key + 2 * space;
    const foot = h - space - key;
    const copyW = w - 2 * pad - 8;
    this.#line = Math.round(23 * uiPreferences.textScale);
    // Reserve the full reader once. Privacy has no footer, so it can use
    // the two extra lines without swapping atlas slots on every visit.
    const bottom = this.#privacy ? h - space : foot - 16;
    this.placeArt(this.#page, pad, top, copyW, Math.max(this.#line, bottom - top));
    tint(this.#track, this.theme.soft);
    tint(this.#thumb, this.theme.soft);
    const bw = this.#privacy ? Math.min((w - 2 * pad - 16) / 2, 154) : Math.min(w - 2 * pad, 210 * uiPreferences.textScale);
    this.#acknowledgements.place(this.#privacy ? w / 2 - bw - 8 : (w - bw) / 2, foot, bw, key);
    this.#privacy?.place(w / 2 + 8, foot, bw, key);
    this.#previous.place(pad, foot, key, key);
    this.#next.place(w - pad - key, foot, key, key);
    const countW = Math.max(1, w - 2 * (pad + key + 8));
    this.placeArt(this.#counter, (w - countW) / 2, foot, countW, key);
    this.#wrapPage();
  }

  override press(button: RemoteButton, repeat: boolean) {
    this.surface.showFocus(true);
    if (button === "up" || button === "down") {
      this.#scroll(this.#offset + (button === "up" ? -this.#step : this.#step));
    } else if (!repeat) {
      if (button === "left" || button === "right") this.#turn(button === "left" ? -1 : 1);
      else if (button === "select") this.surface.focus.current?.select();
      else if (button === "back") this.#back();
    }
  }

  override point(p: Point) {
    super.point(p);
    const { root } = this.panel;
    const within = this.contains(p);
    const bottom = this.#notice === "privacy" ? root.h : this.#acknowledgements.root.y;
    const inReadingArea = within && p.y >= root.y + this.#page.y && p.y < root.y + bottom;
    if (p.type === "down") this.#from = inReadingArea ? this.#offset : null;
    else if (p.type === "drag" && this.#from !== null) this.#scroll(this.#from - p.dy);
    else if (p.type === "wheel" && within) this.#scroll(this.#offset + p.dy);
    else if (p.type === "up" || p.type === "cancel") {
      this.#from = null;
      if (p.type === "up" && p.tap && !within && !p.hit) this.#back();
    }
  }

  publish(d: DOMStringMap) {
    d.acknowledgement = typeof this.#notice === "number" ? String(this.#notice) : "";
    d.aboutScroll = String(this.#offset);
  }

  #connectPrivacy(key: PlateKey) {
    // Apple hosts always read the policy that shipped in the signed app.
    if (!("caches" in globalThis) || !/^https?:$/.test(location.protocol)) {
      key.onActivate = () => this.#showNotice("privacy");
      return;
    }
    const scope = new URL("./", location.href);
    const cacheName = `fly:${encodeURIComponent(scope.href)}:policy`;
    const read = async () => {
      const pending = this.#reading = webPolicy(cacheName, this.#policy);
      const pages = await pending;
      if (!this.shown || this.#reading !== pending) return;
      this.#policy = pages;
      if (this.#notice !== "privacy") this.#showNotice("privacy");
      else {
        this.#wrapPage();
        this.shell.menuChanged?.();
      }
    };
    key.onActivate = read;
    navigator.serviceWorker?.addEventListener("message", ({ data }) => {
      if (data === cacheName && this.shown && this.#reading) void read();
    });
  }

  #back() {
    if (this.#notice === "about") this.shell.back();
    else this.#showNotice("about");
  }

  #turn(delta: number) {
    if (this.#notice === "privacy") return;
    if (this.#notice === "about" && this.#privacy) {
      this.surface.focusOn(delta > 0 ? this.#privacy : this.#acknowledgements);
      return;
    }
    this.#showNotice(this.#notice === "about" ? 0 : (this.#notice + delta + NOTICES.length) % NOTICES.length);
  }

  #showNotice(index: Article) {
    if (index !== "privacy") this.#reading = undefined;
    const previous = this.#notice;
    if (previous === "about" && index !== "about") this.#aboutOffset = this.#offset;
    this.#notice = index;
    const reading = index === "about";
    this.#offset = reading ? this.#aboutOffset : 0;
    this.#acknowledgements.root.visible = reading;
    if (this.#privacy) this.#privacy.root.visible = reading;
    this.#previous.root.visible = this.#next.root.visible = this.#counter.visible = typeof index === "number";
    const origin = previous === "privacy" && this.#privacy ? this.#privacy : this.#acknowledgements;
    this.surface.focusOn(reading ? origin : this.#backButton);
    if (index !== previous) this.#title.invalidate();
    if (typeof index === "number") this.#counter.invalidate();
    this.#wrapPage();
    if (this.shown) this.shell.menuChanged?.();
  }

  #wrapPage() {
    if (this.#page.w <= 1) return;
    const h = this.#notice === "privacy" ? this.#page.h : this.#acknowledgements.root.y - 16 - this.#page.y;
    this.#rows = Math.max(1, Math.floor(h / this.#line));
    const g = this.kit.g;
    const w = this.#page.w;
    const lines: Line[] = [];
    let overlap = 2;
    for (const block of this.#blocks()) {
      const title = block.heading ? wrapLines(g, block.heading, w, 18, 600) : [];
      // A separator and a held-back heading must never fill the entire window.
      if (lines.length && this.#rows > title.length + 1) lines.push({ text: "", heading: false });
      overlap = Math.max(overlap, title.length);
      for (const text of title) lines.push({ text, heading: true });
      const body = typeof this.#notice === "number" && this.#notice >= 3 ? block.body.split(/\n{2,}/).map((p) => p.replace(/\n/g, " ")).join("\n\n") : block.body;
      for (const text of wrapLines(g, body, w, 16)) {
        if (text || (this.#rows > 1 && lines.at(-1)?.text)) lines.push({ text, heading: false });
      }
    }
    // A press must not skip the start of a heading deferred to the next page.
    this.#step = Math.max(1, Math.min(3, this.#rows - overlap)) * this.#line;
    this.#lines = lines;
    this.#scroll(this.#offset);
    this.#page.invalidate();
  }

  #blocks(): readonly Block[] {
    if (this.#notice === "privacy") return this.#policy ?? [];
    if (typeof this.#notice === "number") return [NOTICES[this.#notice]];
    const attribution = this.shell.weatherAttribution();
    return attribution ? [...ABOUT, weatherBlock(attribution)] : ABOUT;
  }

  #scroll(offset: number) {
    const max = Math.max(0, this.#lines.length - this.#rows) * this.#line;
    offset = Math.max(0, Math.min(max, offset));
    if (Math.floor(this.#offset / this.#line) !== Math.floor(offset / this.#line)) this.#page.invalidate();
    this.#offset = offset;
    this.#track.visible = this.#thumb.visible = max > 0;
    if (max > 0) {
      const page = this.#page;
      const track = this.#rows * this.#line;
      const h = Math.min(track, Math.max(24, track * track / (track + max)));
      this.#track.place(page.x + page.w + 9, page.y, 1, track);
      this.#thumb.place(page.x + page.w + 8, page.y + (track - h) * (offset / max), 3, h).radius = 1.5;
    }
  }
}

export { wrapLines as noticeWrap } from "./plate.ts";
