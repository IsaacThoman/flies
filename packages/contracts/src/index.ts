// What the parts of Flies agree on: how the remote reaches the game,
// what a host says about its screen, how the game poses the fly, how it talks
// to the brain, what the Apple TV's host says about the weather outside, a
// table's line to its room server, typing into a field the game draws,
// invitations a host hands on, and how hot the device is.
// Types and a few constants only; no behaviour lives here.

export * from "./remote.ts";
export * from "./screen.ts";
export * from "./fly.ts";
export * from "./brain.ts";
export * from "./weather.ts";
export * from "./socket.ts";
export * from "./text-entry.ts";
export * from "./invite.ts";
export * from "./thermal.ts";
export * from "./voice-over.ts";
