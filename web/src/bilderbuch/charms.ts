import type { CharmId } from "../engine";

const CHARM_ART: Record<CharmId, string> = {
  kleeblatt: `<svg viewBox="0 0 64 64" width="64" height="64" aria-hidden="true">
    <circle cx="32" cy="30" r="24" fill="#fff7d6" opacity="0.55"/>
    <path d="M32 34 C32 45 29 53 24 58" fill="none" stroke="#2d7a3e" stroke-width="5" stroke-linecap="round"/>
    <path d="M32 34 C32 45 29 53 24 58" fill="none" stroke="#3a2416" stroke-width="2" stroke-linecap="round"/>
    <path d="M32 30 C21 29 12 20 18 12 C23 6 31 15 32 25 C33 15 41 6 46 12 C52 20 43 29 32 30 Z" fill="#46c25b" stroke="#3a2416" stroke-width="3.2" stroke-linejoin="round"/>
    <circle cx="23" cy="19" r="9.5" fill="#4cd164" stroke="#3a2416" stroke-width="3.2"/>
    <circle cx="41" cy="19" r="9.5" fill="#3eb853" stroke="#3a2416" stroke-width="3.2"/>
    <circle cx="22" cy="36" r="9.5" fill="#3eb853" stroke="#3a2416" stroke-width="3.2"/>
    <circle cx="42" cy="36" r="9.5" fill="#4cd164" stroke="#3a2416" stroke-width="3.2"/>
    <path d="M23 19 L32 29 L41 19 M22 36 L32 29 L42 36" fill="none" stroke="#277c37" stroke-width="2.2" stroke-linecap="round"/>
    <circle cx="32" cy="29" r="3.6" fill="#ffd859" stroke="#3a2416" stroke-width="2"/>
    <ellipse cx="20" cy="16" rx="3" ry="1.8" transform="rotate(-30 20 16)" fill="#bdf7c4" opacity="0.9"/>
    <path d="M51 10 L53 14 L57 16 L53 18 L51 22 L49 18 L45 16 L49 14 Z" fill="#ffe066" stroke="#3a2416" stroke-width="1.4"/>
  </svg>`,

  rakete: `<svg viewBox="0 0 64 64" width="64" height="64" aria-hidden="true">
    <circle cx="32" cy="32" r="24" fill="#ffe7c7" opacity="0.48"/>
    <path d="M24 44 L17 57 L29 51 Z" fill="#ff9f1c" stroke="#3a2416" stroke-width="2.6" stroke-linejoin="round"/>
    <path d="M31 46 L35 59 L40 47 Z" fill="#ffd859" stroke="#3a2416" stroke-width="2.4" stroke-linejoin="round"/>
    <path d="M20 34 L12 40 L18 46 L26 42 Z" fill="#3c8ce7" stroke="#3a2416" stroke-width="2.8" stroke-linejoin="round"/>
    <path d="M39 45 L45 53 L50 46 L43 38 Z" fill="#3c8ce7" stroke="#3a2416" stroke-width="2.8" stroke-linejoin="round"/>
    <path d="M48 14 C36 14 25 23 20 37 L28 45 C42 40 51 29 48 14 Z" fill="#ff5a67" stroke="#3a2416" stroke-width="3.2" stroke-linejoin="round"/>
    <path d="M48 14 C41 14 35 17 31 22 L43 34 C48 28 49 21 48 14 Z" fill="#ffd859" stroke="#3a2416" stroke-width="2.8" stroke-linejoin="round"/>
    <circle cx="35" cy="30" r="5.5" fill="#9de3ff" stroke="#3a2416" stroke-width="2.8"/>
    <circle cx="33.5" cy="28.5" r="1.8" fill="#ffffff"/>
    <path d="M13 15 L15 19 L19 21 L15 23 L13 27 L11 23 L7 21 L11 19 Z" fill="#ffe066" stroke="#3a2416" stroke-width="1.4"/>
    <circle cx="52" cy="32" r="2.2" fill="#ffe066"/>
  </svg>`,

  krone: `<svg viewBox="0 0 64 64" width="64" height="64" aria-hidden="true">
    <circle cx="32" cy="34" r="23" fill="#fff3bd" opacity="0.65"/>
    <path d="M12 45 L10 22 L23 32 L32 14 L41 32 L54 22 L52 45 Z" fill="#ffcf40" stroke="#3a2416" stroke-width="3.2" stroke-linejoin="round"/>
    <rect x="11" y="42" width="42" height="9" rx="4" fill="#f0a818" stroke="#3a2416" stroke-width="3"/>
    <circle cx="10" cy="20" r="3.4" fill="#ffe985" stroke="#3a2416" stroke-width="2.2"/>
    <circle cx="32" cy="12" r="4" fill="#ffe985" stroke="#3a2416" stroke-width="2.2"/>
    <circle cx="54" cy="20" r="3.4" fill="#ffe985" stroke="#3a2416" stroke-width="2.2"/>
    <circle cx="32" cy="34" r="4.2" fill="#e64545" stroke="#3a2416" stroke-width="2.2"/>
    <circle cx="20" cy="46.5" r="2.5" fill="#3fa7f5" stroke="#3a2416" stroke-width="1.6"/>
    <circle cx="32" cy="46.5" r="2.5" fill="#46c25b" stroke="#3a2416" stroke-width="1.6"/>
    <circle cx="44" cy="46.5" r="2.5" fill="#3fa7f5" stroke="#3a2416" stroke-width="1.6"/>
    <path d="M27 25 L31 20" stroke="#fff9d6" stroke-width="2.2" stroke-linecap="round"/>
  </svg>`,

  schildkroete: `<svg viewBox="0 0 64 64" width="64" height="64" aria-hidden="true">
    <circle cx="32" cy="34" r="23" fill="#dff8e8" opacity="0.65"/>
    <ellipse cx="14" cy="41" rx="4.5" ry="3.2" fill="#70c96d" stroke="#3a2416" stroke-width="2.6"/>
    <ellipse cx="22" cy="48" rx="5.5" ry="4.5" fill="#63bc60" stroke="#3a2416" stroke-width="2.8"/>
    <ellipse cx="41" cy="48" rx="5.5" ry="4.5" fill="#63bc60" stroke="#3a2416" stroke-width="2.8"/>
    <path d="M46 33 C54 31 58 35 56 41 C54 46 47 46 43 42 Z" fill="#74d171" stroke="#3a2416" stroke-width="2.8" stroke-linejoin="round"/>
    <circle cx="52" cy="36.5" r="1.9" fill="#3a2416"/>
    <circle cx="52.6" cy="36" r="0.7" fill="#ffffff"/>
    <path d="M14 40 C14 23 24 16 33 16 C43 16 49 25 49 40 Z" fill="#3a9e52" stroke="#3a2416" stroke-width="3.2" stroke-linejoin="round"/>
    <polygon points="32,20 39,26 37,35 27,35 25,26" fill="#ffd859" stroke="#3a2416" stroke-width="2.2" stroke-linejoin="round"/>
    <path d="M12 40 L51 40" stroke="#e9bd44" stroke-width="4.5" stroke-linecap="round"/>
    <path d="M12 40 L51 40" stroke="#3a2416" stroke-width="2.6" stroke-linecap="round"/>
    <circle cx="32" cy="27" r="2.2" fill="#fff7cc"/>
  </svg>`,

  hufeisen: `<svg viewBox="0 0 64 64" width="64" height="64" aria-hidden="true">
    <circle cx="32" cy="32" r="23" fill="#fff4c7" opacity="0.6"/>
    <path d="M18 14 L18 33 C18 45 24 52 32 52 C40 52 46 45 46 33 L46 14" fill="none" stroke="#3a2416" stroke-width="14" stroke-linecap="butt"/>
    <path d="M18 15 L18 33 C18 44 24 51 32 51 C40 51 46 44 46 33 L46 15" fill="none" stroke="#f7be2e" stroke-width="8.5" stroke-linecap="butt"/>
    <path d="M16 17 L16 32 C16 41 21 47 26 49" fill="none" stroke="#fff3a8" stroke-width="2.4" stroke-linecap="round"/>
    <circle cx="17" cy="24" r="1.7" fill="#3a2416"/>
    <circle cx="19" cy="36" r="1.7" fill="#3a2416"/>
    <circle cx="47" cy="24" r="1.7" fill="#3a2416"/>
    <circle cx="45" cy="36" r="1.7" fill="#3a2416"/>
    <path d="M32 10 L34 15 L39 17 L34 19 L32 24 L30 19 L25 17 L30 15 Z" fill="#ffe97a" stroke="#3a2416" stroke-width="1.6"/>
  </svg>`,

  stern: `<svg viewBox="0 0 64 64" width="64" height="64" aria-hidden="true">
    <circle cx="32" cy="33" r="24" fill="#fff5be" opacity="0.72"/>
    <polygon points="32,7 39,23 56,24 43,35 47,53 32,43 17,53 21,35 8,24 25,23" fill="#ffd84d" stroke="#3a2416" stroke-width="3.2" stroke-linejoin="round"/>
    <polygon points="32,16 36,26 46,27 38,34 40,44 32,38 24,44 26,34 18,27 28,26" fill="#fff29c" opacity="0.85"/>
    <circle cx="27" cy="30" r="2.1" fill="#3a2416"/>
    <circle cx="37" cy="30" r="2.1" fill="#3a2416"/>
    <path d="M28 35 Q32 39 36 35" fill="none" stroke="#3a2416" stroke-width="2.2" stroke-linecap="round"/>
    <circle cx="12" cy="14" r="2.3" fill="#ffe878"/>
    <circle cx="52" cy="14" r="2" fill="#ffe878"/>
    <circle cx="52" cy="51" r="2.2" fill="#ffe878"/>
  </svg>`,
};

export function charmSvg(charmId: CharmId): string {
  return CHARM_ART[charmId];
}

export function charmSilhouetteSvg(charmId: CharmId): string {
  return `<svg viewBox="0 0 64 64" width="64" height="64" aria-hidden="true" data-silhouette="${charmId}">
    <circle cx="32" cy="32" r="22" fill="#e6dcc6" stroke="#b8a88d" stroke-width="2.5" stroke-dasharray="4 4"/>
    <text x="32" y="40" text-anchor="middle" font-size="24" font-weight="900" fill="#5d4d37">?</text>
  </svg>`;
}
