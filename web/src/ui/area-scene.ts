/** Fünf Parallax-Ebenen je Thema. Dieselben Kästen wie bisher. */

export const SCENE_LAYERS = ["clouds", "hillBack", "hillFront", "trees", "ground"] as const;

export type SceneLayer = (typeof SCENE_LAYERS)[number];
export type SceneTheme = "wald" | "kueste" | "gebirge" | "moor" | "vulkan" | "wiese" | "winter";

export function sceneTheme(areaId: number): SceneTheme {
  if (areaId === 1) {
    return "wald";
  }
  if (areaId === 2) {
    return "kueste";
  }
  if (areaId === 3) {
    return "gebirge";
  }
  if (areaId === 4) {
    return "moor";
  }
  if (areaId === 5) {
    return "vulkan";
  }
  return "wiese";
}

export function sceneTile(areaId: number, layer: SceneLayer): string {
  return TILES[sceneTheme(areaId)][layer];
}

export function sceneTileByTheme(theme: SceneTheme, layer: SceneLayer): string {
  return TILES[theme][layer];
}

const TILES: Record<SceneTheme, Record<SceneLayer, string>> = {
  wald: {
    clouds: svg(86, "wald", `<rect width="420" height="86" fill="#d7e7c4"/><path d="M36 0h28L52 86H40Z" fill="#fff4c4"/><path d="M188 0h40L212 86h-16Z" fill="#fff4c4" opacity="0.7"/><g fill="#fffef8" stroke="#3a2416" stroke-width="3"><ellipse cx="320" cy="30" rx="34" ry="14"/><ellipse cx="344" cy="22" rx="16" ry="11"/></g>`),
    hillBack: svg(168, "wald", `<path data-seat="1" d="M0 168V96l48-58 36 40 40-70 44 54 38-46 34 28 28-22 36 40 28-24 44 18v112Z" fill="#2f6a38" stroke="#3a2416" stroke-width="4"/><path d="M26 64 48 38 62 54 48 16Z" fill="#7aa35a" stroke="#3a2416" stroke-width="3"/><path d="M110 32 124 8 137 24 124 30Z" fill="#7aa35a" stroke="#3a2416" stroke-width="3"/>`),
    hillFront: svg(116, "wald", `<path data-seat="1" d="M0 116V70l40-40 28 24 36-46 32 36 40-28 30 22 24-16 34 20 28-18 48 22v42Z" fill="#3d7a40" stroke="#3a2416" stroke-width="4"/><rect x="176" y="78" width="14" height="38" fill="#8a5a36" stroke="#3a2416" stroke-width="3"/>`),
    trees: svg(150, "wald", `<rect data-seat="1" x="70" y="78" width="18" height="72" rx="3" fill="#8a5a36" stroke="#3a2416" stroke-width="3"/><circle cx="79" cy="70" r="28" fill="#7aa35a" stroke="#3a2416" stroke-width="3"/><circle cx="58" cy="84" r="16" fill="#3d7a40" stroke="#3a2416" stroke-width="3"/><circle cx="102" cy="82" r="16" fill="#2f6a38" stroke="#3a2416" stroke-width="3"/><rect x="300" y="90" width="16" height="60" rx="3" fill="#8a5a36" stroke="#3a2416" stroke-width="3"/><circle cx="308" cy="82" r="24" fill="#7aa35a" stroke="#3a2416" stroke-width="3"/><circle cx="102" cy="74" r="7" fill="#d4693a" stroke="#3a2416" stroke-width="2"/>`),
    ground: svg(72, "wald", `<rect data-seat="1" width="420" height="72" fill="#7aa35a"/><path d="M0 34H420V72H0Z" fill="#8a5a36"/><ellipse cx="70" cy="50" rx="16" ry="7" fill="#6a8a48" stroke="#3a2416" stroke-width="2"/><ellipse cx="240" cy="46" rx="12" ry="6" fill="#6a8a48" stroke="#3a2416" stroke-width="2"/><ellipse cx="340" cy="56" rx="18" ry="7" fill="#d4693a" stroke="#3a2416" stroke-width="2"/>`),
  },
  kueste: {
    clouds: svg(
      86,
      "kueste",
      `<circle cx="348" cy="30" r="24" fill="#ffe896" opacity="0.4"/><circle cx="348" cy="30" r="16" fill="#ffd447" stroke="#3a2416" stroke-width="2.6"/><path d="M58 24q7-6 14 0q7-6 14 0M190 18q6-5 12 0q6-5 12 0" fill="none" stroke="#3a2416" stroke-width="2.2" stroke-linecap="round"/><g fill="#fffef8" stroke="#3a2416" stroke-width="2.8"><ellipse cx="98" cy="44" rx="34" ry="13"/><ellipse cx="122" cy="36" rx="18" ry="11"/><ellipse cx="256" cy="50" rx="38" ry="13"/><ellipse cx="284" cy="41" rx="19" ry="11"/></g>`,
    ),
    hillBack: svg(
      168,
      "kueste",
      `<path data-seat="1" d="M0 54H420V168H0Z" fill="#2e8aa8"/><path d="M0 54H420V60H0Z" fill="#7ce0eb" opacity="0.5"/><path d="M0 54H420" fill="none" stroke="#3a2416" stroke-width="2.6"/><path d="M294 64C306 24 334 18 358 34C380 26 402 42 414 64Z" fill="#7aa088" stroke="#3a2416" stroke-width="3" stroke-linejoin="round"/><path d="M322 52L326 15H338L342 52Z" fill="#fff8ec" stroke="#3a2416" stroke-width="2.6" stroke-linejoin="round"/><path d="M324 35H340L339 25H325Z" fill="#e04f3e"/><rect x="327" y="7" width="10" height="8" rx="1.5" fill="#ffd447" stroke="#3a2416" stroke-width="2"/><polygon points="325,7 332,2 339,7" fill="#e04f3e" stroke="#3a2416" stroke-width="2"/><path d="M120 66L134 52H172L182 66Z" fill="#8a5a36" stroke="#3a2416" stroke-width="2.6" stroke-linejoin="round"/><rect x="148" y="22" width="4" height="32" fill="#3a2416"/><path d="M150 24L176 46H150Z" fill="#fffdf5" stroke="#3a2416" stroke-width="2.4" stroke-linejoin="round"/><path d="M148 28L130 48H148Z" fill="#e8735a" stroke="#3a2416" stroke-width="2.4" stroke-linejoin="round"/><path d="M18 96q36-9 72 0t72 0 72 0 72 0 72 0" fill="none" stroke="#9ee8ee" stroke-width="3.5" opacity="0.65"/><path d="M40 132q32-8 64 0t64 0 64 0 64 0 64 0" fill="none" stroke="#f6f2ea" stroke-width="3.5" opacity="0.8"/>`,
    ),
    hillFront: svg(
      116,
      "kueste",
      `<path data-seat="1" d="M0 36q30-10 60 0t60 0 60 0 60 0 60 0 60 0 60 0V116H0Z" fill="#46b3b3" stroke="#3a2416" stroke-width="2.8"/><path d="M0 40q30-10 60 0t60 0 60 0 60 0 60 0 60 0 60 0" fill="none" stroke="#f6f2ea" stroke-width="4.5"/><path d="M294 116L318 68L334 80L354 60L376 116Z" fill="#c49a58" stroke="#3a2416" stroke-width="3" stroke-linejoin="round"/><path d="M36 116L58 82L78 116Z" fill="#d96b4e" stroke="#3a2416" stroke-width="3" stroke-linejoin="round"/><path d="M14 78q26-8 52 0t52 0 52 0 52 0" fill="none" stroke="#b9f3f3" stroke-width="3.2" opacity="0.75"/>`,
    ),
    trees: svg(
      150,
      "kueste",
      `<path data-seat="1" d="M78 150Q88 106 82 54H94Q100 106 90 150Z" fill="#8a5a36" stroke="#3a2416" stroke-width="3"/><path d="M88 56C56 48 40 24 62 12C76 22 86 36 88 56Z" fill="#7aa35a" stroke="#3a2416" stroke-width="2.8"/><path d="M88 54C118 46 134 24 114 12C100 22 92 36 88 54Z" fill="#3d7a40" stroke="#3a2416" stroke-width="2.8"/><path d="M86 58C52 72 34 62 42 42C58 48 74 52 86 58Z" fill="#4d8d4c" stroke="#3a2416" stroke-width="2.8"/><path d="M90 58C124 72 138 58 128 40C114 48 100 52 90 58Z" fill="#2f6a38" stroke="#3a2416" stroke-width="2.8"/><circle cx="84" cy="58" r="5" fill="#6b4226" stroke="#3a2416" stroke-width="2"/><circle cx="93" cy="60" r="5" fill="#6b4226" stroke="#3a2416" stroke-width="2"/><path d="M302 150Q296 114 304 72H315Q308 114 314 150Z" fill="#8a5a36" stroke="#3a2416" stroke-width="3"/><path d="M308 74C280 68 266 46 286 36C298 44 306 58 308 74Z" fill="#7aa35a" stroke="#3a2416" stroke-width="2.8"/><path d="M310 72C338 66 350 44 332 34C320 44 314 58 310 72Z" fill="#3d7a40" stroke="#3a2416" stroke-width="2.8"/><path d="M308 75C276 88 264 78 272 60C286 66 298 70 308 75Z" fill="#2f6a38" stroke="#3a2416" stroke-width="2.8"/><rect x="206" y="122" width="12" height="28" rx="3" fill="#8a5a36" stroke="#3a2416" stroke-width="2.6"/>`,
    ),
    ground: svg(
      72,
      "kueste",
      `<rect data-seat="1" width="420" height="72" fill="#edd69b"/><path d="M0 0H420V22q-28 8-56 0t-56 0-56 0-56 0-56 0-56 0-56 0-28 0Z" fill="#46b3b3"/><path d="M0 22q28 8 56 0t56 0 56 0 56 0 56 0 56 0 56 0 28 0" fill="none" stroke="#f6f2ea" stroke-width="3.5"/><ellipse cx="80" cy="48" rx="14" ry="8" fill="#f6f2ea" stroke="#3a2416" stroke-width="2"/><ellipse cx="220" cy="40" rx="10" ry="6" fill="#e8735a" stroke="#3a2416" stroke-width="2"/><ellipse cx="330" cy="52" rx="16" ry="8" fill="#f6f2ea" stroke="#3a2416" stroke-width="2"/>`,
    ),
  },
  gebirge: {
    clouds: svg(86, "gebirge", `<rect width="420" height="86" fill="#6fb3e0"/><path d="M0 30c28-10 40-10 56 0" fill="none" stroke="#f6f2ea" stroke-width="4"/><path d="M180 24c30-12 46-12 64 0" fill="none" stroke="#f6f2ea" stroke-width="4"/><g fill="#f6f2ea" stroke="#3a2416" stroke-width="3"><ellipse cx="320" cy="40" rx="36" ry="14"/><ellipse cx="346" cy="32" rx="18" ry="12"/></g>`),
    hillBack: svg(168, "gebirge", `<rect width="420" height="168" fill="#9ecff0"/><path data-seat="1" d="M0 168 70 48 150 168 210 36 310 168 360 60 420 168Z" fill="#a9a39a" stroke="#3a2416" stroke-width="4"/><path d="M54 72 70 48 86 72Z" fill="#f6f2ea"/><path d="M190 64 210 36 230 64Z" fill="#f6f2ea"/><path d="M346 84 360 60 374 84Z" fill="#f6f2ea"/>`),
    hillFront: svg(116, "gebirge", `<path data-seat="1" d="M0 116 80 40 160 116 230 28 330 116 380 52 420 116Z" fill="#8e8880" stroke="#3a2416" stroke-width="4"/><path d="M62 62 80 40 98 62Z" fill="#f6f2ea"/><path d="M208 56 230 28 252 56Z" fill="#f6f2ea"/><path d="M230 32 252 26 230 48Z" fill="#d9a441" stroke="#3a2416" stroke-width="2"/>`),
    trees: svg(150, "gebirge", `<rect data-seat="1" x="168" y="36" width="10" height="114" fill="#8a5a36" stroke="#3a2416" stroke-width="3"/><path d="M173 48 198 40 173 64Z" fill="#d9a441" stroke="#3a2416" stroke-width="3"/><path d="M90 150 118 70 146 150Z" fill="#7aa35a" stroke="#3a2416" stroke-width="3"/><path d="M104 150 118 96 132 150Z" fill="#3d7a40"/><rect x="112" y="120" width="12" height="30" fill="#8a5a36" stroke="#3a2416" stroke-width="3"/><path d="M300 150 332 64 364 150Z" fill="#6a8a48" stroke="#3a2416" stroke-width="3"/><rect x="324" y="112" width="14" height="38" fill="#8a5a36" stroke="#3a2416" stroke-width="3"/>`),
    ground: svg(72, "gebirge", `<rect data-seat="1" width="420" height="72" fill="#a9a39a"/><path d="M0 28H420V72H0Z" fill="#c9b07a"/><path d="M40 72 70 36 100 72Z" fill="#8e8880" stroke="#3a2416" stroke-width="3"/><path d="M250 72 286 30 322 72Z" fill="#8e8880" stroke="#3a2416" stroke-width="3"/><path d="M268 48 286 30 304 48Z" fill="#f6f2ea"/>`),
  },
  moor: {
    clouds: svg(86, "moor", `<rect width="420" height="86" fill="#9bc9bf"/><g fill="#d8efe8" opacity="0.72"><ellipse cx="90" cy="48" rx="68" ry="14"/><ellipse cx="260" cy="36" rx="78" ry="15"/><ellipse cx="358" cy="54" rx="48" ry="12"/></g><circle cx="72" cy="28" r="8" fill="#fff5b2" opacity="0.45"/><circle cx="72" cy="28" r="4.5" fill="#fff5b2" stroke="#3a2416" stroke-width="2"/><circle cx="212" cy="22" r="7" fill="#c7f5a6" opacity="0.45"/><circle cx="212" cy="22" r="4" fill="#fff5b2" stroke="#3a2416" stroke-width="2"/><circle cx="348" cy="34" r="7.5" fill="#fff5b2" opacity="0.45"/><circle cx="348" cy="34" r="4.2" fill="#fff5b2" stroke="#3a2416" stroke-width="2"/>`),
    hillBack: svg(168, "moor", `<path data-seat="1" d="M0 168V94Q62 56 124 90T254 82Q338 52 420 88V168Z" fill="#5a8a78" stroke="#3a2416" stroke-width="3.5"/><path d="M36 90V60M44 92V68M296 86V56M304 88V64" stroke="#3a2416" stroke-width="2.5" stroke-linecap="round"/><ellipse cx="180" cy="108" rx="74" ry="11" fill="#d8efe8" opacity="0.5"/>`),
    hillFront: svg(116, "moor", `<path data-seat="1" d="M0 116V68Q72 34 148 64T296 58Q362 38 420 66V116Z" fill="#477640" stroke="#3a2416" stroke-width="3.5"/><path d="M58 70V40M68 70V46M336 68V38M346 68V44" stroke="#3a2416" stroke-width="2.5" stroke-linecap="round"/><rect x="55" y="34" width="6" height="14" rx="3" fill="#5e432c" stroke="#3a2416" stroke-width="2"/><rect x="65" y="40" width="6" height="12" rx="3" fill="#5e432c" stroke="#3a2416" stroke-width="2"/><rect x="333" y="32" width="6" height="14" rx="3" fill="#5e432c" stroke="#3a2416" stroke-width="2"/><rect x="343" y="38" width="6" height="12" rx="3" fill="#5e432c" stroke="#3a2416" stroke-width="2"/>`),
    trees: svg(150, "moor", `<path data-seat="1" d="M78 150V76Q78 52 60 44L74 38Q88 44 94 76V150Z" fill="#6b482c" stroke="#3a2416" stroke-width="3"/><ellipse cx="86" cy="52" rx="44" ry="26" fill="#4f8442" stroke="#3a2416" stroke-width="3"/><path d="M54 58V96M66 64V104M106 64V102M118 58V94" stroke="#375e30" stroke-width="3" stroke-linecap="round"/><path data-seat="1" d="M294 150V88Q294 68 280 62L292 56Q304 62 308 88V150Z" fill="#6b482c" stroke="#3a2416" stroke-width="3"/><ellipse cx="300" cy="68" rx="34" ry="22" fill="#4f8442" stroke="#3a2416" stroke-width="3"/><path d="M276 74V104M288 78V110M314 78V108M326 72V102" stroke="#375e30" stroke-width="2.5" stroke-linecap="round"/><path d="M188 150V114M198 150V120" stroke="#3a2416" stroke-width="2.5" stroke-linecap="round"/><rect x="185" y="106" width="6" height="12" rx="3" fill="#5e432c" stroke="#3a2416" stroke-width="1.8"/><rect x="195" y="112" width="6" height="11" rx="3" fill="#5e432c" stroke="#3a2416" stroke-width="1.8"/><circle cx="154" cy="48" r="5" fill="#fff5b2" stroke="#3a2416" stroke-width="2"/>`),
    ground: svg(72, "moor", `<rect data-seat="1" width="420" height="72" fill="#4f8442"/><path d="M0 30H420V72H0Z" fill="#6e4d32"/><ellipse cx="78" cy="52" rx="22" ry="8" fill="#5cb568" stroke="#3a2416" stroke-width="2.5"/><ellipse cx="74" cy="50" rx="10" ry="3.5" fill="#c7f5a6"/><circle cx="88" cy="46" r="3" fill="#c7f5a6" stroke="#3a2416" stroke-width="1.6"/><ellipse cx="236" cy="46" rx="18" ry="6.5" fill="#5cb568" stroke="#3a2416" stroke-width="2.5"/><circle cx="232" cy="44" r="2.8" fill="#c7f5a6" stroke="#3a2416" stroke-width="1.5"/><ellipse cx="352" cy="54" rx="24" ry="8.5" fill="#5cb568" stroke="#3a2416" stroke-width="2.5"/><ellipse cx="348" cy="52" rx="11" ry="3.5" fill="#c7f5a6"/><path d="M148 38Q154 28 160 38Z" fill="#a7eb5a" stroke="#3a2416" stroke-width="2"/><rect x="152" y="38" width="4" height="7" fill="#e9dfc4" stroke="#3a2416" stroke-width="1.5"/>`),
  },
  vulkan: {
    clouds: svg(86, "vulkan", `<rect width="420" height="86" fill="#f4b886"/><circle cx="344" cy="34" r="20" fill="#ffd9a0" opacity="0.5"/><circle cx="344" cy="34" r="13" fill="#ffb833" stroke="#3a2416" stroke-width="2.5"/><g fill="#e6d4cb" stroke="#3a2416" stroke-width="2.8"><ellipse cx="86" cy="36" rx="34" ry="12"/><ellipse cx="110" cy="28" rx="18" ry="10"/><ellipse cx="240" cy="46" rx="36" ry="12"/><ellipse cx="264" cy="38" rx="18" ry="10"/></g><circle cx="156" cy="22" r="4" fill="#ffb833" stroke="#3a2416" stroke-width="1.8"/><circle cx="172" cy="14" r="3" fill="#ff7b29" stroke="#3a2416" stroke-width="1.6"/>`),
    hillBack: svg(168, "vulkan", `<path data-seat="1" d="M0 168 58 64 118 168 178 28 214 28 280 168 342 54 420 168Z" fill="#6b616e" stroke="#3a2416" stroke-width="3.5" stroke-linejoin="round"/><path d="M178 28 Q196 36 214 28 L224 52 L212 46 L204 82 L192 50 L182 58 L170 46 Z" fill="#ff7b29" stroke="#3a2416" stroke-width="2.5" stroke-linejoin="round"/><ellipse cx="188" cy="16" rx="14" ry="7" fill="#d9c6bc" stroke="#3a2416" stroke-width="2"/><ellipse cx="204" cy="9" rx="18" ry="8" fill="#e6d4cb" stroke="#3a2416" stroke-width="2"/>`),
    hillFront: svg(116, "vulkan", `<path data-seat="1" d="M0 116V68L54 40 112 72 168 48 228 76 296 38 358 72 420 68V116Z" fill="#564e59" stroke="#3a2416" stroke-width="3.5" stroke-linejoin="round"/><path d="M296 38 308 58 298 62 290 88 284 60 278 52 Z" fill="#ffb833" stroke="#3a2416" stroke-width="2.2" stroke-linejoin="round"/><path d="M40 116Q68 88 94 116Z" fill="#827584" stroke="#3a2416" stroke-width="2.5"/>`),
    trees: svg(150, "vulkan", `<rect data-seat="1" x="68" y="102" width="16" height="48" rx="3" fill="#4a444d" stroke="#3a2416" stroke-width="3"/><polygon points="76,46 50,108 102,108" fill="#564e59" stroke="#3a2416" stroke-width="3"/><path d="M76 48 64 78 75 74 72 98 84 70 76 72 Z" fill="#ffb833"/><path d="M292 150V116H342V150Z" fill="#4a444d" stroke="#3a2416" stroke-width="3"/><rect data-seat="1" x="284" y="110" width="66" height="12" rx="4" fill="#6b616e" stroke="#3a2416" stroke-width="3"/><ellipse cx="316" cy="108" rx="16" ry="6" fill="#ff7b29" stroke="#3a2416" stroke-width="2"/><circle cx="312" cy="94" r="4" fill="#ffb833" stroke="#3a2416" stroke-width="1.8"/><circle cx="324" cy="84" r="3.2" fill="#ffe066" stroke="#3a2416" stroke-width="1.6"/>`),
    ground: svg(72, "vulkan", `<rect data-seat="1" width="420" height="72" fill="#564e59"/><path d="M0 28H420V72H0Z" fill="#3f3942"/><path d="M0 32Q52.5 23 105 32T210 32T315 32T420 32" fill="none" stroke="#ff7b29" stroke-width="4" stroke-linecap="butt"/><path d="M18 32Q56 26 92 34" fill="none" stroke="#ffb833" stroke-width="2" stroke-linecap="round"/><ellipse cx="86" cy="52" rx="16" ry="7" fill="#6b616e" stroke="#3a2416" stroke-width="2"/><ellipse cx="238" cy="48" rx="18" ry="6.5" fill="#ff7b29" stroke="#3a2416" stroke-width="2"/><ellipse cx="238" cy="47" rx="9" ry="3" fill="#ffb833"/><ellipse cx="352" cy="54" rx="14" ry="6" fill="#6b616e" stroke="#3a2416" stroke-width="2"/>`),
  },
  wiese: {
    clouds: svg(86, "wiese", `<g fill="#fffef8" stroke="#2a2118" stroke-width="3"><ellipse cx="62" cy="46" rx="34" ry="16"/><ellipse cx="86" cy="38" rx="22" ry="14"/><ellipse cx="42" cy="40" rx="18" ry="12"/><ellipse cx="210" cy="32" rx="40" ry="16"/><ellipse cx="242" cy="26" rx="22" ry="13"/><ellipse cx="186" cy="28" rx="18" ry="12"/><ellipse cx="340" cy="50" rx="32" ry="14"/><ellipse cx="364" cy="42" rx="18" ry="12"/><ellipse cx="318" cy="44" rx="16" ry="11"/></g>`),
    hillBack: svg(168, "wiese", `<path d="M0 168V78C30 78 55 8 108 8C162 8 178 92 230 86C282 80 308 28 358 26C392 25 408 78 420 78V168Z" fill="#b7dc8c"/><path data-seat="1" d="M0 78C30 78 55 8 108 8C162 8 178 92 230 86C282 80 308 28 358 26C392 25 408 78 420 78V168H0Z" fill="none"/>`),
    hillFront: svg(116, "wiese", `<path d="M0 116V72C48 72 70 22 130 24C190 26 210 84 270 74C320 66 350 36 420 72V116Z" fill="#5f9a42"/><path data-seat="1" d="M0 72C48 72 70 22 130 24C190 26 210 84 270 74C320 66 350 36 420 72V116H0Z" fill="none"/>`),
    trees: svg(150, "wiese", `<g stroke="#2a2118" stroke-width="3"><rect data-seat="1" x="168" y="78" width="16" height="72" rx="3" fill="#8a5a32"/><circle cx="176" cy="70" r="26" fill="#3d8a3c"/><circle cx="158" cy="82" r="16" fill="#4e9a46"/><circle cx="196" cy="80" r="16" fill="#2f7a34"/><rect x="318" y="86" width="14" height="64" rx="3" fill="#8a5a32"/><circle cx="325" cy="78" r="22" fill="#3d8a3c"/><circle cx="310" cy="88" r="14" fill="#4e9a46"/><circle cx="342" cy="86" r="13" fill="#2f7a34"/></g>`),
    ground: svg(72, "wiese", `<rect data-seat="1" width="420" height="72" fill="#7eb85a"/><path d="M0 28H420V72H0Z" fill="#d7b276"/><ellipse cx="48" cy="48" rx="9" ry="5" fill="#c4a15a" stroke="#2a2118" stroke-width="2"/><ellipse cx="186" cy="56" rx="11" ry="6" fill="#e6c98a" stroke="#2a2118" stroke-width="2"/><ellipse cx="310" cy="44" rx="8" ry="4" fill="#c4a15a" stroke="#2a2118" stroke-width="2"/>`),
  },
  winter: {
    clouds: svg(86, "winter", `<rect width="420" height="86" fill="#1d3557"/><circle cx="72" cy="24" r="14" fill="#fff5b8" stroke="#3a2416" stroke-width="2.5"/><circle cx="78" cy="20" r="11" fill="#1d3557"/><circle cx="152" cy="18" r="2.5" fill="#fff5b8"/><circle cx="220" cy="30" r="2" fill="#fff5b8"/><circle cx="290" cy="16" r="3" fill="#fff5b8"/><circle cx="370" cy="26" r="2.2" fill="#fff5b8"/><g fill="#d8ecff" stroke="#3a2416" stroke-width="2.5"><ellipse cx="265" cy="46" rx="34" ry="12"/><ellipse cx="290" cy="39" rx="18" ry="10"/></g>`),
    hillBack: svg(168, "winter", `<rect width="420" height="168" fill="#2a4a73"/><path data-seat="1" d="M0 168 68 56 146 168 214 44 304 168 362 66 420 168Z" fill="#5278a8" stroke="#3a2416" stroke-width="3.5"/><path d="M52 82 68 56 84 82 68 74Z" fill="#f5fbff"/><path d="M196 70 214 44 232 70 214 62Z" fill="#f5fbff"/><path d="M346 92 362 66 378 92 362 84Z" fill="#f5fbff"/>`),
    hillFront: svg(116, "winter", `<path data-seat="1" d="M0 116V68Q70 28 148 64T296 58Q360 36 420 66V116Z" fill="#dceefb" stroke="#3a2416" stroke-width="3.5"/><path d="M40 116 58 72 76 116Z" fill="#2d5a43" stroke="#3a2416" stroke-width="2.5"/><path d="M322 116 344 64 366 116Z" fill="#2d5a43" stroke="#3a2416" stroke-width="2.5"/>`),
    trees: svg(150, "winter", `<g stroke="#3a2416" stroke-width="3"><rect data-seat="1" x="88" y="114" width="14" height="36" fill="#784e2f"/><polygon points="95,24 58,92 132,92" fill="#255c3e"/><polygon points="95,48 50,122 140,122" fill="#2f6f4c"/><path d="M84 44 Q95 50 106 44 L95 24 Z" fill="#f5fbff" stroke="none"/><rect x="294" y="118" width="14" height="32" fill="#784e2f"/><polygon points="301,36 268,98 334,98" fill="#255c3e"/><polygon points="301,60 262,126 340,126" fill="#2f6f4c"/><path d="M290 56 Q301 62 312 56 L301 36 Z" fill="#f5fbff" stroke="none"/></g><path d="M68 84 Q95 96 122 84 M58 112 Q95 126 132 112" fill="none" stroke="#ffd859" stroke-width="2.5"/><circle cx="76" cy="88" r="3.5" fill="#e64545"/><circle cx="95" cy="91" r="3.5" fill="#ffd859"/><circle cx="114" cy="88" r="3.5" fill="#e64545"/><circle cx="80" cy="118" r="3.5" fill="#ffd859"/><circle cx="110" cy="118" r="3.5" fill="#e64545"/><circle cx="301" cy="88" r="3.5" fill="#ffd859"/><circle cx="286" cy="116" r="3.5" fill="#e64545"/><circle cx="316" cy="116" r="3.5" fill="#ffd859"/>`),
    ground: svg(72, "winter", `<rect data-seat="1" width="420" height="72" fill="#f4fbff"/><path d="M0 30H420V72H0Z" fill="#dceefb"/><ellipse cx="64" cy="48" rx="14" ry="6" fill="#b7d4ec" stroke="#3a2416" stroke-width="2"/><ellipse cx="218" cy="54" rx="11" ry="5" fill="#f5b841" stroke="#3a2416" stroke-width="2"/><ellipse cx="348" cy="46" rx="13" ry="5.5" fill="#d94e4e" stroke="#3a2416" stroke-width="2"/>`),
  },
};

function svg(height: number, theme: SceneTheme, body: string): string {
  return `<svg viewBox="0 0 420 ${height}" data-theme="${theme}" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="none">${body}</svg>`;
}
