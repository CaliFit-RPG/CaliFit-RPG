/** Flache Comic-Lichtung. Drei Ebenen, unten eine gerissene Holzkante. */
export function szene(): string {
  return `<svg class="stage-scene" viewBox="0 0 412 520" preserveAspectRatio="xMidYMax meet" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
<rect width="412" height="520" fill="#d7e4e0"/>
<g fill="#f6f3ec" stroke="#3a2416" stroke-width="2" stroke-linejoin="round">
<path d="M248,118 q10,-26 36,-16 q14,-20 38,-4 q24,-4 26,18 q18,6 6,20 h-104 q-16,-8 -2,-18z"/>
<path d="M36,156 q8,-18 28,-10 q12,-14 28,0 q16,0 14,14 h-66 q-10,-2 -4,-4z"/>
</g>
<g fill="#e7eee2" stroke="#3a2416" stroke-width="2" stroke-linejoin="round">
<path d="M0,230 Q70,150 150,190 Q240,130 330,180 Q380,150 412,176 V250 H0Z"/>
<path d="M0,248 Q90,210 190,236 Q290,200 412,228 V280 H0Z"/>
</g>
<g stroke="#3a2416" stroke-width="3" stroke-linejoin="round">
<path d="M30,360 Q10,250 80,240 Q130,190 170,250 Q200,220 220,300 Q180,340 120,350 Q60,370 30,360Z" fill="#c5d4b8"/>
<path d="M150,370 Q140,260 210,250 Q270,190 320,260 Q360,230 370,320 Q330,360 250,365 Q190,380 150,370Z" fill="#b9cbae"/>
<path d="M250,355 Q270,270 340,280 Q400,240 430,310 Q400,360 340,355 Q290,370 250,355Z" fill="#aec4a4"/>
<path d="M70,300 Q100,270 130,286 M300,300 Q340,268 380,286" stroke="#a3b496" stroke-width="4" fill="none" stroke-linecap="round"/>
</g>
<g stroke="#3a2416" stroke-width="4" stroke-linejoin="round">
<path d="M14,400 L22,-30 Q32,-58 48,-24 L58,400Z" fill="#d2bea6"/>
<path d="M352,400 L360,-48 Q374,-78 392,-36 L404,400Z" fill="#dec8ae"/>
<path d="M-36,70 Q-24,-50 70,-10 Q150,20 160,110 Q120,160 40,150 Q-16,160 -36,70Z" fill="#b5c9a8"/>
<path d="M268,86 Q252,-36 340,-8 Q440,-24 456,78 Q430,168 348,156 Q286,168 268,86Z" fill="#a8bf9a"/>
</g>
<path d="M0,392 Q100,370 206,380 Q310,392 412,368 V520 H0Z" fill="#f3e7d2" stroke="#3a2416" stroke-width="4" stroke-linejoin="round"/>
<path d="M0,396 Q100,374 206,384 Q310,396 412,372" stroke="#c5d4b4" stroke-width="10" fill="none" stroke-linecap="round"/>
<g fill="#e7decc"><ellipse cx="90" cy="436" rx="26" ry="5"/><ellipse cx="300" cy="448" rx="34" ry="6"/><ellipse cx="190" cy="456" rx="20" ry="4"/></g>
<path d="M0,486 Q14,498 30,476 Q48,458 66,498 Q82,512 104,478 Q124,462 146,494 Q164,510 188,472 Q210,454 232,490 Q252,508 276,474 Q298,514 322,480 Q342,462 364,496 Q384,512 412,478 L412,520 L0,520Z" fill="#5c3a24" stroke="#3a2416" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/>
<path d="M48,500 L52,518 M124,502 L120,518 M210,498 L214,518 M300,504 L296,518 M372,500 L376,518" stroke="#f0e2c8" stroke-width="5" fill="none" stroke-linecap="round"/>
</svg>`;
}

/** Winterwacht-Kulisse für den Helden im identischen Bilderbuch-Strichstil. */
export function szeneWinter(): string {
  return `<svg class="stage-scene stage-scene-winter" data-winter="1" viewBox="0 0 412 520" preserveAspectRatio="xMidYMax meet" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
<defs>
  <linearGradient id="winter-sky" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0%" stop-color="#1d3557"/>
    <stop offset="56%" stop-color="#4875a3"/>
    <stop offset="100%" stop-color="#b8d6ee"/>
  </linearGradient>
</defs>
<rect width="412" height="520" fill="url(#winter-sky)"/>
<g fill="#fff8d6">
  <circle cx="58" cy="68" r="2.2"/><circle cx="118" cy="48" r="1.8"/><circle cx="172" cy="78" r="2"/>
  <circle cx="230" cy="44" r="2.4"/><circle cx="294" cy="62" r="1.8"/><circle cx="364" cy="46" r="2.1"/>
  <path d="M336 62 A18 18 0 1 0 356 84 A14 14 0 1 1 336 62 Z" stroke="#3a2416" stroke-width="2" stroke-linejoin="round"/>
</g>
<g fill="#eef6fd" stroke="#3a2416" stroke-width="2" stroke-linejoin="round" opacity="0.92">
  <path d="M238,128 q10,-22 32,-14 q12,-16 34,-2 q22,-4 24,16 q14,5 4,16 h-92 q-14,-6 -2,-16z"/>
  <path d="M40,152 q8,-16 26,-9 q12,-12 26,0 q14,0 12,12 h-60 q-8,-2 -4,-3z"/>
</g>
<g fill="#dcebfb" stroke="#3a2416" stroke-width="2" stroke-linejoin="round">
  <path d="M0,236 Q78,154 156,192 Q242,136 334,186 Q380,158 412,182 V264 H0Z"/>
  <path d="M0,256 Q96,216 196,242 Q294,208 412,234 V290 H0Z" fill="#e9f4fe"/>
</g>
<g stroke="#3a2416" stroke-width="3" stroke-linejoin="round">
  <polygon points="74,218 32,338 116,338" fill="#215338"/>
  <polygon points="74,218 54,264 94,264" fill="#f3f9ff"/>
  <polygon points="136,242 98,354 174,354" fill="#2b6947"/>
  <polygon points="136,242 118,284 154,284" fill="#f3f9ff"/>
  <polygon points="274,238 234,354 314,354" fill="#2b6947"/>
  <polygon points="274,238 256,282 292,282" fill="#f3f9ff"/>
  <polygon points="342,216 298,342 386,342" fill="#215338"/>
  <polygon points="342,216 322,262 362,262" fill="#f3f9ff"/>
</g>
<g stroke="#3a2416" stroke-width="4" stroke-linejoin="round">
  <path d="M12,402 L20,-30 Q32,-58 48,-24 L56,402Z" fill="#825b3e"/>
  <path d="M354,402 L362,-48 Q376,-78 394,-36 L404,402Z" fill="#8e6547"/>
  <path d="M-34,76 Q-20,-42 74,-8 Q146,20 154,104 Q114,152 38,142 Q-14,152 -34,76Z" fill="#275c3f"/>
  <path d="M268,88 Q254,-34 342,-6 Q438,-22 454,78 Q428,162 346,150 Q284,162 268,88Z" fill="#225238"/>
  <path d="M-18,38 Q22,8 84,26 Q128,42 146,84 Q96,68 48,74 Q8,68 -18,38Z" fill="#f4faff" stroke-width="3"/>
  <path d="M274,48 Q318,12 382,28 Q422,38 438,76 Q388,64 338,70 Q296,64 274,48Z" fill="#f4faff" stroke-width="3"/>
</g>
<g>
  <rect x="64" y="294" width="10" height="92" rx="3" fill="#6f482b" stroke="#3a2416" stroke-width="3"/>
  <path d="M68 302 H92" stroke="#3a2416" stroke-width="4" stroke-linecap="round"/>
  <circle cx="88" cy="318" r="24" fill="#ffe066" opacity="0.28"/>
  <polygon points="80,306 96,306 93,326 83,326" fill="#ffe47a" stroke="#3a2416" stroke-width="2.5" stroke-linejoin="round"/>
  <polygon points="77,306 88,298 99,306" fill="#3a2416"/>
</g>
<path d="M0,392 Q100,370 206,380 Q310,392 412,368 V520 H0Z" fill="#f1f7fd" stroke="#3a2416" stroke-width="4" stroke-linejoin="round"/>
<path d="M0,398 Q100,376 206,386 Q310,398 412,374" stroke="#cfe3f5" stroke-width="10" fill="none" stroke-linecap="round"/>
<g fill="#dbeaf7"><ellipse cx="94" cy="436" rx="28" ry="5"/><ellipse cx="302" cy="448" rx="34" ry="6"/><ellipse cx="192" cy="458" rx="22" ry="4"/></g>
<path d="M0,486 Q14,498 30,476 Q48,458 66,498 Q82,512 104,478 Q124,462 146,494 Q164,510 188,472 Q210,454 232,490 Q252,508 276,474 Q298,514 322,480 Q342,462 364,496 Q384,512 412,478 L412,520 L0,520Z" fill="#5c3a24" stroke="#3a2416" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/>
<path d="M48,500 L52,518 M124,502 L120,518 M210,498 L214,518 M300,504 L296,518 M372,500 L376,518" stroke="#f0e2c8" stroke-width="5" fill="none" stroke-linecap="round"/>
</svg>`;
}
