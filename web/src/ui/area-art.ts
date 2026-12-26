/** Gebietskarten 160×96. Selbst gezeichnet, keine fremden Bilder. */

export type AreaArtKind = "wiese" | "wald" | "huegel" | "kueste" | "gebirge" | "moor" | "vulkan";

export function areaArt(kind: AreaArtKind): string {
  if (kind === "wald") {
    return waldCard;
  }
  if (kind === "kueste") {
    return kuesteCard;
  }
  if (kind === "gebirge") {
    return gebirgeCard;
  }
  if (kind === "moor") {
    return moorCard;
  }
  if (kind === "vulkan") {
    return vulkanCard;
  }
  if (kind === "huegel") {
    return huegelCard;
  }
  return wieseCard;
}

const waldCard = `<svg viewBox="0 0 160 96" data-theme="wald" xmlns="http://www.w3.org/2000/svg"><rect width="160" height="96" fill="#d7e7c4"/><path d="M78 0h16L88 78h-8Z" fill="#fff4c4"/><path data-seat="1" d="M0 78H160V96H0Z" fill="#1d4d34"/><path d="M16 96 34 42 52 96Z" fill="#2f6a38" stroke="#3a2416" stroke-width="3"/><rect x="30" y="74" width="8" height="22" fill="#8a5a36" stroke="#3a2416" stroke-width="3"/><path d="M56 96 84 22 112 96Z" fill="#7aa35a" stroke="#3a2416" stroke-width="3"/><rect x="78" y="64" width="12" height="32" fill="#8a5a36" stroke="#3a2416" stroke-width="3"/><path d="M114 96 132 48 150 96Z" fill="#3d7a40" stroke="#3a2416" stroke-width="3"/><circle cx="128" cy="58" r="6" fill="#d4693a" stroke="#3a2416" stroke-width="2"/></svg>`;

const kuesteCard = `<svg viewBox="0 0 160 96" data-theme="kueste" xmlns="http://www.w3.org/2000/svg"><rect width="160" height="96" fill="#d7f3fb"/><path d="M0 44H160V70H0Z" fill="#4fb3b0"/><path d="M0 58q20-8 40 0t40 0 40 0 40 0" fill="none" stroke="#f6f2ea" stroke-width="3"/><path data-seat="1" d="M0 68H160V96H0Z" fill="#e9d49a"/><rect x="116" y="34" width="4" height="34" fill="#8a5a36" stroke="#3a2416" stroke-width="2"/><path d="M108 68 118 36 128 68Z" fill="#f6f2ea" stroke="#3a2416" stroke-width="3"/><path d="M114 68 118 46 122 68Z" fill="#e8735a"/><path d="M22 96 40 72 58 96Z" fill="#c4a15a" stroke="#3a2416" stroke-width="3"/></svg>`;

const gebirgeCard = `<svg viewBox="0 0 160 96" data-theme="gebirge" xmlns="http://www.w3.org/2000/svg"><rect width="160" height="96" fill="#6fb3e0"/><path d="M8 24c16-8 28-8 40 0" fill="none" stroke="#f6f2ea" stroke-width="3"/><path d="M18 96 58 32 98 96Z" fill="#a9a39a" stroke="#3a2416" stroke-width="3"/><path d="M46 50 58 32 70 50Z" fill="#f6f2ea"/><path d="M72 96 114 26 156 96Z" fill="#8e8880" stroke="#3a2416" stroke-width="3"/><path d="M100 46 114 26 128 46Z" fill="#f6f2ea"/><path d="M114 30 132 24 114 42Z" fill="#d9a441" stroke="#3a2416" stroke-width="2"/><path data-seat="1" d="M0 78H160V96H0Z" fill="#c9b07a"/></svg>`;

const moorCard = `<svg viewBox="0 0 160 96" data-theme="moor" xmlns="http://www.w3.org/2000/svg"><rect width="160" height="96" fill="#9bc9bf"/><path d="M0 56Q40 42 84 54T160 48V82H0Z" fill="#5a8a78"/><path data-seat="1" d="M0 72H160V96H0Z" fill="#5e432c"/><path d="M0 68H160V76H0Z" fill="#4b7c40" stroke="#3a2416" stroke-width="2.5"/><path d="M36 96V56Q36 42 26 36" fill="none" stroke="#3a2416" stroke-width="6" stroke-linecap="round"/><path d="M36 96V56Q36 42 26 36" fill="none" stroke="#6b482c" stroke-width="3.5" stroke-linecap="round"/><ellipse cx="38" cy="36" rx="26" ry="16" fill="#4b7c40" stroke="#3a2416" stroke-width="3"/><path d="M18 38V62M26 42V66M50 42V66M58 36V58" stroke="#375e30" stroke-width="2.5" stroke-linecap="round"/><ellipse cx="106" cy="84" rx="22" ry="7" fill="#63b86b" stroke="#3a2416" stroke-width="2.5"/><circle cx="102" cy="82" r="2.8" fill="#c7f5a6" stroke="#3a2416" stroke-width="1.5"/><path d="M132 74V46M142 74V50" stroke="#3a2416" stroke-width="2.5" stroke-linecap="round"/><rect x="130" y="42" width="4" height="10" rx="2" fill="#5e432c" stroke="#3a2416" stroke-width="1.8"/><rect x="140" y="46" width="4" height="9" rx="2" fill="#5e432c" stroke="#3a2416" stroke-width="1.8"/><circle cx="96" cy="28" r="5" fill="#fff4a3" stroke="#3a2416" stroke-width="2"/><circle cx="122" cy="22" r="4" fill="#fff4a3" stroke="#3a2416" stroke-width="2"/></svg>`;

const vulkanCard = `<svg viewBox="0 0 160 96" data-theme="vulkan" xmlns="http://www.w3.org/2000/svg"><rect width="160" height="96" fill="#f4b886"/><ellipse cx="36" cy="22" rx="18" ry="8" fill="#d9c6bc" stroke="#3a2416" stroke-width="2"/><ellipse cx="94" cy="18" rx="22" ry="9" fill="#d9c6bc" stroke="#3a2416" stroke-width="2"/><path d="M44 96 72 28 88 28 118 96Z" fill="#564e59" stroke="#3a2416" stroke-width="3" stroke-linejoin="round"/><path d="M72 28 Q80 34 88 28 L94 44 L86 40 L82 62 L75 44 L69 48 Z" fill="#ff7b29" stroke="#3a2416" stroke-width="2" stroke-linejoin="round"/><path d="M12 96 36 52 60 96Z" fill="#6b616e" stroke="#3a2416" stroke-width="3" stroke-linejoin="round"/><path d="M106 96 132 54 156 96Z" fill="#4a444d" stroke="#3a2416" stroke-width="3" stroke-linejoin="round"/><path data-seat="1" d="M0 78H160V96H0Z" fill="#4a444d"/><path d="M0 78H160" stroke="#3a2416" stroke-width="2.5"/><path d="M22 86 Q56 80 82 88 T140 84" fill="none" stroke="#ffb833" stroke-width="3" stroke-linecap="round"/><circle cx="76" cy="18" r="4" fill="#ffb833" stroke="#3a2416" stroke-width="1.8"/><circle cx="88" cy="12" r="3" fill="#ff7b29" stroke="#3a2416" stroke-width="1.6"/></svg>`;

const huegelCard = `<svg viewBox="0 0 160 96" xmlns="http://www.w3.org/2000/svg"><rect width="160" height="96" fill="#8ec8f0"/><path d="M0 62 Q40 28 80 58 T160 50 V96 H0 Z" fill="#6aaa45" stroke="#245c28" stroke-width="4"/><path d="M0 78 Q50 60 160 74 V96 H0 Z" fill="#dfb15a" stroke="#8a5a20" stroke-width="4"/></svg>`;

const wieseCard = `<svg viewBox="0 0 160 96" data-theme="wiese" xmlns="http://www.w3.org/2000/svg"><rect width="160" height="96" fill="#bfe9ff"/><circle cx="128" cy="24" r="12" fill="#ffd15c" stroke="#c48a12" stroke-width="4"/><path d="M0 64 H160 V96 H0 Z" fill="#7dcc4a" stroke="#245c28" stroke-width="4"/><circle cx="36" cy="58" r="8" fill="#f2f06a" stroke="#245c28" stroke-width="3"/><path d="M36 66 V80" stroke="#245c28" stroke-width="3"/></svg>`;
