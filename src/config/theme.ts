/** Token values mirrored from globals.css (for /design and contrast checks). Keep in sync. */
export const TOKENS = {
  bg: "#191A23",
  "bg-elevated": "#22232E",
  "bg-hover": "#2F3040",
  border: "#3A3B47",
  text: "#F3F3F3",
  "text-muted": "#9A9BA3",
  accent: "#B9FF66",
  "accent-hover": "#A6EB52",
  "on-accent": "#191A23",
  danger: "#FF5C5C",
} as const;

export type TokenName = keyof typeof TOKENS;

/** Every text/background pair the UI actually uses. */
export const TEXT_PAIRS: { fg: TokenName; bg: TokenName; use: string }[] = [
  { fg: "text", bg: "bg", use: "Body text" },
  { fg: "text", bg: "bg-elevated", use: "Text on cards, modals, menus" },
  { fg: "text", bg: "bg-hover", use: "Text on hovered cards" },
  { fg: "text-muted", bg: "bg", use: "Secondary text, inactive nav" },
  { fg: "text-muted", bg: "bg-elevated", use: "Card meta" },
  { fg: "text-muted", bg: "bg-hover", use: "Meta on hovered cards" },
  { fg: "accent", bg: "bg", use: "Logo, active nav, links" },
  { fg: "accent", bg: "bg-elevated", use: "Accent text in menus" },
  { fg: "on-accent", bg: "accent", use: "Play button, Free badge" },
  { fg: "on-accent", bg: "accent-hover", use: "Play button (hover)" },
  { fg: "danger", bg: "bg", use: "Error messages" },
  { fg: "danger", bg: "bg-elevated", use: "LIVE dot / errors on cards" },
  { fg: "text", bg: "border", use: "Text on secondary (grey) buttons" },
];
