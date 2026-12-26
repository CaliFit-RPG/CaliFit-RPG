export const BAND_ITEMS = [
  { id: "capture", testId: "nav-capture", label: "Erfassen" },
  { id: "character", testId: "nav-character", label: "Charakter" },
  { id: "gear", testId: "nav-gear", label: "Ausrüstung" },
  { id: "skills", testId: "nav-skills", label: "Fähigkeiten" },
  { id: "quests", testId: "nav-quests", label: "Missionen" },
  { id: "board", testId: "nav-board", label: "Bestenliste" },
] as const;

export type BandItemId = (typeof BAND_ITEMS)[number]["id"];

/** Leistenbilder aus web/public/art/stil. Der Knopf trägt den Namen, das Bild ist Schmuck. */
export const BAND_ART: { readonly [Id in BandItemId]: string } = {
  capture: "/art/stil/hantel.webp",
  character: "/art/stil/schild.webp",
  gear: "/art/stil/rucksack.webp",
  skills: "/art/stil/faehigkeiten.webp",
  quests: "/art/stil/schriftrolle.webp",
  board: "/art/stil/pokal.webp",
};
