import { createPortal } from "preact/compat";
import { useEffect } from "preact/hooks";
import "./coin-flight.css";

/** Münze des Goldzählers. Verkauf und Abholen teilen sich diese Grafik. */
export function Coin() {
  return (
    <svg viewBox="0 0 36 36" aria-hidden="true">
      <circle cx="18" cy="18" r="15" fill="var(--xp-gold)" stroke="var(--dark)" stroke-width="3" />
      <circle cx="18" cy="18" r="7" fill="none" stroke="var(--dark)" stroke-width="3" />
    </svg>
  );
}

export type Flight = { readonly id: number; readonly x0: number; readonly y0: number; readonly x1: number; readonly y1: number; readonly coins: 1 | 3; readonly ms: number };

const SIZE = 28;

/** Mitte zu Mitte in Viewport-Koordinaten. Die Ebene ist `position: fixed`, also kein Abzug für Scroll oder Eltern. */
export function flightBetween(id: number, from: DOMRect, to: DOMRect, coins: 1 | 3, ms: number): Flight {
  return {
    id,
    x0: Math.round(from.left + from.width / 2 - SIZE / 2),
    y0: Math.round(from.top + from.height / 2 - SIZE / 2),
    x1: Math.round(to.left + to.width / 2 - SIZE / 2),
    y1: Math.round(to.top + to.height / 2 - SIZE / 2),
    coins,
    ms,
  };
}

export function prefersStill(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Eigene Ebene an `document.body`: kein Beschnitt durch `overflow`, kein Stapelkontext der Seite, keine Treffer. */
export function CoinFlight(props: { flight: Flight; onLand: (id: number) => void }) {
  const { flight, onLand } = props;
  useEffect(() => {
    const timer = window.setTimeout(() => onLand(flight.id), flight.ms + 160 * (flight.coins - 1) + 500);
    return () => window.clearTimeout(timer);
  }, [flight.id]);
  const last = flight.coins - 1;
  return createPortal(
    <div class="coin-flight" data-testid="coin-flight" aria-hidden="true">
      {Array.from({ length: flight.coins }, (_, index) => (
        <i
          key={`${flight.id}-${index}`}
          class="coin-flight-coin"
          data-testid="coin-flight-coin"
          style={{ "--x0": `${flight.x0}px`, "--y0": `${flight.y0}px`, "--x1": `${flight.x1}px`, "--y1": `${flight.y1}px`, "--ms": `${flight.ms}ms`, "--delay": `${index * 80}ms` }}
          onAnimationEnd={index === last ? (event) => (event.animationName === "coin-flight-move" ? onLand(flight.id) : undefined) : undefined}
        >
          <Coin />
        </i>
      ))}
    </div>,
    document.body,
  );
}
