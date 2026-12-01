export const atlasProfiles = [
  { id: "iphone-landscape", name: "iPhone 15 landscape", input: "touch", device: "iPhone 15", landscape: true, rounds: 8 },
  { id: "tv", name: "TV-sized keyboard", input: "keys", width: 1920, height: 1080, rounds: 5 },
  { id: "desktop", name: "Desktop mouse", input: "mouse", width: 1440, height: 900, rounds: 5 },
  { id: "iphone-portrait", name: "iPhone 15 upright", input: "touch", device: "iPhone 15", rounds: 5 },
  { id: "ipad", name: "iPad Pro 11 landscape", input: "touch", device: "iPad Pro 11", landscape: true, rounds: 5 },
] as const;
