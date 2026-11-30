// The UI layer on the GPU (packages/ui/src/cards): every quad in one
// instanced draw, with the legacy overlay's canvas and the atlas pages as its
// four textures. Once a frame the instance block goes up in one buffer
// write; an atlas page goes up only where cards were drawn, a rectangle at a
// time (texSubImage2D from the page's canvas), so a menu that only moves
// uploads nothing but its numbers.

import * as THREE from "three";
import { MAX_PAGES, QUAD_ATTRIBUTES, QUAD_FLOATS, UI_FRAGMENT, UI_VERTEX, uiPreferences } from "@fly/ui";
import type { AtlasCanvas, AtlasPage, UiLayer } from "@fly/ui";

/** The shimmer's clock wraps round, so the shader's floats keep their precision all evening. */
const CLOCK_WRAP = 3600;

/** A detached canvas for an atlas page. */
export const pageCanvas = (width: number, height: number): AtlasCanvas => {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
};

/** A texture made from a 2D canvas, as the shader takes it: premultiplied, not flipped, its bytes as they are. */
export function uiTexture(canvas: AtlasCanvas, filter: THREE.MagnificationTextureFilter = THREE.LinearFilter) {
  const t = new THREE.CanvasTexture(canvas as unknown as HTMLCanvasElement);
  t.colorSpace = THREE.NoColorSpace;
  t.premultiplyAlpha = true;
  t.flipY = false;
  t.generateMipmaps = false;
  t.minFilter = filter;
  t.magFilter = filter;
  return t;
}

export class UiRenderer {
  readonly layer: UiLayer;
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.RawShaderMaterial>;
  /** Rectangles and pixels uploaded from the atlas pages, all told, and whole pages. */
  uploads = 0;
  uploadedPixels = 0;
  fullUploads = 0;
  readonly #geometry: THREE.InstancedBufferGeometry;
  #buffer: THREE.InstancedInterleavedBuffer;
  readonly #material: THREE.RawShaderMaterial;
  readonly #pages: (AtlasPage | null)[] = [];
  readonly #textures: (THREE.CanvasTexture | null)[] = [];
  readonly #blank: THREE.DataTexture;

  /** `legacy` is the overlay's canvas texture, in slot 0. */
  constructor(layer: UiLayer, legacy: THREE.Texture) {
    this.layer = layer;
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute("corner", new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), 2));
    g.setIndex([0, 2, 1, 1, 2, 3]);
    this.#geometry = g;
    this.#buffer = this.#bind(layer.instances);
    this.#blank = new THREE.DataTexture(new Uint8Array(4), 1, 1);
    this.#blank.needsUpdate = true;
    this.#material = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: UI_VERTEX,
      fragmentShader: UI_FRAGMENT,
      uniforms: {
        uView: { value: new THREE.Vector2(layer.width, layer.height) },
        uTime: { value: 0 },
        uPage0: { value: legacy },
        uPage1: { value: this.#blank },
        uPage2: { value: this.#blank },
        uPage3: { value: this.#blank },
      },
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.OneFactor,
      blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    });
    const mesh = new THREE.Mesh(g, this.#material);
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    this.mesh = mesh;
    for (let i = 0; i < MAX_PAGES; i++) {
      this.#pages.push(null);
      this.#textures.push(null);
    }
  }

  #bind(array: Float32Array) {
    const buffer = new THREE.InstancedInterleavedBuffer(array, QUAD_FLOATS, 1);
    buffer.setUsage(THREE.DynamicDrawUsage);
    QUAD_ATTRIBUTES.forEach((name, i) => this.#geometry.setAttribute(name, new THREE.InterleavedBufferAttribute(buffer, 4, i * 4)));
    return buffer;
  }

  /** After the layer's update, before the frame is rendered: its numbers and its drawn pixels go to the GPU. */
  prepare(renderer: THREE.WebGLRenderer, time: number) {
    const layer = this.layer;
    if (layer.instances !== this.#buffer.array) {
      // The block grew: the GPU's buffer is made again at the new size.
      this.#geometry.dispose();
      this.#buffer = this.#bind(layer.instances);
    }
    // The whole block goes up, a few kilobytes: an update range would be an object a frame.
    this.#buffer.needsUpdate = true;
    this.#geometry.instanceCount = layer.count;
    this.mesh.visible = layer.count > 0;
    const u = this.#material.uniforms;
    (u.uView.value as THREE.Vector2).set(layer.width, layer.height);
    u.uTime.value = uiPreferences.reduceMotion ? 0 : time % CLOCK_WRAP;
    const pages = layer.atlas.pages;
    for (let i = 0; i < MAX_PAGES; i++) {
      const page = pages[i] ?? null;
      if (page !== this.#pages[i]) {
        this.#textures[i]?.dispose();
        this.#pages[i] = page;
        this.#textures[i] = page ? uiTexture(page.canvas) : null;
        (u[`uPage${i + 1}`] as THREE.IUniform).value = this.#textures[i] ?? this.#blank;
      }
      const texture = this.#textures[i];
      if (!page || !texture) continue;
      if (page.full) {
        texture.needsUpdate = true;
        this.fullUploads++;
        page.uploaded();
      } else if (page.dirtyCount > 0) this.#upload(renderer, texture, page);
    }
  }

  /** The page's dirty rectangles, from its canvas into its texture, and nothing else of it. */
  #upload(renderer: THREE.WebGLRenderer, texture: THREE.Texture, page: AtlasPage) {
    const gl = renderer.getContext() as WebGL2RenderingContext;
    const state = renderer.state;
    const gpu = (renderer.properties.get(texture) as { __webglTexture?: WebGLTexture }).__webglTexture;
    if (!gpu) {
      texture.needsUpdate = true;
      page.uploaded();
      return;
    }
    state.bindTexture(gl.TEXTURE_2D, gpu);
    state.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    state.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    state.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    state.pixelStorei(gl.UNPACK_ROW_LENGTH, 0);
    for (let i = 0; i < page.dirtyCount; i++) {
      const r = page.dirty[i];
      state.pixelStorei(gl.UNPACK_SKIP_PIXELS, r.x);
      state.pixelStorei(gl.UNPACK_SKIP_ROWS, r.y);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, r.x, r.y, r.w, r.h, gl.RGBA, gl.UNSIGNED_BYTE, page.canvas as unknown as HTMLCanvasElement);
      this.uploads++;
      this.uploadedPixels += r.w * r.h;
    }
    state.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0);
    state.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);
    page.uploaded();
  }

  dispose() {
    this.#geometry.dispose();
    this.#material.dispose();
    this.#blank.dispose();
    for (const t of this.#textures) t?.dispose();
  }
}
