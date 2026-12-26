import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import {
  WINTER_BONUS_GOLD_PCT,
  WINTER_GIFT_GOLD_PCT,
  WINTER_RAIN_DURATION_MS,
  WINTER_RAIN_KEY_THRESHOLD,
} from "../game/events";
import { mulberry32 } from "../game/fight";
import { Coin } from "./coin-flight";
import { playCoin, playGoalChime } from "./sound";

type GiftTone = 0 | 1 | 2 | 3;

type GiftSpec = {
  readonly id: number;
  readonly leftPct: number;
  readonly delayMs: number;
  readonly fallMs: number;
  readonly tone: GiftTone;
};

type GiftBurst = {
  readonly key: number;
  readonly x: number;
  readonly y: number;
  readonly tone: GiftTone;
};

const GIFT_PALETTES: readonly { readonly box: string; readonly ribbon: string }[] = [
  { box: "#e64545", ribbon: "#ffd859" },
  { box: "#4a9ee0", ribbon: "#fffaf0" },
  { box: "#2b8a57", ribbon: "#e64545" },
  { box: "#ffd859", ribbon: "#8a4fd0" },
];

const LANES = [8, 25, 42, 59, 76] as const;

function GiftSvg(props: { tone: GiftTone }) {
  const palette = GIFT_PALETTES[props.tone] ?? GIFT_PALETTES[0];
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true">
      <rect x="8" y="16" width="32" height="26" rx="5" fill={palette.box} stroke="#3a2416" stroke-width="3" />
      <rect x="6" y="12" width="36" height="8" rx="3.5" fill={palette.box} stroke="#3a2416" stroke-width="2.8" />
      <rect x="21" y="12" width="6" height="30" fill={palette.ribbon} stroke="#3a2416" stroke-width="1.6" />
      <path
        d="M24 12 C16 4 10 8 17 12 Z M24 12 C32 4 38 8 31 12 Z"
        fill={palette.ribbon}
        stroke="#3a2416"
        stroke-width="2"
        stroke-linejoin="round"
      />
    </svg>
  );
}

function GiftOpenBurstSvg(props: { tone: GiftTone }) {
  const palette = GIFT_PALETTES[props.tone] ?? GIFT_PALETTES[0];
  return (
    <svg class="gift-open-svg" viewBox="0 0 72 72" aria-hidden="true">
      <polygon
        class="gift-burst-rays"
        points="36,4 42,20 58,12 49,27 66,32 50,39 60,52 43,46 36,62 29,46 12,52 22,39 6,32 23,27 14,12 30,20"
        fill="#ffe066"
        opacity="0.88"
      />
      <rect x="18" y="34" width="36" height="26" rx="5" fill={palette.box} stroke="#3a2416" stroke-width="3" />
      <rect x="33" y="34" width="6" height="26" fill={palette.ribbon} stroke="#3a2416" stroke-width="1.6" />
      <g class="gift-burst-lid">
        <rect x="15" y="24" width="42" height="9" rx="3.5" fill={palette.box} stroke="#3a2416" stroke-width="2.8" />
        <path
          d="M36 24 C27 16 20 20 28 24 Z M36 24 C45 16 52 20 44 24 Z"
          fill={palette.ribbon}
          stroke="#3a2416"
          stroke-width="2"
          stroke-linejoin="round"
        />
      </g>
      <g class="gift-burst-coin">
        <circle cx="36" cy="24" r="10" fill="#ffd84d" stroke="#3a2416" stroke-width="2.6" />
        <circle cx="36" cy="24" r="5" fill="#fff4a8" stroke="#3a2416" stroke-width="1.6" />
      </g>
    </svg>
  );
}

function createGifts(seed: number, durationMs: number): readonly GiftSpec[] {
  const rng = mulberry32(((seed ^ 0x12242026) >>> 0));
  const total = 22;
  const list: GiftSpec[] = [];
  const scale = durationMs / WINTER_RAIN_DURATION_MS;
  for (let i = 0; i < total; i += 1) {
    const lane = LANES[(i * 2 + Math.floor(rng() * 5)) % LANES.length] ?? LANES[0];
    const jitter = Math.round(rng() * 7) - 3;
    const rawDelay = i < 4 ? i * 95 + 25 : 380 + (i - 4) * 205;
    list.push({
      id: i,
      leftPct: Math.max(4, Math.min(80, lane + jitter)),
      delayMs: Math.round(rawDelay * scale),
      fallMs: Math.round((2150 + rng() * 480) * Math.max(0.4, scale)),
      tone: (i % 4) as GiftTone,
    });
  }
  return list;
}

export function WinterGiftRain(props: {
  seed: number;
  durationMs?: number;
  keyAvailable: boolean;
  reduced: boolean;
  onFinish: (caught: number) => void;
}) {
  const durationMs = Math.max(300, props.durationMs ?? WINTER_RAIN_DURATION_MS);
  const gifts = useMemo(() => createGifts(props.seed, durationMs), [props.seed, durationMs]);
  const [caughtIds, setCaughtIds] = useState<readonly number[]>([]);
  const [bursts, setBursts] = useState<readonly GiftBurst[]>([]);
  const [done, setDone] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(() => Math.ceil(durationMs / 1000));
  const fieldRef = useRef<HTMLDivElement | null>(null);
  const caughtSet = useRef(new Set<number>());
  const burstSeq = useRef(0);
  const burstTimers = useRef<number[]>([]);
  const doneRef = useRef(false);
  const finishedRef = useRef(false);
  const confirmFinish = () => {
    if (finishedRef.current) {
      return;
    }
    finishedRef.current = true;
    props.onFinish(caughtSet.current.size);
  };

  useEffect(() => {
    setSecondsLeft(Math.ceil(durationMs / 1000));
    const startedAt = Date.now();
    const interval = window.setInterval(() => {
      const rem = Math.max(0, Math.ceil((durationMs - (Date.now() - startedAt)) / 1000));
      setSecondsLeft(rem);
    }, 250);
    const timer = window.setTimeout(() => {
      window.clearInterval(interval);
      if (!doneRef.current) {
        doneRef.current = true;
        setSecondsLeft(0);
        setDone(true);
      }
    }, durationMs);
    return () => {
      window.clearInterval(interval);
      window.clearTimeout(timer);
    };
  }, [durationMs]);

  useEffect(
    () => () => {
      for (const timer of burstTimers.current) {
        window.clearTimeout(timer);
      }
      burstTimers.current = [];
    },
    [],
  );

  const catchGift = (gift: GiftSpec, targetEl: HTMLElement | null) => {
    if (doneRef.current || caughtSet.current.has(gift.id)) {
      return;
    }
    caughtSet.current.add(gift.id);
    const nextCount = caughtSet.current.size;
    setCaughtIds((prev) => [...prev, gift.id]);

    const fieldRect = fieldRef.current?.getBoundingClientRect();
    const itemRect = targetEl?.getBoundingClientRect();
    const x =
      fieldRect && itemRect && itemRect.width > 0
        ? Math.round(itemRect.left - fieldRect.left + itemRect.width / 2)
        : 160;
    const y =
      fieldRect && itemRect && itemRect.height > 0
        ? Math.round(itemRect.top - fieldRect.top + itemRect.height / 2)
        : 180;
    const key = (burstSeq.current += 1);
    setBursts((prev) => [...prev, { key, x, y, tone: gift.tone }]);
    const clearHandle = window.setTimeout(() => {
      burstTimers.current = burstTimers.current.filter((item) => item !== clearHandle);
      setBursts((prev) => prev.filter((item) => item.key !== key));
    }, 480);
    burstTimers.current.push(clearHandle);

    if (nextCount === WINTER_RAIN_KEY_THRESHOLD) {
      playGoalChime();
    } else {
      playCoin();
    }
  };

  const count = caughtIds.length;
  const hitThreshold = count >= WINTER_RAIN_KEY_THRESHOLD;
  const giftBonusPct = count * WINTER_GIFT_GOLD_PCT;

  return (
    <div class="gift-rain-overlay" data-testid="winter-gift-rain" role="dialog" aria-label="Geschenkeregen">
      <div class="gift-rain-hud">
        <div class="gift-rain-title-row">
          <b class="gift-rain-title">GESCHENKEREGEN!</b>
          <span
            class={hitThreshold ? "gift-rain-count is-threshold" : "gift-rain-count"}
            data-testid="gift-rain-count"
            data-threshold={hitThreshold ? "1" : "0"}
          >
            🎁 {count} / {WINTER_RAIN_KEY_THRESHOLD} · {props.keyAvailable ? "🔑" : "✨"}{!done && props.reduced ? ` · ${secondsLeft}s` : ""}
          </span>
        </div>
        {!done ? (
          <div class="gift-rain-timer" aria-hidden="true">
            <span style={{ "--rain-dur": `${durationMs}ms` }} />
          </div>
        ) : null}
      </div>

      {done ? (
        <div class="gift-rain-done" data-testid="gift-rain-done">
          <b class="gift-rain-done-row">🎁 ×{count}</b>
          <span class="gift-rain-done-row">
            +{giftBonusPct}% <Coin />
            {hitThreshold && props.keyAvailable ? " · 🔑 +1" : hitThreshold ? ` · ✨ +${WINTER_BONUS_GOLD_PCT}%` : ""}
          </span>
          <button type="button" class="gift-rain-ok-btn" data-testid="gift-rain-ok" onClick={confirmFinish}>
            ✓ OK
          </button>
        </div>
      ) : (
        <div ref={fieldRef} class={props.reduced ? "gift-rain-grid" : "gift-rain-field"}>
          {(props.reduced ? gifts.slice(0, 16) : gifts).map((gift) => {
            const picked = caughtIds.includes(gift.id);
            return (
              <button
                key={gift.id}
                type="button"
                class={
                  props.reduced
                    ? picked
                      ? "gift-rain-item is-static is-caught"
                      : "gift-rain-item is-static"
                    : picked
                      ? "gift-rain-item is-falling is-caught"
                      : "gift-rain-item is-falling"
                }
                data-testid="gift-rain-item"
                disabled={picked}
                aria-label="Geschenk einsammeln"
                style={
                  props.reduced
                    ? undefined
                    : {
                        left: `${gift.leftPct}%`,
                        "--gift-delay": `${gift.delayMs}ms`,
                        "--gift-fall": `${gift.fallMs}ms`,
                      }
                }
                onPointerDown={(event) => {
                  event.preventDefault();
                  catchGift(gift, event.currentTarget);
                }}
                onClick={(event) => catchGift(gift, event.currentTarget)}
              >
                <GiftSvg tone={gift.tone} />
              </button>
            );
          })}
          {bursts.map((burst) => (
            <div
              key={burst.key}
              class="gift-open-burst"
              data-testid="gift-rain-burst"
              aria-hidden="true"
              style={{ left: `${burst.x}px`, top: `${burst.y}px` }}
            >
              <GiftOpenBurstSvg tone={burst.tone} />
              <b class="gift-open-plus">+1</b>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
