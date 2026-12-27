// The print camera for scripts/art.ts. This page isn't part of the game build.
import * as THREE from "three";
import { FlyBody } from "@fly/body";
import { at, createLab, LAB_DECOR, LAB_START } from "@fly/world";
import { FlyView } from "./fly-view.ts";
import { lab } from "./places/lab/index.ts";
import { sceneFor } from "./places/edition.ts";
import { NEAR, Stage } from "./stage.ts";
import { FLY_MIDDLE } from "./tools/aim.ts";

export type ArtShot = {
  width: number;
  height: number;
  layer: "ground" | "fly" | "all" | "favicon";
  scene: "icon" | "dark" | "opening" | "shelf" | "web";
  /** Angles relative to the fly in radians. Span is the frame height in mm at the fly, x and y in frame heights. */
  camera: { side: number; pitch: number; roll?: number; span: number; distance: number; x: number; y: number };
};

const world = createLab();
const stage = new Stage(document.getElementById("art") as HTMLCanvasElement, "noon", lab);
const camera = new THREE.PerspectiveCamera(30, 1, NEAR.near, NEAR.far);
const body = new FlyBody(world, LAB_START);
stage.weather.choose("clear", true);

// Light the model separately so the eyes catch the window even on the dark icon.
const portrait = new THREE.Scene();
const key = new THREE.DirectionalLight("#fff4dc", 4.6);
const rim = new THREE.DirectionalLight("#d8eeff", 5.1);
const bounce = new THREE.DirectionalLight("#ffb468", 0.8);
portrait.add(new THREE.HemisphereLight("#d5ecff", "#967040", 0.32), key, rim, bounce);
portrait.environmentIntensity = 0.22;

// Hold the model's own wing opening at one instant across every layer and size, even with --only.
const poses = new Map<ArtShot["scene"], FlyView>();
function pose(scene: ArtShot["scene"]) {
  const name = scene === "dark" ? "icon" : scene;
  let fly = poses.get(name);
  if (!fly) {
    const seconds = name === "opening" ? 0.062 : name === "shelf" ? 0.096 : 0.1;
    fly = new FlyView(portrait, world, false);
    fly.model.update(fly.pose, 0.1);
    fly.model.update({ ...fly.pose, wings: 0.01 }, seconds);
    // A little more optical density keeps the clear membrane visible at home-screen size.
    const wing = fly.model.object.getObjectByName("fly-wings") as THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>;
    wing.material.color.set("#e7f6ff");
    wing.material.roughness = 0.33;
    const pixels = (wing.material.map as THREE.DataTexture).image.data!;
    const density = name === "icon" ? 3 : 2.25;
    for (let i = 3; i < pixels.length; i += 4) pixels[i] = Math.round(255 * (1 - (1 - pixels[i] / 255) ** density));
    poses.set(name, fly);
  }
  fly.place(body.position, body.yaw, body.up);
  for (const other of poses.values()) other.root.visible = other === fly;
}

function arrange({ camera: view, scene, width, height }: ArtShot) {
  const { side, pitch, span, distance, x, y, roll = 0 } = view;
  if (scene === "shelf") {
    // Put the real half-millimetre marks in the foreground, just clear of the feet.
    const scale = LAB_DECOR.scale;
    const p = at(scale, -1, -scale.height / 2 - 1.6);
    body.place(p.x, p.z, scale.angle - 0.08 + side);
  } else {
    body.place(LAB_START.x, LAB_START.z, LAB_START.yaw);
  }
  const around = body.yaw - side;
  const flat = Math.cos(pitch) * distance;
  const target = new THREE.Vector3().copy(body.position);
  target.y += FLY_MIDDLE;
  camera.position.set(Math.sin(around) * flat, Math.sin(pitch) * distance, Math.cos(around) * flat).add(target);
  camera.lookAt(target);
  camera.rotateZ(roll);
  camera.fov = Math.atan(span / (2 * distance)) * 360 / Math.PI;
  camera.setViewOffset(width / height, 1, x, y, width / height, 1);
  camera.updateMatrixWorld();

  if (scene !== "web") pose(scene);
  stage.setTime(scene === "dark" ? "night" : scene === "shelf" ? "morning" : "noon");
  stage.update(4, 4, camera);
  stage.render(camera, 1); // Refresh the room's reflections before lighting the fly.
  portrait.environment = stage.scene.environment;
  key.position.set(-0.66, 1, 0.6).applyQuaternion(camera.quaternion);
  rim.position.set(0.8, 0.65, -1).applyQuaternion(camera.quaternion);
  bounce.position.set(1, -0.12, 0.8).applyQuaternion(camera.quaternion);
}

const mipmaps = { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter };
const samples = { samples: 4, colorSpace: THREE.SRGBColorSpace };

// The plane under the fly receives the shadow of its actual pose, including the fine legs.
// Keep that shadow on the rear layer so the fly lifts away from it in tvOS parallax.
function ground({ scene, width, height }: ArtShot) {
  const r = stage.renderer;
  const bench = scene === "opening" || scene === "shelf" ? new THREE.WebGLRenderTarget(width, height, { ...samples, ...mipmaps }) : null;
  r.setClearColor(0, 0);
  if (bench) {
    r.setRenderTarget(bench);
    r.clear();
    stage.renderPasses(camera);
  }
  const light = new THREE.OrthographicCamera(-3, 3, 3, -3, 0.1, 20);
  light.position.copy(key.position).normalize().multiplyScalar(8).add(body.position);
  light.lookAt(body.position.x, body.position.y, body.position.z);
  const shadow = new THREE.WebGLRenderTarget(512, 512, mipmaps);
  r.setRenderTarget(shadow);
  r.clear();
  r.render(portrait, light);
  r.setRenderTarget(null);

  const material = new THREE.ShaderMaterial({
    uniforms: {
      bench: { value: bench?.texture ?? null },
      silhouette: { value: shadow.texture },
      shadowView: { value: new THREE.Matrix4().multiplyMatrices(light.projectionMatrix, light.matrixWorldInverse) },
      toWorld: { value: new THREE.Matrix4().multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse) },
      floorY: { value: body.position.y },
      focusY: { value: new THREE.Vector3().copy(body.position).project(camera).y },
      // Keep the calibration marks legible along the near edge of the banner.
      nearBlur: { value: scene === "shelf" ? 0.022 : 0.05 },
      size: { value: new THREE.Vector2(width, height) },
      icon: { value: !bench },
      top: { value: new THREE.Color(scene === "dark" ? "#071325" : "#123e55") },
      base: { value: new THREE.Color(scene === "dark" ? "#1e344b" : "#3296a7") },
    },
    depthWrite: false, depthTest: false,
    vertexShader: `varying vec2 vUv;
      void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`,
    fragmentShader: `varying vec2 vUv;
      uniform sampler2D bench, silhouette;
      uniform mat4 shadowView, toWorld;
      uniform vec2 size;
      uniform vec3 top, base;
      uniform float focusY, floorY, nearBlur;
      uniform bool icon;

      vec4 soften(sampler2D image, vec2 uv, float lod) {
        vec2 r = .41 * (exp2(lod) - 1.) / vec2(textureSize(image, 0));
        vec2 a = vec2(r.x, -r.y);
        return .25 * (textureLod(image, uv+r, lod) + textureLod(image, uv-r, lod)
                    + textureLod(image, uv+a, lod) + textureLod(image, uv-a, lod));
      }
      float shade(vec2 p) {
        vec4 clip = toWorld * vec4(p, -1., 1.);
        vec3 ray = clip.xyz / clip.w - cameraPosition;
        if (ray.y >= 0.) return 0.;
        vec3 point = cameraPosition + ray * (floorY - cameraPosition.y) / ray.y;
        vec2 uv = (shadowView * vec4(point, 1.)).xy * .5 + .5;
        if (any(greaterThan(abs(uv - .5), vec2(.5)))) return 0.;
        return .38 * soften(silhouette, uv, 3.4).a + .12 * soften(silhouette, uv, 4.4).a
             + .05 * textureLod(silhouette, uv, 1.35).a;
      }
      void main() {
        vec2 p = vUv * 2. - 1.;
        vec2 q = vec2(p.x * size.x / size.y, p.y);
        float spot = max(0., 1. - length((q - vec2(.38, -.26)) * vec2(.57, .68)));
        vec3 color;
        if (icon) {
          color = mix(top, base, smoothstep(-.1, 1.15, spot + .12 - .18*p.y + .035*p.x));
        } else {
          float d = abs(p.y - focusY);
          float aperture = p.y < focusY ? nearBlur : .05;
          float lod = log2(max(1., size.y * aperture * min(1., d*d*1.9)));
          vec3 light = mix(vec3(.56,.79,1.06), vec3(1.16,1.05,.86), smoothstep(-1., 1., q.x + p.y*.25));
          color = soften(bench, vUv, lod).rgb * light * (1.04 + .22*spot - .16*dot(p,p));
        }
        gl_FragColor = vec4(color * (1. - shade(p)*vec3(1.,.94,.81)), 1.);
      }`,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  return {
    quad,
    dispose() { quad.geometry.dispose(); material.dispose(); bench?.dispose(); shadow.dispose(); },
  };
}

/** Read the print right side up. WebGL premultiplies in linear light, before encoding to sRGB. */
function read(target: THREE.WebGLRenderTarget, alpha: boolean) {
  const { width, height } = target;
  const pixels = new Uint8Array(width * height * 4);
  stage.renderer.readRenderTargetPixels(target, 0, 0, width, height, pixels);
  const out = document.createElement("canvas");
  out.width = width;
  out.height = height;
  const g = out.getContext("2d", { alpha })!;
  const image = g.createImageData(width, height);
  for (let y = 0; y < height; y++) {
    const from = (height - 1 - y) * width * 4;
    image.data.set(pixels.subarray(from, from + width * 4), y * width * 4);
  }
  if (alpha) {
    const rgb = new THREE.Color();
    const data = image.data;
    for (let i = 0; i < data.length; i += 4) {
      const a = data[i + 3];
      if (!a || a === 255) continue;
      rgb.setRGB(data[i] / 255, data[i + 1] / 255, data[i + 2] / 255, THREE.SRGBColorSpace).multiplyScalar(255 / a).convertLinearToSRGB();
      data[i] = 255 * rgb.r;
      data[i + 1] = 255 * rgb.g;
      data[i + 2] = 255 * rgb.b;
    }
  }
  g.putImageData(image, 0, 0);
  return out;
}

function printStage(view: THREE.PerspectiveCamera, width: number, height: number) {
  const target = new THREE.WebGLRenderTarget(width, height, samples);
  stage.renderer.setRenderTarget(target);
  stage.renderer.clear();
  stage.renderPasses(view);
  stage.renderer.setRenderTarget(null);
  const print = read(target, false);
  target.dispose();
  return print;
}

function render(shot: ArtShot) {
  arrange(shot);
  const { width, height, layer, scene } = shot;
  if (scene === "web") {
    // Match the first frame's resting fly, soft shadow and bench light.
    const fly = new FlyView(stage.scene, world);
    fly.model.update(fly.pose, 0.1);
    fly.place(body.position, body.yaw, body.up);
    const print = printStage(camera, width, height);
    stage.scene.remove(fly.root, fly.shadow!);
    // Softening the distant shelves leaves more of the JPEG budget for the fly.
    const g = print.getContext("2d")!;
    g.filter = "blur(2px)";
    g.drawImage(print, 0, 0, width, height * 0.3, 0, 0, width, height * 0.3);
    return print;
  }
  const r = stage.renderer;
  const back = layer === "fly" ? null : ground(shot);
  // Supersample the facets of the eyes. At favicon size keep the rig's minimum stroke width.
  const scale = (scene === "icon" || scene === "dark") && layer !== "favicon" ? 2 : 1;
  const target = new THREE.WebGLRenderTarget(width * scale, height * scale, samples);
  r.setRenderTarget(target);
  r.setClearColor(0, 0);
  r.clear();
  if (back) r.render(back.quad, camera);
  if (layer !== "ground") r.render(portrait, camera);
  r.setRenderTarget(null);
  const out = read(target, layer === "fly");
  target.dispose();
  back?.dispose();
  if (scale === 1 && layer !== "favicon") return out;
  const small = document.createElement("canvas");
  small.width = width;
  small.height = height;
  const g = small.getContext("2d", { alpha: layer === "fly" || layer === "favicon" })!;
  // A tab supplies no mask of its own and may be as pale as the wings.
  if (layer === "favicon") {
    g.roundRect(0, 0, width, height, width * 0.23);
    g.clip();
  }
  g.imageSmoothingQuality = "high";
  g.drawImage(out, 0, 0, width, height);
  return small;
}

const prints = {
  lab: { eye: [145, 266, 642], aim: [-22, 112, 0], fov: 39, time: "noon" },
  picnic: { eye: [-104, 86, 323], aim: [-5, 34, 10], fov: 38, time: "noon" },
  windowsill: { eye: [150, 157, 485], aim: [16, 44, 0], fov: 35.5, time: "noon" },
  restaurant: { eye: [122, 117, 376], aim: [-6, 46, 0], fov: 35, time: "dusk" },
} as const;

function postcard(id: keyof typeof prints) {
  const { eye, aim, fov, time } = prints[id];
  stage.load(sceneFor(id, "full"));
  while (stage.buildMore()) { /* Finish distant details before the exposure. */ }
  const view = new THREE.PerspectiveCamera(fov, 16 / 9, NEAR.near, NEAR.far);
  view.position.fromArray(eye);
  view.lookAt(aim[0], aim[1], aim[2]);
  view.updateMatrixWorld();
  stage.setTime(time);
  stage.update(7, 7, view);
  stage.render(view, 1);
  const large = printStage(view, 1280, 720);
  const print = document.createElement("canvas");
  print.width = 640;
  print.height = 360;
  const g = print.getContext("2d", { alpha: false })!;
  g.imageSmoothingQuality = "high";
  g.drawImage(large, 0, 0, print.width, print.height);
  return print.toDataURL("image/jpeg", 0.93);
}

export type ArtPage = typeof globalThis & { __art: { render: typeof render; postcard: typeof postcard } };
(globalThis as ArtPage).__art = { render, postcard };
