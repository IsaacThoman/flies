// One UI draw for both maps, their quiet field and the names. The geometry
// changes only with the eye map. Moving the Fader, including backwards, changes
// uniforms. Each completed readback replaces just the two runs of brightness.

import * as THREE from "three";
import type { EyeMap } from "@fly/brain";
import type { FlyModelWithRig } from "@fly/fly";
import { instrumentTheme } from "@fly/ui";
import { TV_FRAME, pixelsPerUnit } from "../display.ts";
import type { Frame, Pixels } from "../display.ts";
import { NervesBench, benchMode } from "../nerves/panel.ts";
import { drawEyesLabels } from "../ui/eyes-labels.ts";
import type { Eyes } from "./eyes.ts";
import { FIRST_FACET, eyesLayout, facetGrid } from "./map.ts";
import type { FacetGrid } from "./map.ts";

export { benchMode };

/** At the midpoint the maps are readable and the tracts clear of the incoming words. */
const BENCH_COVERED = 0.5;

/** Travel, field opacity, facet opacity, caption opacity. The camera owns the first 35%. */
export function eyesProgress(e: number, fade: boolean, alpha: number, out: THREE.Vector4, bench = false) {
  const smooth = THREE.MathUtils.smoothstep;
  if (bench) {
    return out.set(1, smooth(e, 0, BENCH_COVERED) * alpha, smooth(e, 0, 1) * alpha, smooth(e, BENCH_COVERED, 1) * alpha);
  }
  if (fade) {
    const opacity = smooth(e, 0, 1) * alpha;
    return out.set(1, opacity, opacity, opacity);
  }
  return out.set(smooth(e, 0.45, 0.9), smooth(e, 0.35, 0.45) * alpha, smooth(e, 0.45, 0.54) * alpha, smooth(e, 0.9, 1) * alpha);
}

const VERTEX = /* glsl */ `
attribute vec3 offset;
attribute float light;
uniform vec2 frame;
uniform vec4 field;
uniform vec4 labels;
uniform vec4 maps;
uniform vec4 origins;
uniform vec4 progress;
varying vec2 vUv;
varying float vKind;
varying float vLight;
void main() {
  vKind = offset.z;
  vLight = light;
  vUv = position.xy;
  vec2 at;
  if (vKind < -1.5) {
    at = vec2(field.x, 0.0) + position.xy * field.yz;
  } else if (vKind < -0.5) {
    at = labels.xy + position.xy * labels.zw;
  } else {
    // The tiny initial patch scales with the distance between the fly's eyes.
    // Fold only in screen space. No moving camera or fabricated scene samples.
    vec2 eye = mix(origins.xy, origins.zw, vKind);
    vec2 map = vec2(mix(maps.x, maps.y, vKind), maps.z);
    float pitch = mix(min(maps.w * 0.25, distance(origins.xy, origins.zw) / 64.0), maps.w, progress.x);
    vUv = (position.xy - 0.5) * 1.25;
    at = mix(eye, map, progress.x) + (offset.xy + vUv) * pitch;
  }
  gl_Position = vec4(at / frame * vec2(2.0, -2.0) + vec2(-1.0, 1.0), 0.0, 1.0);
}`;

const FRAGMENT = /* glsl */ `
uniform vec3 matte;
uniform vec3 ink;
uniform vec4 field;
uniform vec3 opening;
uniform vec4 progress;
uniform sampler2D names;
varying vec2 vUv;
varying float vKind;
varying float vLight;
void main() {
  if (vKind < -1.5) {
    // The bench is opaque to the edge. Over the fly the field falls away below the names.
    float cover = field.w >= 1.0 ? 1.0 : 0.92 * (1.0 - smoothstep(field.w, 1.0, vUv.y));
    // In short landscape keep the field behind the maps, clear between them.
    if (opening.x > 0.0) {
      float center = 1.0 - smoothstep(opening.x * 0.3, opening.x * 0.9, abs(vUv.x - 0.5));
      cover *= 1.0 - center * smoothstep(opening.y, opening.z, vUv.y);
    }
    gl_FragColor = vec4(matte, cover * progress.y);
  } else if (vKind < -0.5) {
    vec4 label = texture2D(names, vec2(vUv.x, 1.0 - vUv.y));
    gl_FragColor = vec4(label.rgb, label.a * progress.w);
  } else {
    vec2 p = abs(vUv);
    float edge = max(p.y, dot(p, vec2(0.8660254, 0.5)));
    float aa = clamp(fwidth(edge) * 0.5, 0.001, 0.24);
    float seam = smoothstep(0.46 - aa, 0.46 + aa, edge);
    // The stand-in grid has uneven spacing. Keep the rim from darkening
    // the next facet's centre even in the TV's smallest buffer.
    float cover = 1.0 - smoothstep(0.5, 0.5 + min(aa, 0.04), edge);
    // One neutral scale for both eyes. Equal light always produces equal ink.
    gl_FragColor = vec4(mix(mix(matte * 0.28, ink, vLight), matte, seam), cover * progress.z);
  }
}`;

type Readings = Pick<Eyes, "map" | "light" | "updates" | "inUse">;
type Fly = Pick<FlyModelWithRig, "anchor" | "nerves">;
type ViewState = "hidden" | "bench" | "unfold" | "fade" | "eyes";

const night = instrumentTheme(true);
const onScreen = (p: THREE.Vector3) => Math.abs(p.x) <= 1 && Math.abs(p.y) <= 1 && Math.abs(p.z) <= 1;

export class EyesView {
  readonly mesh = new THREE.Group();
  /** A picture is requested even before the first readback, or with a brain that has no eyes. */
  watching = false;
  state: ViewState = "hidden";
  readonly #eyes: Readings;
  readonly #fly: Fly;
  readonly #point = new THREE.Vector3();
  readonly #uniforms = {
    frame: { value: new THREE.Vector2() },
    field: { value: new THREE.Vector4() },
    opening: { value: new THREE.Vector3() },
    labels: { value: new THREE.Vector4() },
    maps: { value: new THREE.Vector4() },
    origins: { value: new THREE.Vector4() },
    progress: { value: new THREE.Vector4() },
    matte: { value: new THREE.Color(night.housing).convertLinearToSRGB() },
    ink: { value: new THREE.Color(night.ink).convertLinearToSRGB() },
    names: { value: null as THREE.CanvasTexture | null },
  };
  readonly #maps: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  #bench: NervesBench | null = null;
  #frame = TV_FRAME;
  #pixels: Pixels = TV_FRAME;
  #trayTop = TV_FRAME.design.height - TV_FRAME.safe.bottom - 100;
  #faderLeft = TV_FRAME.design.width - TV_FRAME.safe.right - 36;
  #faderTop = 0;
  #map: EyeMap | null = null;
  #grid: FacetGrid | null = null;
  #brightness: THREE.InstancedBufferAttribute | null = null;
  #seen = -1;
  #source: Eyes["light"] = null;
  #captionOnly: boolean | null = null;

  constructor(eyes: Readings, fly: Fly) {
    this.#eyes = eyes;
    this.#fly = fly;
    const material = new THREE.ShaderMaterial({
      vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms: this.#uniforms,
      transparent: true, depthTest: false, depthWrite: false,
    });
    this.#maps = new THREE.Mesh(new THREE.InstancedBufferGeometry(), material);
    this.#maps.frustumCulled = false;
    this.#maps.visible = false;
    this.#maps.renderOrder = -1;
    this.mesh.add(this.#maps);
    this.mesh.visible = false;
  }

  /** True only while showing a picture the followed brain is not being sent. */
  get pictureOnly() {
    return this.mesh.visible && this.#maps.visible && this.#captionOnly === true;
  }

  /** Called on a screen or type change, using the controls' resting edges even while they fade. */
  layout(frame: Frame, trayTop: number, pixels: Pixels = frame, faderLeft = frame.design.width - frame.safe.right - 44, faderTop = 0) {
    this.#frame = frame;
    this.#pixels = pixels;
    this.#trayTop = trayTop;
    this.#faderLeft = faderLeft;
    this.#faderTop = faderTop;
    this.#captionOnly = null;
    if (benchMode(frame)) {
      if (!this.#bench) {
        this.#bench = new NervesBench(this.#fly.nerves);
        this.mesh.add(this.#bench.mesh);
      }
      this.#bench.layout(frame, pixels);
    } else this.#bench?.show(0);
  }

  /** After the world pass, before Eyes.render. Only the screen's visibility affects alpha, never the idle Tray. */
  update(e: number, fallback: boolean, camera: THREE.Camera, alpha = 1, part = -1) {
    const bench = benchMode(this.#frame);
    const fade = fallback || bench;
    this.watching = alpha > 0 && e > 0;
    const light = this.watching ? this.#eyes.light : null;
    const show = light !== null && (fade || e > 0.35);
    const anatomy = bench && alpha > 0 && (!show || e < BENCH_COVERED);
    // The opaque bench remains behind the crossfade so no world leaks through it.
    this.#bench?.show(anatomy ? alpha : 0, part);
    this.#maps.visible = show;
    this.mesh.visible = anatomy || show;
    if (!show || !light) {
      this.state = anatomy ? "bench" : "hidden";
      return;
    }
    this.state = e >= 1 ? "eyes" : fade ? "fade" : "unfold";

    const eyes = this.#eyes;
    if (this.#map !== eyes.map) this.#build(eyes.map);
    const pictureOnly = !eyes.inUse;
    if (this.#captionOnly !== pictureOnly) this.#place(pictureOnly);
    if (this.#seen !== eyes.updates || this.#source !== light) {
      this.#seen = eyes.updates;
      this.#source = light;
      const brightness = this.#brightness!;
      const values = brightness.array as Float32Array;
      values.set(light.left, FIRST_FACET);
      values.set(light.right, FIRST_FACET + light.left.length);
      brightness.needsUpdate = true;
    }
    const u = this.#uniforms;
    const progress = eyesProgress(e, fade, alpha, u.progress.value, bench);
    if (progress.x > 0 && progress.x < 1) {
      const { width, height } = this.#frame.design;
      const p = this.#fly.anchor("leftEye", this.#point).project(camera);
      const visible = onScreen(p);
      const left = (p.x + 1) * width / 2, top = (1 - p.y) * height / 2;
      this.#fly.anchor("rightEye", p).project(camera);
      const right = (p.x + 1) * width / 2;
      if (visible && onScreen(p) && left < right) u.origins.value.set(left, top, right, (1 - p.y) * height / 2);
      else {
        // The fly can turn around or leave the locked shot before we fold
        // back. Keep the maps in place instead of crossing them in flight.
        progress.z *= progress.x;
        progress.x = 1;
        this.state = "fade";
      }
    }
  }

  #build(map: EyeMap) {
    this.#map = map;
    this.#grid = facetGrid(map);
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0]), 3));
    geometry.setIndex([0, 2, 1, 2, 3, 1]);
    geometry.setAttribute("offset", new THREE.InstancedBufferAttribute(this.#grid.offsets, 3));
    geometry.instanceCount = this.#grid.offsets.length / 3;
    this.#brightness = new THREE.InstancedBufferAttribute(new Float32Array(geometry.instanceCount), 1);
    this.#brightness.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute("light", this.#brightness);
    this.#maps.geometry.dispose();
    this.#maps.geometry = geometry;
    this.#seen = -1;
    this.#captionOnly = null;
  }

  #place(pictureOnly: boolean) {
    const f = this.#frame;
    const layout = eyesLayout(f, this.#trayTop, this.#faderLeft, this.#grid!, pictureOnly, this.#faderTop);
    const { split, cx, cy, pitch, apart, span, labelY, caption, fadeFrom, fieldBottom, clearAt } = layout;
    const u = this.#uniforms;
    u.frame.value.set(f.design.width, f.design.height);
    u.field.value.set(split, f.design.width - split, fieldBottom, split ? 1 : fadeFrom / fieldBottom);
    if (clearAt) {
      const from = (pictureOnly ? labelY : f.safe.top) + caption;
      u.opening.value.set(apart / (2 * f.design.width), from / fieldBottom, clearAt / fieldBottom);
    } else u.opening.value.setScalar(0);
    u.maps.value.set(cx - apart / 2, cx + apart / 2, cy, pitch);
    u.labels.value.set(cx - span / 2, labelY, span, caption);
    const tex = u.names.value ??= new THREE.CanvasTexture(document.createElement("canvas"));
    const canvas = tex.image as HTMLCanvasElement;
    const ppu = pixelsPerUnit(f, this.#pixels);
    const width = Math.max(1, Math.ceil(span * ppu.x)), height = Math.max(1, Math.ceil(caption * ppu.y));
    if (canvas.width !== width || canvas.height !== height) {
      tex.dispose();
      canvas.width = width;
      canvas.height = height;
    }
    tex.generateMipmaps = false;
    tex.minFilter = THREE.LinearFilter;
    const g = canvas.getContext("2d")!;
    g.setTransform(width / span, 0, 0, height / caption, 0, 0);
    g.clearRect(0, 0, span, caption);
    drawEyesLabels(g, layout, pictureOnly);
    tex.needsUpdate = true;
    this.#captionOnly = pictureOnly;
  }
}
