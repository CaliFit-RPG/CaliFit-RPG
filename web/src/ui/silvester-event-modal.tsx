import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { EXERCISE_ORDER, type CharmId, type Exercise, type LookChoice, type PersonId } from "../engine";
import { charmSvg } from "../bilderbuch/charms";
import { companionSvg, isFlyingCompanion } from "../bilderbuch/companions";
import { Portrait } from "../bilderbuch/figure";
import { charmById } from "../game/charms";
import type { CompanionId, CompanionStage } from "../game/companions";
import {
  SILVESTER_ROCKET_RUN_SPARKS,
  SILVESTER_SPORT_SPARKS,
  buildRocketSequence,
  evaluateRocketTiming,
  type RocketSpec,
  type RocketTimingHit,
  type SilvesterProgress,
} from "../game/silvester-event";
import type { YearReview } from "../game/year-review";
import { ExerciseIcon } from "./exercise-icon";
import { formatCompact } from "./format";
import { portraitLook } from "./hero-screen-model";
import { Coin } from "./coin-flight";
import { Modal } from "./stil/modal";
import "./silvester-event.css";

type SilvesterTab = "fireworks" | "oracle" | "review";

const STAGE_TITLES = ["Funken sammeln", "Wunderkerzen", "Sternenregen", "Höhenfeuerwerk!"] as const;
const STEP_CHIPS = [
  { stage: 1, label: "1 Funken" },
  { stage: 2, label: "2 Sterne" },
  { stage: 3, label: "3 Finale" },
] as const;

const EX_LABELS: Record<Exercise, string> = {
  PUSHUP: "Liegestütze",
  SQUAT: "Kniebeugen",
  SITUP: "Sit-ups",
  PLANK: "Plank",
  JOG: "Laufen",
};

function pl(n: number, one: string, many: string): string {
  return n === 1 ? one : many;
}

function fmtExTotal(ex: Exercise, amount: number): string {
  const n = Math.round(amount);
  if (ex === "JOG") return `${formatCompact(n)} Min.`;
  if (ex === "PLANK") return `${formatCompact(n)} Sek.`;
  return formatCompact(n);
}

function SilvesterRampSvg(props: { stage: 0 | 1 | 2 | 3; bursting: boolean }) {
  const { stage, bursting } = props;
  return (
    <svg
      class={`silv-ramp-svg${bursting ? " is-bursting" : ""}`}
      viewBox="0 0 240 156"
      role="img"
      aria-label={`Familien-Feuerwerk Stufe ${stage} von 3`}
      data-stage={String(stage)}
    >
      <defs>
        <linearGradient id="silvNightGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#172347" />
          <stop offset="100%" stop-color="#2b3f73" />
        </linearGradient>
      </defs>
      <rect x="4" y="4" width="232" height="148" rx="16" fill="url(#silvNightGrad)" stroke="#3a2416" stroke-width="3.5" />
      <circle cx="32" cy="24" r="2" fill="#fff6b8" />
      <circle cx="64" cy="18" r="1.6" fill="#ffd859" />
      <circle cx="118" cy="20" r="2.1" fill="#fff6b8" />
      <circle cx="176" cy="24" r="1.8" fill="#ffd859" />
      <circle cx="210" cy="34" r="2.2" fill="#fff6b8" />

      {/* Lampion-Kette */}
      <path d="M8 38 Q120 56 232 38" fill="none" stroke="#8c5a2b" stroke-width="2" />
      <circle cx="48" cy="46" r="5" fill="#ff6b6b" stroke="#3a2416" stroke-width="1.8" />
      <circle cx="120" cy="50" r="5.5" fill="#ffd859" stroke="#3a2416" stroke-width="1.8" />
      <circle cx="192" cy="46" r="5" fill="#52b8ff" stroke="#3a2416" stroke-width="1.8" />

      {/* Schneeboden & Abschussrampe */}
      <path d="M6 126 Q120 116 234 126 L234 150 L6 150 Z" fill="#e8f3ff" stroke="#3a2416" stroke-width="2.5" />
      <rect x="64" y="114" width="112" height="14" rx="4" fill="#8f5b34" stroke="#3a2416" stroke-width="2.5" />

      {/* Stufe 1: Wunderkerzen + erste Rakete */}
      {stage >= 1 ? (
        <g>
          <path d="M80 114 L80 94" stroke="#3a2416" stroke-width="3" stroke-linecap="round" />
          <circle cx="80" cy="88" r="7" fill="#ffe066" opacity="0.55" />
          <path d="M80 79 L80 97 M71 88 L89 88 M74 82 L86 94 M86 82 L74 94" stroke="#fff7b8" stroke-width="2.2" stroke-linecap="round" />
          <rect x="148" y="96" width="12" height="18" rx="3" fill="#ff5a79" stroke="#3a2416" stroke-width="2.2" />
          <polygon points="154,84 145,97 163,97" fill="#ffd859" stroke="#3a2416" stroke-width="2.2" stroke-linejoin="round" />
        </g>
      ) : null}

      {/* Stufe 2: Sternenregen */}
      {stage >= 2 ? (
        <g>
          <circle cx="62" cy="60" r="14" fill="#4ea8ff" opacity="0.28" />
          <path d="M62 46 L62 74 M48 60 L76 60 M52 50 L72 70 M72 50 L52 70" stroke="#9ee4ff" stroke-width="2.5" stroke-linecap="round" />
          <rect x="97" y="92" width="13" height="22" rx="3" fill="#4ea8ff" stroke="#3a2416" stroke-width="2.2" />
          <polygon points="103.5,79 94,93 113,93" fill="#fff3b0" stroke="#3a2416" stroke-width="2.2" stroke-linejoin="round" />
        </g>
      ) : null}

      {/* Stufe 3: Großes Höhenfeuerwerk */}
      {stage >= 3 ? (
        <g>
          <circle cx="172" cy="54" r="18" fill="#ffd859" opacity="0.32" />
          <path d="M172 36 L172 72 M154 54 L190 54 M159 41 L185 67 M185 41 L159 67" stroke="#ffd859" stroke-width="2.8" stroke-linecap="round" />
          <circle cx="118" cy="40" r="16" fill="#ff73b9" opacity="0.28" />
          <path d="M118 24 L118 56 M102 40 L134 40 M107 29 L129 51 M129 29 L107 51" stroke="#ffd4ec" stroke-width="2.5" stroke-linecap="round" />
          <rect x="122" y="88" width="16" height="26" rx="4" fill="#ffd859" stroke="#3a2416" stroke-width="2.4" />
          <polygon points="130,72 119,89 141,89" fill="#ff5a79" stroke="#3a2416" stroke-width="2.4" stroke-linejoin="round" />
        </g>
      ) : null}

      {bursting ? (
        <g class="silv-firework-show">
          <circle cx="96" cy="44" r="24" fill="none" stroke="#ffd859" stroke-width="3" stroke-dasharray="4 5" />
          <circle cx="152" cy="52" r="20" fill="none" stroke="#ff73b9" stroke-width="3" stroke-dasharray="3 5" />
        </g>
      ) : null}
    </svg>
  );
}

function SkyRocketSvg(props: { color: string; accent: string; finale: boolean }) {
  return (
    <svg class={`silv-sky-rocket${props.finale ? " is-finale" : ""}`} viewBox="0 0 44 64" width="40" height="58" aria-hidden="true">
      <path d="M16 44 L11 58 L22 50 Z" fill="#ff9f1c" stroke="#3a2416" stroke-width="2.2" stroke-linejoin="round" />
      <path d="M28 44 L33 58 L22 50 Z" fill="#ffd859" stroke="#3a2416" stroke-width="2.2" stroke-linejoin="round" />
      <path d="M22 46 L22 61" stroke="#fff7b8" stroke-width="4" stroke-linecap="round" />
      <path d="M13 30 L7 42 L15 41 Z" fill={props.accent} stroke="#3a2416" stroke-width="2.2" stroke-linejoin="round" />
      <path d="M31 30 L37 42 L29 41 Z" fill={props.accent} stroke="#3a2416" stroke-width="2.2" stroke-linejoin="round" />
      <rect x="14" y="18" width="16" height="26" rx="4" fill={props.color} stroke="#3a2416" stroke-width="2.6" />
      <polygon points="22,4 11,20 33,20" fill={props.accent} stroke="#3a2416" stroke-width="2.6" stroke-linejoin="round" />
      <circle cx="22" cy="29" r="4" fill="#e8f7ff" stroke="#3a2416" stroke-width="2" />
    </svg>
  );
}

function RocketTimingGame(props: {
  stage: number;
  seed: number;
  saving: boolean;
  onFinishRun: (summary: {
    durationS: number;
    perfectCount: number;
    goodCount: number;
    puffCount: number;
    goldBonusHit: boolean;
  }) => Promise<{ goldDelta: number; sparks: number } | null>;
  onDone: () => void;
}) {
  const sequence: readonly RocketSpec[] = useMemo(() => buildRocketSequence(props.seed), [props.seed]);
  const [index, setIndex] = useState(0);
  const [altitude, setAltitude] = useState(8);
  const [phase, setPhase] = useState<"fly" | "burst" | "summary">("fly");
  const [lastHit, setLastHit] = useState<{ hit: RocketTimingHit; x: number; y: number; color: string } | null>(null);
  const [results, setResults] = useState<{ hit: RocketTimingHit; finale: boolean }[]>([]);
  const [reward, setReward] = useState<{ goldDelta: number; sparks: number } | null>(null);
  const [saveState, setSaveState] = useState<"saving" | "saved" | "failed">("saving");
  const startedAtRef = useRef<number>(Date.now());
  const committedRef = useRef(false);
  const frameRef = useRef<number>(0);
  const mountedRef = useRef(true);
  const ignitedIndexRef = useRef(-1);
  const altitudeRef = useRef(8);
  const onFinishRunRef = useRef(props.onFinishRun);
  onFinishRunRef.current = props.onFinishRun;

  useEffect(
    () => () => {
      mountedRef.current = false;
    },
    [],
  );

  const currentRocket = sequence[index] ?? sequence[sequence.length - 1];
  const inZone = altitude >= 64 && altitude <= 86;

  useEffect(() => {
    if (phase !== "fly") {
      return;
    }
    altitudeRef.current = 8;
    let lastTs = performance.now();
    let curAlt = 8;
    const step = (now: number) => {
      const dt = Math.min(0.05, Math.max(0, (now - lastTs) / 1000));
      lastTs = now;
      curAlt += currentRocket.speedPctPerSec * dt;
      altitudeRef.current = curAlt;
      if (curAlt >= 103) {
        if (ignitedIndexRef.current === index) {
          return;
        }
        ignitedIndexRef.current = index;
        setLastHit({ hit: "puff", x: currentRocket.lanePct, y: 94, color: currentRocket.color });
        setResults((prev) => [...prev, { hit: "puff", finale: currentRocket.isGoldFinale }]);
        setPhase("burst");
        return;
      }
      setAltitude(curAlt);
      frameRef.current = window.requestAnimationFrame(step);
    };
    frameRef.current = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(frameRef.current);
  }, [phase, index, currentRocket]);

  const ignite = () => {
    if (phase !== "fly" || ignitedIndexRef.current === index) {
      return;
    }
    ignitedIndexRef.current = index;
    window.cancelAnimationFrame(frameRef.current);
    const cur = altitudeRef.current;
    const hit = evaluateRocketTiming(cur);
    setLastHit({ hit, x: currentRocket.lanePct, y: cur, color: currentRocket.color });
    setResults((prev) => [...prev, { hit, finale: currentRocket.isGoldFinale }]);
    setPhase("burst");
  };

  useEffect(() => {
    if (phase !== "burst") {
      return;
    }
    const timer = window.setTimeout(() => {
      if (index + 1 < sequence.length) {
        setIndex((prev) => prev + 1);
        setAltitude(8);
        setLastHit(null);
        setPhase("fly");
      } else {
        setPhase("summary");
      }
    }, 780);
    return () => window.clearTimeout(timer);
  }, [phase, index, sequence.length]);

  useEffect(() => {
    if (phase !== "summary" || committedRef.current) {
      return;
    }
    committedRef.current = true;
    const perfectCount = results.filter((r) => r.hit === "perfect").length;
    const goodCount = results.filter((r) => r.hit === "good").length;
    const puffCount = results.filter((r) => r.hit === "puff").length;
    const goldBonusHit = results.some((r) => r.finale && r.hit === "perfect");
    const durationS = Math.max(4, Math.min(180, Math.round((Date.now() - startedAtRef.current) / 1000)));
    void Promise.resolve()
      .then(() => onFinishRunRef.current({ durationS, perfectCount, goodCount, puffCount, goldBonusHit }))
      .then(
        (res) => {
          if (!mountedRef.current) {
            return;
          }
          if (res !== null) {
            setReward(res);
            setSaveState("saved");
          } else {
            setSaveState("failed");
          }
        },
        () => {
          if (!mountedRef.current) {
            return;
          }
          setSaveState("failed");
        },
      );
  }, [phase, results]);

  if (phase === "summary") {
    const perfectCount = results.filter((r) => r.hit === "perfect").length;
    const goodCount = results.filter((r) => r.hit === "good").length;
    const puffCount = results.filter((r) => r.hit === "puff").length;
    return (
      <div class="silv-rocket-summary" data-testid="silvester-rocket-summary">
        <div class="silv-rocket-summary-stars" aria-hidden="true">
          🎆✨🎆
        </div>
        <h3>Feuerwerk abgefeuert!</h3>
        <div class="silv-rocket-score-row">
          <span class="silv-score-pill is-perfect">⭐ {perfectCount}× Perfekt</span>
          <span class="silv-score-pill is-good">✨ {goodCount}× Super</span>
          <span class="silv-score-pill is-puff">💥 {puffCount}× Puff</span>
        </div>
        {saveState === "saving" ? (
          <div class="silv-rocket-reward-box">
            <span class="silv-countdown-pill">Belohnung wird gespeichert…</span>
          </div>
        ) : saveState === "failed" || reward === null ? (
          <div class="silv-rocket-reward-box">
            <span class="silv-countdown-pill">Tageslimit erreicht oder nicht gespeichert</span>
          </div>
        ) : (
          <div class="silv-rocket-reward-box">
            <span class="silv-reward-pill">
              <Coin /> <b>+{formatCompact(reward.goldDelta)} Gold</b>
            </span>
            <span class="silv-reward-pill">
              ✨ <b>+{reward.sparks ?? SILVESTER_ROCKET_RUN_SPARKS} Familien-Funken</b>
            </span>
          </div>
        )}
        <button
          type="button"
          class="wood-btn on silv-big-done-btn"
          data-testid="silvester-rocket-done"
          disabled={props.saving}
          onClick={props.onDone}
        >
          Weiter!
        </button>
      </div>
    );
  }

  return (
    <div class="silv-rocket-game" data-testid="silvester-rocket-game">
      <div class="silv-rocket-hud">
        <div class="silv-rocket-dots" aria-label={`Rakete ${index + 1} von ${sequence.length}`}>
          {sequence.map((spec, idx) => {
            const done = results[idx];
            return (
              <span
                key={spec.id}
                class={`silv-rocket-dot${idx === index ? " is-current" : ""}${done ? ` is-${done.hit}` : ""}${spec.isGoldFinale ? " is-finale" : ""}`}
              >
                {done ? (done.hit === "perfect" ? "★" : done.hit === "good" ? "●" : "○") : spec.isGoldFinale ? "★" : idx + 1}
              </span>
            );
          })}
        </div>
        <span class="silv-rocket-tag">
          {currentRocket.isGoldFinale ? "Gold-Finale!" : `Rakete ${index + 1}/6`}
        </span>
      </div>

      <div
        class="silv-night-sky"
        role="button"
        tabIndex={0}
        aria-label="Himmel antippen zum Zünden"
        data-testid="silvester-night-sky"
        onPointerDown={(ev) => {
          ev.preventDefault();
          ignite();
        }}
        onKeyDown={(ev) => {
          if (ev.repeat) {
            return;
          }
          if (ev.key === " " || ev.key === "Enter") {
            ev.preventDefault();
            ignite();
          }
        }}
      >
        <div class={`silv-gold-zone${inZone ? " is-hot" : ""}`} aria-hidden="true">
          <span class="silv-zone-star">⭐</span>
        </div>

        {phase === "fly" ? (
          <div
            class="silv-flying-rocket"
            data-testid="silvester-flying-rocket"
            style={{ left: `${currentRocket.lanePct}%`, bottom: `${altitude}%` }}
          >
            <SkyRocketSvg color={currentRocket.color} accent={currentRocket.accent} finale={currentRocket.isGoldFinale} />
          </div>
        ) : null}

        {phase === "burst" && lastHit !== null ? (
          <div
            class={`silv-burst is-${lastHit.hit}`}
            data-testid={`silvester-burst-${lastHit.hit}`}
            style={{ left: `${lastHit.x}%`, bottom: `${Math.min(88, lastHit.y)}%`, "--burst-col": lastHit.color }}
          >
            <span class="silv-burst-ring" />
            <span class="silv-burst-label">
              {lastHit.hit === "perfect" ? "⭐ Perfekt!" : lastHit.hit === "good" ? "✨ Super!" : "💥 Puff!"}
            </span>
          </div>
        ) : null}
      </div>

      <div class="silv-ignite-wrap">
        <button
          type="button"
          class={`silv-ignite-btn${inZone ? " is-ready" : ""}`}
          data-testid="silvester-ignite-btn"
          disabled={phase !== "fly"}
          onClick={ignite}
        >
          <span class="silv-ignite-icon" aria-hidden="true">🎆</span>
          <span>ZÜNDEN!</span>
        </button>
      </div>
    </div>
  );
}

function BleigiessenSpoonSvg(props: { progress: number; pouring: boolean }) {
  const tilt = props.pouring ? -34 : -Math.round(props.progress * 28);
  return (
    <svg class={`silv-pour-svg${props.pouring ? " is-pouring" : ""}`} viewBox="0 0 220 150" aria-hidden="true">
      {/* Blaue Wasserschüssel */}
      <ellipse cx="110" cy="126" rx="76" ry="14" fill="#18325c" opacity="0.2" />
      <path d="M44 92 C44 134 176 134 176 92 Z" fill="#5e9ad4" stroke="#3a2416" stroke-width="3.2" stroke-linejoin="round" />
      <ellipse cx="110" cy="92" rx="66" ry="15" fill="#7fc8f8" stroke="#3a2416" stroke-width="3.2" />
      <ellipse cx="110" cy="93" rx="56" ry="10.5" fill="#46a3eb" />
      <path d="M78 92 Q96 88 112 92 M124 95 Q138 92 148 95" fill="none" stroke="#d9f2ff" stroke-width="2.4" stroke-linecap="round" />

      {/* Gieß-Löffel */}
      <g transform={`translate(110 42) rotate(${tilt})`}>
        <path d="M-4 -4 L64 -26" stroke="#8a5a2b" stroke-width="7" stroke-linecap="round" />
        <path d="M-4 -4 L64 -26" stroke="#3a2416" stroke-width="2.5" stroke-linecap="round" />
        <ellipse cx="-14" cy="-2" rx="22" ry="10" fill="#d9a13b" stroke="#3a2416" stroke-width="3" />
        <ellipse cx="-14" cy="-3" rx="14" ry="5.5" fill="#ffe66d" />
      </g>

      {props.pouring ? (
        <g class="silv-pour-stream">
          <path d="M84 44 Q88 68 98 92" fill="none" stroke="#ffe05c" stroke-width="6" stroke-linecap="round" />
          <circle cx="98" cy="92" r="10" fill="#fff7cc" opacity="0.7" />
          <circle cx="84" cy="78" r="6" fill="#ffffff" opacity="0.85" />
          <circle cx="114" cy="76" r="7" fill="#ffffff" opacity="0.82" />
          <circle cx="102" cy="64" r="5" fill="#e6f7ff" opacity="0.85" />
        </g>
      ) : null}
    </svg>
  );
}

export function SilvesterEventModal(props: {
  progress: SilvesterProgress;
  eventStage: number;
  personId: PersonId;
  look: LookChoice | null;
  level: number;
  companionIdle?: { readonly id: CompanionId; readonly stage: CompanionStage } | null;
  review: YearReview;
  onCompleteRockets: (summary: {
    stage: number;
    durationS: number;
    perfectCount: number;
    goodCount: number;
    puffCount: number;
    goldBonusHit: boolean;
  }) => Promise<{ goldDelta: number; sparks: number } | null>;
  onClaimFireworks: () => Promise<boolean> | void;
  onPourOracle: () => Promise<{ charmId: CharmId; goldDelta: number; keyDelta: 1 } | null>;
  onOpenCharmBox?: () => void;
  onClose: () => void;
  initialTab?: SilvesterTab;
  initialRocketPlay?: boolean;
}) {
  const { progress, review } = props;
  const [tab, setTab] = useState<SilvesterTab>(
    props.initialTab ?? (progress.canPourOracle ? "oracle" : "fireworks"),
  );
  const [rocketPlay, setRocketPlay] = useState(props.initialRocketPlay === true);
  const [rocketSeed, setRocketSeed] = useState(() => progress.anchorYear * 101 + progress.runsToday * 37 + 13);
  const [rocketSaving, setRocketSaving] = useState(false);
  const [fireworksBurst, setFireworksBurst] = useState(false);
  const [claimBusy, setClaimBusy] = useState(false);
  const [reviewCard, setReviewCard] = useState<0 | 1 | 2>(0);

  // Bleigießen Hold-State (~950ms) + Zisch-State (~1.05s)
  const [holdPct, setHoldPct] = useState(0);
  const [holding, setHolding] = useState(false);
  const [pouring, setPouring] = useState(false);
  const [pourHint, setPourHint] = useState<string | null>(null);
  const [justPoured, setJustPoured] = useState<{ charmId: CharmId; goldDelta: number; keyDelta: 1 } | null>(null);
  const holdRafRef = useRef<number>(0);
  const pourBusyRef = useRef(false);
  const pourTimerRef = useRef<number | null>(null);
  const mountedRef = useRef(true);
  const swipeStartXRef = useRef<number | null>(null);
  const onPourOracleRef = useRef(props.onPourOracle);
  onPourOracleRef.current = props.onPourOracle;

  const pct = Math.min(100, Math.round((progress.sparks / Math.max(1, progress.target)) * 100));

  useEffect(
    () => () => {
      mountedRef.current = false;
      window.cancelAnimationFrame(holdRafRef.current);
      if (pourTimerRef.current !== null) {
        window.clearTimeout(pourTimerRef.current);
      }
    },
    [],
  );

  const startPour = () => {
    if (pourBusyRef.current) {
      return;
    }
    pourBusyRef.current = true;
    window.cancelAnimationFrame(holdRafRef.current);
    setHolding(false);
    setPourHint(null);
    setPouring(true);
    const resultPromise = Promise.resolve()
      .then(() => onPourOracleRef.current())
      .catch(() => null);
    const delayPromise = new Promise<void>((resolve) => {
      pourTimerRef.current = window.setTimeout(() => {
        pourTimerRef.current = null;
        resolve();
      }, 1050);
    });
    void Promise.all([resultPromise, delayPromise]).then(([res]) => {
      if (!mountedRef.current) {
        return;
      }
      if (res !== null) {
        setJustPoured(res);
      } else {
        setPourHint("Gießen fehlgeschlagen — bitte nochmal versuchen!");
      }
      setPouring(false);
      setHoldPct(0);
      pourBusyRef.current = false;
    });
  };
  const startPourRef = useRef(startPour);
  startPourRef.current = startPour;

  useEffect(() => {
    if (tab !== "oracle") {
      window.cancelAnimationFrame(holdRafRef.current);
      if (holding) {
        setHolding(false);
      }
      setHoldPct(0);
      return;
    }
    if (!holding || pouring) {
      return;
    }
    const start = performance.now();
    const duration = 920;
    const step = (now: number) => {
      const next = Math.min(1, (now - start) / duration);
      setHoldPct(next);
      if (next >= 1) {
        startPourRef.current();
        return;
      }
      holdRafRef.current = window.requestAnimationFrame(step);
    };
    holdRafRef.current = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(holdRafRef.current);
  }, [holding, pouring, tab]);

  const stopHoldEarly = () => {
    if (!holding || pouring) {
      return;
    }
    window.cancelAnimationFrame(holdRafRef.current);
    setHolding(false);
    if (holdPct > 0.05 && holdPct < 1) {
      setPourHint("Kurz gedrückt halten!");
    }
    setHoldPct(0);
  };

  const shownCharmId = justPoured?.charmId ?? progress.oracleAwarded?.charmId ?? null;
  const shownCharmDef = charmById(shownCharmId);

  return (
    <Modal banner="Funkennacht" title="Silvester & Neujahr" framed dimClass="silvester-layer" onClose={props.onClose}>
      <div class="silvester-modal" data-testid="silvester-event-modal">
        {!rocketPlay ? (
          <div class="silv-tabs" role="tablist" aria-label="Silvester-Bereiche">
            <button
              type="button"
              role="tab"
              aria-selected={tab === "fireworks"}
              class={`silv-tab${tab === "fireworks" ? " is-on" : ""}`}
              data-testid="silv-tab-fireworks"
              onClick={() => setTab("fireworks")}
            >
              <span aria-hidden="true">🎆</span>
              <span>Feuerwerk</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "oracle"}
              class={`silv-tab${tab === "oracle" ? " is-on" : ""}`}
              data-testid="silv-tab-oracle"
              onClick={() => setTab("oracle")}
            >
              <span aria-hidden="true">🍀</span>
              <span>Bleigießen</span>
              {progress.canPourOracle ? <i class="silv-tab-dot" aria-hidden="true" /> : null}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "review"}
              class={`silv-tab${tab === "review" ? " is-on" : ""}`}
              data-testid="silv-tab-review"
              onClick={() => setTab("review")}
            >
              <span aria-hidden="true">📊</span>
              <span>Rückblick</span>
            </button>
          </div>
        ) : null}

        {rocketPlay ? (
          <RocketTimingGame
            stage={props.eventStage}
            seed={rocketSeed}
            saving={rocketSaving}
            onFinishRun={async (summary) => {
              if (mountedRef.current) {
                setRocketSaving(true);
              }
              try {
                return await props.onCompleteRockets({ stage: props.eventStage, ...summary });
              } finally {
                if (mountedRef.current) {
                  setRocketSaving(false);
                }
              }
            }}
            onDone={() => setRocketPlay(false)}
          />
        ) : null}

        {!rocketPlay && tab === "fireworks" ? (
          <div class="silv-pane" data-testid="silv-pane-fireworks">
            <div class="silv-ramp-stage">
              <SilvesterRampSvg stage={progress.stage} bursting={fireworksBurst} />
              <b class="silv-stage-caption">{STAGE_TITLES[progress.stage]}</b>
            </div>

            <div class="silv-step-chips" aria-label="Feuerwerk-Stufen">
              {STEP_CHIPS.map((step) => (
                <span key={step.stage} class={progress.stage >= step.stage ? "silv-step-chip is-done" : "silv-step-chip"}>
                  {step.label}
                </span>
              ))}
            </div>

            <div class="silv-progress-box">
              <div class="silv-progress-head">
                <span>Familien-Funken</span>
                <b data-testid="silvester-sparks">
                  {progress.sparks} / {progress.target} ✨
                </b>
              </div>
              <div class="silv-progress-bar" role="progressbar" aria-valuenow={progress.sparks} aria-valuemin={0} aria-valuemax={progress.target}>
                <span style={{ width: `${pct}%` }} />
              </div>
            </div>

            {progress.contributors.length > 0 ? (
              <div class="silv-contrib-box" data-testid="silvester-contributors">
                <div class="silv-contrib-head">
                  <b>Raketen-Beiträge</b>
                  <span>
                    {SILVESTER_SPORT_SPARKS}✨ Sport · {SILVESTER_ROCKET_RUN_SPARKS}✨ Raketen
                  </span>
                </div>
                <div class="silv-contrib-list">
                  {progress.contributors.map((member) => (
                    <div key={member.personId} class="silv-contrib-row">
                      <div class="silv-contrib-face">
                        <Portrait person={member.personId} level={member.level} look={portraitLook(member.look)} frame="who" />
                      </div>
                      <div class="silv-contrib-main">
                        <span class="silv-contrib-name">{member.name}</span>
                        <span class="silv-contrib-meta">
                          {formatCompact(member.sportSets)} Sport · {formatCompact(member.rocketRuns)}{" "}
                          {pl(member.rocketRuns, "Rakete", "Raketen")}
                        </span>
                      </div>
                      <div class="silv-contrib-sparks">
                        <b>{member.sparks} ✨</b>
                        {progress.sparks > 0 ? <small>{member.sharePercent}%</small> : null}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            <div class="silv-actions">
              {progress.canClaimFireworks ? (
                <button
                  type="button"
                  class="silv-claim-btn"
                  data-testid="silvester-fireworks-claim"
                  disabled={claimBusy}
                  onClick={() => {
                    if (claimBusy) {
                      return;
                    }
                    setClaimBusy(true);
                    setFireworksBurst(true);
                    void Promise.resolve(props.onClaimFireworks()).finally(() => {
                      if (mountedRef.current) {
                        setClaimBusy(false);
                      }
                    });
                  }}
                >
                  🎆 Feuerwerk zünden! (+{progress.fireworksKeyReward} Schlüssel · +{formatCompact(progress.fireworksGoldReward)} Gold)
                </button>
              ) : progress.fireworksClaimed ? (
                <div class="silv-claimed-pill" data-testid="silvester-fireworks-claimed">
                  🎆 Familien-Feuerwerk gezündet ✓
                </div>
              ) : null}

              <button
                type="button"
                class="silv-go-btn"
                data-testid="silvester-rockets-go"
                disabled={progress.runsLeft <= 0}
                onClick={() => {
                  setRocketSeed(progress.anchorYear * 101 + progress.runsToday * 37 + 13);
                  setRocketPlay(true);
                }}
              >
                {progress.runsLeft > 0
                  ? `🚀 Raketen starten (${progress.runsLeft}/${progress.runLimit} frei)`
                  : `Heute 0/${progress.runLimit} frei`}
              </button>
            </div>
          </div>
        ) : null}

        {!rocketPlay && tab === "oracle" ? (
          <div class="silv-pane" data-testid="silv-pane-oracle">
            {!pouring && shownCharmDef !== undefined ? (
              <div class="silv-oracle-reveal" data-testid="silv-oracle-reveal">
                <div class="silv-reveal-badge">Neujahr {progress.oracleAwarded?.year ?? progress.newYear}</div>
                <div
                  class="silv-reveal-art"
                  dangerouslySetInnerHTML={{ __html: charmSvg(shownCharmDef.id) }}
                />
                <h3 class="silv-reveal-name">{shownCharmDef.name}</h3>
                <div class="silv-reveal-badges">
                  {shownCharmDef.badges.map((b) => (
                    <span key={b.text} class="charm-badge-pill">
                      <span aria-hidden="true">{b.icon}</span>
                      <span>{b.text}</span>
                    </span>
                  ))}
                </div>
                <p class="silv-reveal-quote">„{shownCharmDef.oracle}“</p>
                <div class="silv-claimed-pill">
                  {justPoured
                    ? `Gegossen! +${formatCompact(justPoured.goldDelta)} Gold & +1 Schlüssel ✓`
                    : "In deiner Glücksbringer-Schatulle ✓"}
                </div>
                {props.onOpenCharmBox ? (
                  <button
                    type="button"
                    class="wood-btn on silv-open-box-btn"
                    data-testid="silv-open-charm-box"
                    onClick={props.onOpenCharmBox}
                  >
                    Schatulle öffnen
                  </button>
                ) : null}
              </div>
            ) : !progress.oracleWindowOpen ? (
              <div class="silv-oracle-wait" data-testid="silv-oracle-preview">
                <BleigiessenSpoonSvg progress={0} pouring={false} />
                <div class="silv-countdown-pill">Öffnet am 01.01.</div>
                <p class="silv-oracle-note">
                  {progress.hasQualifiedSport
                    ? "Dein Sport-Satz zählt schon ✓ — morgen ab 00:00 Uhr darfst du gießen!"
                    : "Mach am 31.12. oder 01.01. mind. 1 Satz Sport, dann wartet dein Glücksbringer!"}
                </p>
              </div>
            ) : !progress.hasQualifiedSport ? (
              <div class="silv-oracle-wait" data-testid="silv-oracle-locked">
                <BleigiessenSpoonSvg progress={0} pouring={false} />
                <div class="silv-ex-row" aria-hidden="true">
                  {EXERCISE_ORDER.map((ex) => (
                    <span key={ex} class="silv-ex-chip">
                      <ExerciseIcon exercise={ex} size={22} />
                    </span>
                  ))}
                </div>
                <div class="silv-countdown-pill">1 Satz Sport → Bleigießen frei!</div>
              </div>
            ) : (
              <div class="silv-oracle-pour" data-testid="silv-oracle-ready">
                <BleigiessenSpoonSvg progress={holdPct} pouring={pouring} />
                <p class="silv-pour-status" aria-live="polite">
                  {pouring
                    ? "Zisch… Gold wird geformt!"
                    : pourHint ?? "Knopf kurz gedrückt halten & Gold gießen"}
                </p>
                <button
                  type="button"
                  class={`silv-pour-btn${holding ? " is-holding" : ""}${pouring ? " is-pouring" : ""}`}
                  data-testid="silv-pour-btn"
                  disabled={pouring}
                  aria-label="Flüssiges Gold gedrückt halten zum Gießen"
                  onContextMenu={(ev) => ev.preventDefault()}
                  onPointerDown={(ev) => {
                    if (ev.pointerType === "mouse" && ev.button !== 0) {
                      return;
                    }
                    ev.preventDefault();
                    try {
                      ev.currentTarget.setPointerCapture(ev.pointerId);
                    } catch {
                      /* noop */
                    }
                    setPourHint(null);
                    setHolding(true);
                  }}
                  onPointerUp={stopHoldEarly}
                  onPointerCancel={stopHoldEarly}
                  onKeyDown={(ev) => {
                    if (ev.repeat) {
                      return;
                    }
                    if ((ev.key === " " || ev.key === "Enter") && !pouring && !holding) {
                      ev.preventDefault();
                      startPour();
                    }
                  }}
                >
                  <svg class="silv-pour-ring" viewBox="0 0 88 88" aria-hidden="true">
                    <circle cx="44" cy="44" r="39" fill="none" stroke="rgba(255,255,255,0.35)" stroke-width="6" />
                    <circle
                      cx="44"
                      cy="44"
                      r="39"
                      fill="none"
                      stroke="#ffe066"
                      stroke-width="6"
                      stroke-linecap="round"
                      stroke-dasharray={`${Math.round(2 * Math.PI * 39)}`}
                      stroke-dashoffset={`${Math.round(2 * Math.PI * 39 * (1 - (pouring ? 1 : holdPct)))}`}
                      transform="rotate(-90 44 44)"
                    />
                  </svg>
                  <span class="silv-pour-inner">
                    <span aria-hidden="true">🍀</span>
                    <b>Gießen!</b>
                  </span>
                </button>
              </div>
            )}
          </div>
        ) : null}

        {!rocketPlay && tab === "review" ? (
          <div class="silv-pane silv-review" data-testid="silv-pane-review">
            <div class="silv-review-nav">
              <button
                type="button"
                class="silv-arrow-btn"
                data-testid="silv-review-prev"
                aria-label="Vorherige Rückblick-Karte"
                onClick={() => setReviewCard((c) => (c === 0 ? 2 : ((c - 1) as 0 | 1 | 2)))}
              >
                ‹
              </button>
              <div class="silv-story-dots" role="tablist" aria-label="Rückblick-Karten">
                {([0, 1, 2] as const).map((idx) => (
                  <button
                    key={idx}
                    type="button"
                    role="tab"
                    aria-selected={reviewCard === idx}
                    aria-label={`Karte ${idx + 1} von 3`}
                    class={`silv-story-dot${reviewCard === idx ? " is-on" : ""}`}
                    onClick={() => setReviewCard(idx)}
                  >
                    <span class="silv-story-pip" aria-hidden="true" />
                  </button>
                ))}
              </div>
              <button
                type="button"
                class="silv-arrow-btn"
                data-testid="silv-review-next"
                aria-label="Nächste Rückblick-Karte"
                onClick={() => setReviewCard((c) => (c === 2 ? 0 : ((c + 1) as 0 | 1 | 2)))}
              >
                ›
              </button>
            </div>

            {reviewCard === 0 ? (
              <div
                class="silv-story-card"
                data-testid="silv-review-card-0"
                onPointerDown={(ev) => {
                  swipeStartXRef.current = ev.clientX;
                }}
                onPointerUp={(ev) => {
                  if (swipeStartXRef.current === null) return;
                  const dx = ev.clientX - swipeStartXRef.current;
                  swipeStartXRef.current = null;
                  if (Math.abs(dx) < 44) return;
                  setReviewCard((c) => (dx < 0 ? (c === 2 ? 0 : ((c + 1) as 0 | 1 | 2)) : c === 0 ? 2 : ((c - 1) as 0 | 1 | 2)));
                }}
                onPointerCancel={() => {
                  swipeStartXRef.current = null;
                }}
              >
                <div class="silv-story-hero">
                  <div class="silv-story-portrait">
                    <Portrait person={props.personId} level={props.level} look={portraitLook(props.look)} frame="who" />
                  </div>
                  {props.companionIdle ? (
                    <div
                      class={`silv-story-comp${isFlyingCompanion(props.companionIdle.id) ? " is-flying" : ""}`}
                      dangerouslySetInnerHTML={{ __html: companionSvg(props.companionIdle.id, props.companionIdle.stage) }}
                    />
                  ) : null}
                  <div class="silv-story-title-box">
                    <span class="silv-story-year">Dein Jahr {review.year}</span>
                    <b>
                      {review.personal.totalSets === 0
                        ? "Dein Sportjahr wartet!"
                        : `${formatCompact(review.personal.totalSets)} ${pl(review.personal.totalSets, "Satz", "Sätze")} geschafft!`}
                    </b>
                  </div>
                </div>
                <div class="silv-ex-grid">
                  {EXERCISE_ORDER.map((ex) => {
                    const isFav = review.personal.favoriteExercise === ex;
                    return (
                      <div key={ex} class={`silv-ex-stat${isFav ? " is-fav" : ""}`}>
                        {isFav ? <span class="silv-ex-crown" title="Lieblingsübung" aria-hidden="true">👑</span> : null}
                        <ExerciseIcon exercise={ex} size={24} />
                        <b>{fmtExTotal(ex, review.personal.totalsByExercise[ex])}</b>
                        <small>{EX_LABELS[ex]}</small>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : null}

            {reviewCard === 1 ? (
              <div
                class="silv-story-card"
                data-testid="silv-review-card-1"
                onPointerDown={(ev) => {
                  swipeStartXRef.current = ev.clientX;
                }}
                onPointerUp={(ev) => {
                  if (swipeStartXRef.current === null) return;
                  const dx = ev.clientX - swipeStartXRef.current;
                  swipeStartXRef.current = null;
                  if (Math.abs(dx) < 44) return;
                  setReviewCard((c) => (dx < 0 ? (c === 2 ? 0 : ((c + 1) as 0 | 1 | 2)) : c === 0 ? 2 : ((c - 1) as 0 | 1 | 2)));
                }}
                onPointerCancel={() => {
                  swipeStartXRef.current = null;
                }}
              >
                <div class="silv-story-head">
                  <span class="silv-story-year">Deine Abenteuer {review.year}</span>
                </div>
                <div class="silv-adv-grid">
                  <div class="silv-adv-tile is-sun">
                    <span class="silv-adv-ico" aria-hidden="true">📅</span>
                    <b>{formatCompact(review.personal.activeDays)}</b>
                    <span>{pl(review.personal.activeDays, "Aktiver Tag", "Aktive Tage")}</span>
                  </div>
                  <div class="silv-adv-tile is-sword">
                    <span class="silv-adv-ico" aria-hidden="true">⚔️</span>
                    <b>{formatCompact(review.personal.missionsWon)}</b>
                    <span>{pl(review.personal.missionsWon, "Sieg", "Siege")}</span>
                  </div>
                  <div class="silv-adv-tile is-boss">
                    <span class="silv-adv-ico" aria-hidden="true">👑</span>
                    <b>{formatCompact(review.personal.bossesDefeated)}</b>
                    <span>{pl(review.personal.bossesDefeated, "Boss besiegt", "Bosse besiegt")}</span>
                  </div>
                  <div class="silv-adv-tile is-star">
                    <span class="silv-adv-ico" aria-hidden="true">⭐</span>
                    <b>St. {review.personal.level}</b>
                    <span>Heldenstufe</span>
                  </div>
                </div>
                {review.personal.familyBossRounds > 0 || review.personal.uniquesFound > 0 ? (
                  <div class="silv-adv-foot">
                    {review.personal.familyBossRounds > 0 ? (
                      <span>
                        🛡️ {formatCompact(review.personal.familyBossRounds)}{" "}
                        {pl(review.personal.familyBossRounds, "Familienboss-Runde", "Familienboss-Runden")}
                      </span>
                    ) : null}
                    {review.personal.uniquesFound > 0 ? (
                      <span>★ {formatCompact(review.personal.uniquesFound)} {pl(review.personal.uniquesFound, "Schatz", "Schätze")}</span>
                    ) : null}
                  </div>
                ) : null}
              </div>
            ) : null}

            {reviewCard === 2 ? (
              <div
                class="silv-story-card"
                data-testid="silv-review-card-2"
                onPointerDown={(ev) => {
                  swipeStartXRef.current = ev.clientX;
                }}
                onPointerUp={(ev) => {
                  if (swipeStartXRef.current === null) return;
                  const dx = ev.clientX - swipeStartXRef.current;
                  swipeStartXRef.current = null;
                  if (Math.abs(dx) < 44) return;
                  setReviewCard((c) => (dx < 0 ? (c === 2 ? 0 : ((c + 1) as 0 | 1 | 2)) : c === 0 ? 2 : ((c - 1) as 0 | 1 | 2)));
                }}
                onPointerCancel={() => {
                  swipeStartXRef.current = null;
                }}
              >
                <div class="silv-story-head">
                  <span class="silv-story-year">Unsere Familie {review.year}</span>
                  <b>
                    {review.family.totalSets === 0
                      ? `Auf ein starkes Jahr ${review.year + 1}!`
                      : `${formatCompact(review.family.totalSets)} ${pl(review.family.totalSets, "Satz", "Sätze")} · ${formatCompact(review.family.activeDays)} ${pl(review.family.activeDays, "Tag", "Tage")} gemeinsam`}
                  </b>
                </div>
                <div class="silv-fam-faces">
                  {review.family.members.map((m) => (
                    <div key={m.personId} class="silv-fam-face">
                      <Portrait person={m.personId} level={m.level} look={portraitLook(m.look)} frame="who" />
                      <span>{m.name}</span>
                      <small>{formatCompact(m.totalSets)}</small>
                    </div>
                  ))}
                </div>
                <div class="silv-ex-grid">
                  {EXERCISE_ORDER.map((ex) => (
                    <div key={ex} class="silv-ex-stat">
                      <ExerciseIcon exercise={ex} size={22} />
                      <b>{fmtExTotal(ex, review.family.totalsByExercise[ex])}</b>
                      <small>{EX_LABELS[ex]}</small>
                    </div>
                  ))}
                </div>
                <div class="silv-adv-foot">
                  {review.family.familyBossRounds > 0 ? (
                    <span>
                      🤝 {formatCompact(review.family.familyBossRounds)}{" "}
                      {pl(review.family.familyBossRounds, "gemeinsame Boss-Runde", "gemeinsame Boss-Runden")}
                    </span>
                  ) : null}
                  <span>✨ Auf ein starkes {review.year + 1}!</span>
                </div>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </Modal>
  );
}
