/** The host projection uses the same values as the painted widget. */
export type WidgetSemantics = {
  id: string;
  name: string;
  kind: "action" | "text" | "choice" | "slider" | "field" | "meter" | "tab" | "switch";
  description?: string;
  disabled?: boolean;
  selected?: boolean;
  expanded?: boolean;
  checked?: boolean;
  value?: string | number;
  valueText?: string;
  options?: readonly string[];
  min?: number;
  max?: number;
  step?: number;
  secret?: boolean;
  group?: string;
  position?: number;
  size?: number;
};

export type SemanticCommand = {
  id: string;
  action: "activate" | "focus" | "value" | "submit";
  value?: string | number;
};

export function controlName(id: string) {
  const label = id.replace(/[-_:]+/g, " ");
  return label.charAt(0).toUpperCase() + label.slice(1);
}
