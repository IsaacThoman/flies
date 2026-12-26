// The Apple TV's game view is a single OpenGL layer. Only while VoiceOver is
// running, the game describes what it draws to UIKit in reading order.
export type VoiceOverItem = {
  id: string;
  kind: "heading" | "action" | "text" | "choice" | "slider" | "field" | "meter" | "tab" | "switch";
  name: string;
  value?: string;
  hint?: string;
  /** Some adjustable controls have a separate press, e.g. the clock's Now stop. */
  activates?: boolean;
  selected?: boolean;
  disabled?: boolean;
  /** In the same design units as the screen. */
  bounds: { x: number; y: number; w: number; h: number };
};

export type VoiceOverScreen = {
  session: number;
  /** Changes when a surface is replaced, even if the new one reuses its control IDs. */
  surface: number;
  width: number;
  height: number;
  modal: boolean;
  focus: string;
  items: VoiceOverItem[];
};

export type VoiceOverAction = "focus" | "activate" | "increment" | "decrement" | "escape";

/** `globalThis.__native.voiceOver`. All callbacks run on the JavaScript thread. */
export interface NativeVoiceOverBridge {
  /** Zero while off. A new session on each enable rejects snapshots still en route to UIKit. */
  session: number;
  onSession?: (session: number) => void;
  onCommand?: (surface: number, id: string, action: VoiceOverAction) => void;
  /** A VoiceOverScreen as JSON. Announcements are one-shot results. Only the
   * snapshot answering an adjustment carries its control ID. A focus echo
   * confirms a move the reader already made and must not pull it back. */
  publish(screen: string, announcement?: string, adjustedId?: string, focusEcho?: boolean): void;
}
