/** Web palette. app.css repeats these hex values; the contrast test reads both. */
export const palette = {
  paper: "#efe1c4",
  ink: "#2b1d12",
  gold: "#b8893f",
  wood: "#6e4424",
  woodLight: "#8a5a32",
  earth: "#7a4e2c",
  life: "#e0302a",
  xpGold: "#f0a91a",
  orange: "#f05a14",
  orangeDeep: "#e04a0c",
  sta: "#d4302a",
  ges: "#27a347",
  ver: "#1b6fb8",
  aus: "#f08a1c",
  grass: "#1E8348",
  grassDeep: "#146B38",
  sun: "#FFC43D",
  coral: "#FF6B4A",
  sky: "#0267FF",
  berry: "#DE2334",
  plum: "#8A4FD0",
  card: "#FFFFFF",
  tilePush: "#FF7A3C",
  tileSquat: "#2FBF71",
  tileSit: "#3B7CFF",
  tilePlank: "#A15CFF",
  /** Kachelfarbe, abgedunkelt, damit die weiße Strichfigur AA (4,5:1) erreicht. */
  iconPush: "#BA592C",
  iconSquat: "#20844E",
  iconSit: "#356EE3",
  iconPlank: "#8F52E3",
  form: "#0E8F6E",
  white: "#FFFFFF",
} as const;

export { APP_VERSION } from "../version";

/** Umhangfarbe je Person. Dieselben Werte wie `.mark-*` in app.css. */
export const personCape = {
  Held1: palette.sun,
  Held2: palette.berry,
  Held3: palette.sky,
  Held4: palette.plum,
} as const;
