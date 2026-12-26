import { CAFE } from "@fly/world";
import type { Palettes } from "../../scene/light.ts";
import type { Scene } from "../types.ts";
import { buildBackdrop } from "./backdrop.ts";
import { LAMP_AROUND, LAMP_UP } from "./light.ts";
import { buildSet } from "./set.ts";

// The cool light bounced off the street stays even after the shop closes.
// At dusk the street lamp takes over from the low sun through the glass.
const palettes: Palettes = {
  morning: { zenith: "#839ab0", middle: "#8ab6d3", horizon: "#ffdfa8", sunUp: 0.48, sunAround: 0.74, sun: "#ffdbaf", sunIntensity: 2.6, sky: "#d2dde7", ground: "#c6ac91", hemiIntensity: 0.86, haze: "#e3dacf", water: "#a4c0c6", cloud: "#fff2db", stars: 0, glow: 0.25, env: 0.84 },
  noon: { zenith: "#7299b8", middle: "#7db0da", horizon: "#d8e4ed", sunUp: 0.78, sunAround: -0.44, sun: "#fff3d8", sunIntensity: 2.08, sky: "#accbed", ground: "#bba184", hemiIntensity: 0.82, haze: "#c7d8e3", water: "#8eb7c6", cloud: "#fffdf7", stars: 0, glow: 0.18, env: 0.91 },
  golden: { zenith: "#7678a1", middle: "#b38c99", horizon: "#ffb678", sunUp: 0.31, sunAround: -0.86, sun: "#ffa042", sunIntensity: 5.35, sky: "#94acd4", ground: "#c48d60", hemiIntensity: 0.8, haze: "#ffbd8f", water: "#9d8896", cloud: "#ffda9f", stars: 0, glow: 0.85, env: 0.76 },
  dusk: { zenith: "#243454", middle: "#445789", horizon: "#db8782", sunUp: LAMP_UP, sunAround: LAMP_AROUND, sun: "#ff9e4c", sunIntensity: 3.15, sky: "#869ed2", ground: "#a76d55", hemiIntensity: 0.76, haze: "#9c7b86", water: "#495077", cloud: "#f1a980", stars: 0.58, glow: 0.66, env: 0.63 },
  night: { zenith: "#172739", middle: "#233a59", horizon: "#526078", sunUp: LAMP_UP, sunAround: LAMP_AROUND, sun: "#ffb151", sunIntensity: 3.7, sky: "#668dc0", ground: "#b78b69", hemiIntensity: 0.66, haze: "#435871", water: "#1e3447", cloud: "#516378", stars: 1, glow: 0.38, env: 0.54 },
};

export const cafe: Scene = {
  id: "restaurant",
  place: CAFE,
  palettes,
  buildSet,
  buildBackdrop,
  camera: {
    whole: { around: "table", distance: 700, height: 140, side: 0.3, low: 0, fov: 35.5, settle: 1.8 },
    focus: { x: 0, y: 21, z: 0, follow: 0.03 },
    vista: { x: 0, z: -1 },
  },
  open: 0.58,
  bubbles: false,
  fireflies: false,
};
