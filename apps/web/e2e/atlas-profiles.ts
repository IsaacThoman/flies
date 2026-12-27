// The CI matrix reads this file before npm ci. Keep the profiles dependency-free.
// Host insets are CSS pixels, as they arrive from the native safe-area bridge.
export const atlasProfiles = [
  {
    id: "iphone-landscape", name: "iPhone 15 landscape", input: "touch", device: "iPhone 15", landscape: true,
    insets: { top: 0, right: 59, bottom: 21, left: 59 }, edition: "full", rounds: 8,
  },
  {
    id: "tv", name: "TV-sized keyboard", input: "keys", width: 1920, height: 1080,
    insets: { top: 60, right: 80, bottom: 60, left: 80 }, edition: "full", rounds: 5,
  },
  {
    id: "desktop", name: "Desktop mouse", input: "mouse", width: 1440, height: 900,
    insets: { top: 0, right: 0, bottom: 0, left: 0 }, edition: "web", rounds: 5,
  },
  {
    id: "iphone-portrait", name: "iPhone 15 upright", input: "touch", device: "iPhone 15",
    insets: { top: 59, right: 0, bottom: 34, left: 0 }, edition: "full", rounds: 5,
  },
  {
    id: "ipad", name: "iPad Pro 11 landscape", input: "touch", device: "iPad Pro 11", landscape: true,
    insets: { top: 24, right: 0, bottom: 20, left: 0 }, edition: "full", rounds: 5,
  },
] as const;

export type AtlasProfile = (typeof atlasProfiles)[number];
