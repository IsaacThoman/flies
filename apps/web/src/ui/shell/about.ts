import type { RemoteButton, WeatherAttribution } from "@fly/contracts";
import { Button, IconBubble, Panel, SIZE, SPACE, Scrim, TYPE, measure, setType, write } from "@fly/ui";
import type { Card, Kit } from "@fly/ui";
import type { Frame } from "../../display.ts";
import NOTICES from "../notices.json" with { type: "json" };
import type { Point, Shell } from "../screens/types.ts";
import { STRINGS } from "../strings.ts";
import { sheetHeight, sheetWidth } from "../layout.ts";
import { KitScreen } from "./screen.ts";

type Block = { heading?: string; body: string };

export const ABOUT: readonly Block[] = [
  { heading: "A fruit fly on your screen", body: "A simulation of its whole central nervous system, its brain and nerve cord, chooses through what its body feels, moment by moment. The body supplies physics and a sustained-flight reflex." },
  { heading: "Its brain", body: "166,700 spiking neurons joined by 6.2 million connections, wired as they are in a real male fruit fly. Each neuron is a simple model of a nerve cell: it gathers input from the neurons that connect to it and fires when that input is strong enough, after Shiu and colleagues (Nature, 2024). In a browser it runs in the background; on the Apple TV it runs as native code." },
  { heading: "What it feels", body: "Sugar, bitterness and water on its feet and its mouthparts. Touch where it lands, on its eyes, face, head, back, wings, abdomen or legs: from a feather, a soap bubble bursting on it, a raindrop or a falling leaf landing on it, or bumping into things in the air. Air rushing past its antennae: a puff, a gust of wind, its own flight. The smell of food on the air at each antenna: the lab's fermenting fly food, a banana, ketchup's vinegar, a spilt soda's gas, a little of ripe fruit. Its antennae pressing against something on the left or the right. The weight on its legs while it stands, and its legs' joints moving as it walks. And light: the picture on each of the 1,772 facets of its eyes, rendered from where its head is. (With its eyes off in Settings, the game measures how fast anything nearby grows in each eye instead.) Each sense drives the sensory neurons that carry it in the real fly." },
  { heading: "What it does", body: "Each action is read from the fly's own neurons: walking from DNg100, steering from the two DNa02s, backing up from the moonwalker neurons, the escape jump from the giant fibre, and whether it jumps forward or back from DNp11 and DNp02, flight effort from its wing muscles' motor neurons, grooming from DNg12, and feeding from MN9, which moves its proboscis. The stats in a corner (Settings, Display), as In and out, show them all as they fire." },
  { heading: "Its nervous system, at work", body: "The X-ray (Settings, Display) shows the fly as glass with its brain, nerve cord and nerves inside, and a picture in a corner shows them from above. Their shapes are measured from one real male's, in the same FlyEM dataset its wiring comes from. Each part glows with how fast the neurons of its region of the model fire, on that region's own scale, and nothing else lights it: blue for sensory neurons, amber for the neurons between, red for those that drive muscles and glands. Some never fire in this model and stay dark: the photoreceptors (its light enters one synapse in, at the lamina), and most of the body's senses. A region glows with the average of all its neurons, so a command carried by a few, such as the giant fibre's escape, hardly shows; the motor neurons it sets firing do. The cord's own neurons light their whole side together for now. The shapes are an anatomical drawing: they don't show where each neuron is." },
  { heading: "What the body adds", body: "The model has no physics, so the game supplies it: the fly stays on the surface it walks on, slides along what it walks into, falls off ledges, and in the air has weight, drag and the push of its wings. A gust carries it in the air as moving air would. It doesn't walk off the table's edge. When it has pushed against a wall it faces for two seconds, the body turns it away. It lands on what it comes down on, and it shuffles its mouth onto food its brain has already decided to eat. Once the brain triggers take-off, a body reflex holds flight power for a while, standing in for missing biology. None of these is shown as the brain's doing." },
  { heading: "Its world", body: "The sky follows the clock and the weather a forecast of its own, unless you choose them; an Apple TV that can tell the weather outside follows that instead, and the real sunrise and sunset. Left alone, the picnic has its goings-on: a gust, a gull's shadow, a leaf on the wind, a butterfly, a ladybird, a boat on the lake, a drop of juice or a crumb to find. None is aimed or timed at the fly. They reach it only as it sees, feels, smells and tastes them, and what it does about them is its brain's." },
  { heading: "What it isn't", body: "It is a model, not a fly. Its smell neurons answer odours as recorded and turn it toward one smelled with one antenna, but smelling food doesn't bring it there measurably sooner, and it doesn't follow a smell upwind. Its mushroom body learns as a fly's does, dopamine from sugar or a threat weakening the synapses of whatever it had just sensed: in play that is the smells of what fed or startled it, never what it saw, tasted or felt, and what it learns doesn't change what it does. Hunger turns its sweet taste neurons up through dopamine and some of its smell neurons through a neuropeptide, as in a fly, but from stand-ins for what the connectome lacks. Made-up drives stand in for what the connectome alone doesn't provide: they make it restless when hungry, thirsty and sleepy, through what its senses send, the background below and its arousal. At rest, a slowly wandering background in its eyes stands in for resting activity no one has measured in those cells, and makes it wander. Its turns lean to one side, through no tracing fault that could be found: its wiring is one real male's, and half the flies here are his mirror image, so each favours a side of its own, as real flies do, and not all the same one. Some senses do less than in a fly: it tastes with the neurons known to sense sugar, but sugar moves its proboscis more weakly, and hardly at all from the outside of its mouth alone; water never moves it, however thirsty; touched on its back it backs away where a fly would clean it, and touch elsewhere on its body hardly moves it; pressing its antennae on a wall stops it and makes it groom them, but its wiring barely reaches the neurons that back it away or steer it, so a wall doesn't turn it by itself." },
  { heading: "Thanks", body: "The wiring, and the shapes its nervous system is drawn with, are the FlyEM male CNS connectome's, from Janelia Research Campus, published under CC-BY 4.0 (male-cns.janelia.org). The neuron model follows Shiu et al., 'A Drosophila computational brain model reveals sensorimotor processing', Nature 634 (2024)." },
];

/**
 * Apple Weather's attribution: its mark, that the game changes the data it
 * gives (Apple's terms for a "value-added" use), and the legal attribution as
 * text, since tvOS can't open the legal page.
 */
export function weatherBlock(a: WeatherAttribution): Block {
  return {
    heading: "\uF8FF Weather",
    body: `On "Now", the weather and the times of sunrise and sunset where your Apple TV is come from ${a.service}. The game turns them into its own weather and light, so what it shows is Apple's data, modified. ${a.legalText} Other data sources: ${a.legalPage}`,
  };
}

const LINE = 23;
const COPY = STRINGS.about;
type Line = { text: string; heading: boolean };

export class AboutScreen extends KitScreen {
  readonly id = "about" as const;
  readonly #panel: Panel;
  readonly #title: Card;
  readonly #page: Card;
  readonly #backButton: IconBubble;
  readonly #acknowledgements: Button;
  readonly #previous: Button;
  readonly #next: Button;
  readonly #counter: Card;
  readonly #thumb = new Scrim(0.08, 0.47, 0.63, 0.55);

  #lines: Line[] = [];
  #rows = 1;
  #notice = -1;
  #offset = 0;
  #aboutOffset = 0;
  #from: number | null = null;

  constructor(shell: Shell, kit: Kit) {
    super(shell, kit, "about");
    this.#panel = new Panel(this.surface, "panel");
    const parent = this.#panel.root;
    const layer = kit.layer;
    this.#title = layer.card("about:title", 1, 1, (g, w, h) => {
      const label = this.#notice < 0 ? COPY.title : COPY.notices;
      const size = measure(g, label, TYPE.emphasis) > w ? TYPE.caption : w < 280 ? TYPE.emphasis : TYPE.heading;
      write(g, label, 0, h / 2, { size, width: w });
    }, parent);
    this.#page = layer.card("about:page", 1, 1, (g, w) => {
      const start = Math.floor(this.#offset / LINE);
      for (let i = 0; i < this.#rows; i++) {
        const line = this.#lines[start + i];
        if (line?.text) write(g, line.text, 0, (i + 0.5) * LINE, {
          size: line.heading ? TYPE.label : TYPE.caption,
          weight: line.heading ? 700 : 400,
          width: w,
        });
      }
    }, parent);
    layer.add(this.#thumb, parent);

    this.#backButton = new IconBubble(this.surface, "back", { icon: "back" }, parent);
    this.#backButton.onActivate = () => this.#back();
    this.#acknowledgements = new Button(this.surface, "acknowledgements", { label: COPY.notices, labelSize: TYPE.caption }, parent);
    this.#acknowledgements.onActivate = () => this.#showNotice(0);
    this.#previous = new Button(this.surface, "previous-notice", { icon: "chevron-left" }, parent);
    this.#previous.semantic = { name: "Previous acknowledgement" };
    this.#previous.onActivate = () => this.#turn(-1);
    this.#next = new Button(this.surface, "next-notice", { icon: "chevron-right" }, parent);
    this.#next.semantic = { name: "Next acknowledgement" };
    this.#next.onActivate = () => this.#turn(1);
    this.#counter = layer.card("about:counter", 1, 1, (g, w, h) => {
      write(g, COPY.noticeCount(this.#notice + 1, NOTICES.length), w / 2, h / 2, { size: TYPE.caption, ink: "soft", align: "center", width: w });
    }, parent);
    this.#title.hittable = this.#page.hittable = this.#counter.hittable = false;
    this.#showNotice(-1);
  }

  get accessName() { return this.#notice < 0 ? COPY.title : COPY.notices; }

  get accessBody() {
    return this.#blocks().map(({ heading, body }) =>
      heading ? `${heading.replace(/^\uF8FF /, "Apple ")}. ${body}` : body,
    ).join("\n\n");
  }

  override enter() {
    this.#aboutOffset = 0;
    this.#from = null;
    this.#showNotice(-1);
  }

  layout({ design, safe }: Frame) {
    const width = design.width - safe.left - safe.right;
    const height = design.height - safe.top - safe.bottom;
    const portrait = width < height * 0.9;
    const margin = portrait ? SPACE.sm : SPACE.lg;
    const w = portrait ? Math.min(620, Math.max(1, width - 2 * margin)) : sheetWidth(width, margin, 620);
    const h = portrait ? sheetHeight(height, margin, 560) : Math.max(1, Math.min(560, height - 2 * margin));
    const x = safe.left + (portrait ? (width - w) / 2 : width - w - margin);
    const y = safe.top + (portrait ? height - h - margin : (height - h) / 2);
    this.#panel.place(x, y, w, h);

    const layer = this.kit.layer;
    const pad = w < 380 ? SPACE.lg : SPACE.xl;
    const titleW = Math.max(1, w - 2 * pad - SIZE.target - SPACE.sm);
    layer.resizeCard(this.#title, titleW, SIZE.target);
    this.#title.place(pad, SPACE.lg, titleW, SIZE.target);
    this.#backButton.place(w - pad - SIZE.target, SPACE.lg, SIZE.target, SIZE.target);

    const top = SPACE.lg + SIZE.target + SPACE.md;
    const foot = h - SPACE.lg - SIZE.pill;
    const copyW = Math.max(1, w - 2 * pad - SPACE.sm);
    this.#rows = Math.max(1, Math.floor((foot - SPACE.md - top) / LINE));
    const copyH = this.#rows * LINE;
    layer.resizeCard(this.#page, copyW, copyH);
    this.#page.place(pad, top, copyW, copyH);

    const bw = Math.max(1, Math.min(w - 2 * pad, Button.widthFor(this.kit, { label: COPY.notices })));
    this.#acknowledgements.place((w - bw) / 2, foot, bw, SIZE.pill);
    this.#previous.place(pad, foot, SIZE.pill, SIZE.pill);
    this.#next.place(w - pad - SIZE.pill, foot, SIZE.pill, SIZE.pill);
    const countW = Math.max(1, w - 2 * (pad + SIZE.pill + SPACE.sm));
    layer.resizeCard(this.#counter, countW, SIZE.pill);
    this.#counter.place((w - countW) / 2, foot, countW, SIZE.pill);
    this.#wrapPage();
  }

  override press(button: RemoteButton, repeat: boolean) {
    if (button === "up" || button === "down") this.#scroll(this.#offset + (button === "up" ? -3 : 3) * LINE);
    else if (!repeat) {
      if (button === "left" || button === "right") this.#turn(button === "left" ? -1 : 1);
      else if (button === "select") this.surface.focus.current?.onActivate?.(0);
      else if (button === "back") this.#back();
    }
  }

  override point(p: Point) {
    super.point(p);
    const { root } = this.#panel;
    const within = p.x >= root.x && p.x <= root.x + root.w && p.y >= root.y && p.y <= root.y + root.h;
    const inReadingArea = within && p.y >= root.y + this.#page.y && p.y < root.y + this.#acknowledgements.root.y;
    if (p.type === "down") this.#from = inReadingArea ? this.#offset : null;
    else if (p.type === "drag" && this.#from !== null) this.#scroll(this.#from - p.dy);
    else if (p.type === "wheel" && within) this.#scroll(this.#offset + p.dy);
    else if (p.type === "up" || p.type === "cancel") {
      this.#from = null;
      if (p.type === "up" && p.tap && !within && !p.hit) this.#back();
    }
  }

  publish(d: DOMStringMap) {
    d.acknowledgement = this.#notice < 0 ? "" : String(this.#notice);
    d.aboutScroll = String(this.#offset);
  }

  #back() {
    if (this.#notice < 0) this.shell.back();
    else this.#showNotice(-1);
  }

  #turn(delta: number) {
    this.#showNotice(this.#notice < 0 ? 0 : (this.#notice + delta + NOTICES.length) % NOTICES.length);
  }

  #showNotice(index: number) {
    const wasReading = this.#notice < 0;
    if (wasReading && index >= 0) this.#aboutOffset = this.#offset;
    this.#notice = index;
    const reading = index < 0;
    this.#offset = reading ? this.#aboutOffset : 0;
    this.#acknowledgements.root.visible = reading;
    this.#previous.root.visible = this.#next.root.visible = this.#counter.visible = !reading;
    this.surface.focusOn(reading ? this.#acknowledgements : this.#backButton);
    if (reading !== wasReading) this.#title.invalidate();
    if (!reading) this.#counter.invalidate();
    this.#wrapPage();
  }

  #wrapPage() {
    if (this.#page.w <= 1) return;
    const g = this.kit.g;
    const w = this.#page.w;
    const lines: Line[] = [];
    for (const block of this.#blocks()) {
      if (block.heading) {
        for (const text of noticeWrap(g, block.heading, w, TYPE.label, 700)) lines.push({ text, heading: true });
      }
      const body = this.#notice >= 3 ? block.body.split(/\n{2,}/).map((p) => p.replace(/\n/g, " ")).join("\n\n") : block.body;
      for (const text of noticeWrap(g, body, w, TYPE.caption)) lines.push({ text, heading: false });
      lines.push({ text: "", heading: false });
    }
    this.#lines = lines;
    this.#scroll(this.#offset);
    this.#page.invalidate();
  }

  #blocks(): readonly Block[] {
    const attribution = this.#notice < 0 ? this.shell.weatherAttribution() : null;
    return this.#notice >= 0 ? [NOTICES[this.#notice]] : attribution ? [...ABOUT, weatherBlock(attribution)] : ABOUT;
  }

  #scroll(offset: number) {
    const max = Math.max(0, this.#lines.length - this.#rows) * LINE;
    offset = Math.max(0, Math.min(max, offset));
    if (Math.floor(this.#offset / LINE) !== Math.floor(offset / LINE)) this.#page.invalidate();
    this.#offset = offset;

    this.#thumb.visible = max > 0;
    if (max > 0) {
      const page = this.#page;
      const h = Math.min(page.h, Math.max(SPACE.xl, page.h * page.h / (page.h + max)));
      this.#thumb.place(page.x + page.w + SPACE.xs, page.y + (page.h - h) * (offset / max), SPACE.xs, h).radius = SPACE.xs / 2;
    }
  }
}

/** Licence URLs have no spaces. Keep every character when breaking a long token. */
export function noticeWrap(g: CanvasRenderingContext2D, body: string, width: number, size: number, weight = 400): string[] {
  setType(g, size, weight);
  const lines: string[] = [];
  for (const paragraph of body.split("\n")) {
    let line = "";
    for (const word of paragraph.split(" ")) {
      const next = line ? `${line} ${word}` : word;
      if (g.measureText(next).width <= width) {
        line = next;
        continue;
      }
      if (line) lines.push(line);
      line = word;
      if (g.measureText(word).width <= width) continue;
      line = "";
      for (const char of word) {
        if (line && g.measureText(line + char).width > width) {
          lines.push(line);
          line = "";
        }
        line += char;
      }
    }
    lines.push(line);
  }
  return lines;
}
