// The lab bench: the bench of a fruit-fly lab, with a stereo microscope, vials
// of flies' food, a dish of grape agar and a notebook, in a quiet lab with
// windows behind it.

import { LAB } from "@fly/world";
import type { Palettes } from "../../scene/light.ts";
import type { Scene } from "../types.ts";
import { buildBench } from "./bench.ts";
import { buildRoom } from "./room.ts";

/**
 * The lab's light through the day. By day the fluorescent panels light it
 * evenly (the hemisphere, cool white) and the "sun" is the daylight from the
 * windows behind the bench; from dusk the panels are off and the "sun" is the
 * desk lamp, low, warm and from its side of the bench (the lamp's own pool of
 * light is a light in the set, which comes on as `stars` rises).
 *
 * Indoors, zenith, middle and horizon are the room as the fly's eyes and the
 * glossy things on the bench see it (ceiling, walls, the windows' glow), and
 * haze its air; the sky through the windows is `water` high up and `cloud`
 * low down, and `glow` how much the sun lights it.
 */
const PALETTES: Palettes = {
  morning: { zenith: "#9baab9", middle: "#b4b9bf", horizon: "#c7c1b8", sunUp: 0.3, sunAround: -0.45, sun: "#ffdcab", sunIntensity: 1.28, sky: "#e2edfb", ground: "#a89a88", hemiIntensity: 0.83, haze: "#cfd5dc", water: "#5f9fe2", cloud: "#dceaf6", stars: 0, glow: 0.45, env: 0.8 },
  noon: { zenith: "#9bafc8", middle: "#b8bdc2", horizon: "#c6bdaf", sunUp: 0.38, sunAround: 0.43, sun: "#ffeac8", sunIntensity: 1.47, sky: "#dcefff", ground: "#ad9986", hemiIntensity: 0.82, haze: "#d7dbe0", water: "#3c86de", cloud: "#cfe3f6", stars: 0, glow: 0.3, env: 0.85 },
  golden: { zenith: "#918b86", middle: "#a69a8c", horizon: "#d5a671", sunUp: 0.3, sunAround: 0.5, sun: "#ffcd91", sunIntensity: 1.16, sky: "#e0edf5", ground: "#a49586", hemiIntensity: 0.84, haze: "#d8c8b4", water: "#6b8cd0", cloud: "#ffc68a", stars: 0, glow: 0.8, env: 0.8 },
  dusk: { zenith: "#495f80", middle: "#586479", horizon: "#977369", sunUp: 0.59, sunAround: 1.22, sun: "#ffcf94", sunIntensity: 0.56, sky: "#9ebfdf", ground: "#846e5f", hemiIntensity: 0.8, haze: "#495269", water: "#33407e", cloud: "#e88f7c", stars: 0.65, glow: 0.55, env: 0.6 },
  night: { zenith: "#355574", middle: "#41546e", horizon: "#706c6c", sunUp: 0.59, sunAround: 1.22, sun: "#ffce8c", sunIntensity: 0.5, sky: "#78b3e4", ground: "#806d5b", hemiIntensity: 0.76, haze: "#25364d", water: "#102346", cloud: "#344d69", stars: 1, glow: 0.1, env: 0.62 },
};

export const lab: Scene = {
  id: "lab",
  place: LAB,
  palettes: PALETTES,
  buildSet: buildBench,
  buildBackdrop: buildRoom,
  camera: {
    // Leave headroom for the lamp and clock when the tray raises the picture.
    whole: { around: "table", distance: 755, height: 205, side: 0.29, low: 0.16, fov: 37, settle: 1.6, orbit: 0.03 },
    focus: { x: 0, y: 142, z: 0, follow: 0.35 },
    // The windows, and the clock between two of them.
    vista: { x: -0.3, z: -Math.sqrt(0.91) },
  },
  // It sees the weather through its windows: a grey day dims the daylight from them and greys the view, mist veils it, rain falls past them.
  open: 0.4,
  bubbles: false,
  fireflies: false,
};
