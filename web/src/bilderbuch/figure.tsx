import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import type { DollLook } from "./colors";
import { dollVars, heldHtml, personLook, portraitAvatar, restMarkHtml, sceneHtml } from "./figure-model";
import type { GearPiece } from "./gear/art";
import { gearSlots } from "./gear/wear";
import { createSparks, paintLevelUp } from "./levelup";
import { LEVEL_UP_MS, gearTier, heldPose, type FigureState, type PersonName } from "./model";
import "./bilderbuch.css";

function tone(person: PersonName): string {
  return `tone-${person}`;
}

export function Portrait(props: { person: PersonName; level: number; look?: DollLook; frame?: "who" }) {
  const look = props.look ?? personLook(props.person);
  const avatar = portraitAvatar(props.person, look);
  return (
    <div class={`portrait look-bilderbuch ${tone(props.person)}`} data-tier={gearTier(props.level)} data-clothes="einfach" data-frame={props.frame ?? avatar.frame}>
      <div class="doll-host" style={dollVars(look)} dangerouslySetInnerHTML={{ __html: avatar.html }} />
    </div>
  );
}

export function LevelUpCanvas(props: { frozen: number | null; loop: boolean; onDone: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { frozen, loop, onDone } = props;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return;
    }
    const sparks = createSparks();
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    let timer = 0;
    let stopped = false;
    let sized = false;

    const ensureSize = (): { w: number; h: number } | null => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width < 2 || rect.height < 2) {
        return null;
      }
      if (!sized) {
        const dpr = Math.min(window.devicePixelRatio || 1, 3);
        canvas.width = Math.max(1, Math.round(rect.width * dpr));
        canvas.height = Math.max(1, Math.round(rect.height * dpr));
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        sized = true;
      }
      return { w: rect.width, h: rect.height };
    };

    const finishLater = () => {
      timer = window.setTimeout(() => {
        if (!stopped) {
          onDone();
        }
      }, 80);
    };

    if (frozen !== null || reduced) {
      const draw = () => {
        if (stopped) {
          return;
        }
        const size = ensureSize();
        if (!size) {
          raf = requestAnimationFrame(draw);
          return;
        }
        paintLevelUp(ctx, size.w, size.h, frozen ?? 0.5, sparks, reduced);
        canvas.dataset.frames = "1";
        canvas.dataset.motion = reduced ? "still" : "frozen";
      };
      draw();
      if (reduced && frozen === null) {
        timer = window.setTimeout(() => {
          if (!stopped) {
            onDone();
          }
        }, LEVEL_UP_MS);
      }
      return () => {
        stopped = true;
        cancelAnimationFrame(raf);
        window.clearTimeout(timer);
      };
    }

    let origin = 0;
    let frames = 0;
    let reported = false;
    const step = (now: number) => {
      if (stopped) {
        return;
      }
      if (document.hidden) {
        canvas.classList.add("is-paused");
        return;
      }
      canvas.classList.remove("is-paused");
      const size = ensureSize();
      if (!size) {
        raf = requestAnimationFrame(step);
        return;
      }
      if (origin === 0) {
        origin = now;
      }
      const elapsed = now - origin;
      frames += 1;
      const progress = loop ? (elapsed % LEVEL_UP_MS) / LEVEL_UP_MS : Math.min(1, elapsed / LEVEL_UP_MS);
      paintLevelUp(ctx, size.w, size.h, progress, sparks, false);
      if (!reported && elapsed >= LEVEL_UP_MS) {
        canvas.dataset.fps = ((frames * 1000) / elapsed).toFixed(1);
        canvas.dataset.frames = String(frames);
        reported = true;
      }
      if (loop || elapsed < LEVEL_UP_MS) {
        raf = requestAnimationFrame(step);
      } else {
        finishLater();
      }
    };
    raf = requestAnimationFrame(step);
    const onHide = () => {
      if (!document.hidden && !stopped) {
        cancelAnimationFrame(raf);
        raf = requestAnimationFrame(step);
      }
    };
    document.addEventListener("visibilitychange", onHide);
    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onHide);
    };
  }, [frozen, loop, onDone]);

  return <canvas ref={canvasRef} class="fx" data-testid="levelup-canvas" aria-hidden="true" />;
}

export function FigureStage(props: {
  person: PersonName;
  level: number;
  state: FigureState;
  look?: DollLook;
  pieces?: readonly GearPiece[];
  levelUp?: boolean;
  winter?: boolean;
  frozen?: number | null;
  loop?: boolean;
  onDone?: () => void;
}) {
  const pose = heldPose(props.state);
  const look = props.look ?? personLook(props.person);
  const gear = props.pieces && props.pieces.length > 0 ? gearSlots(props.pieces, look.sex, true) : undefined;
  const [fxOn, setFxOn] = useState(Boolean(props.levelUp));
  const onDone = props.onDone;
  const stop = useCallback(() => {
    setFxOn(false);
    onDone?.();
  }, [onDone]);
  const showFx = Boolean(props.levelUp) && fxOn;

  return (
    <div class={`stage look-bilderbuch ${tone(props.person)}`} data-pose={pose} data-winter={props.winter ? "1" : undefined}>
      <div class="stage-bg" dangerouslySetInnerHTML={{ __html: sceneHtml(props.winter) }} />
      {props.winter ? (
        <div class="stage-snow" aria-hidden="true">
          {Array.from({ length: 10 }, (_, idx) => (
            <i key={idx} class={`flake s-${idx + 1}`} />
          ))}
        </div>
      ) : null}
      {showFx ? <LevelUpCanvas frozen={props.frozen ?? null} loop={props.loop ?? false} onDone={stop} /> : null}
      <div
        class={`figure ${tone(props.person)}`}
        data-person={props.person}
        data-tier={gearTier(props.level)}
        data-clothes="einfach"
        data-sex={look.sex}
        data-hair={look.hair}
        data-state={props.state}
        data-pose={pose}
      >
        <div
          class="doll-host"
          style={dollVars(look)}
          dangerouslySetInnerHTML={{ __html: heldHtml(props.person, props.state, look, gear) }}
        />
        {props.state === "muede" ? (
          <>
            <span class="sweat sweat-a" aria-hidden="true" />
            <span class="sweat sweat-b" aria-hidden="true" />
          </>
        ) : null}
        {props.state === "ruht" ? <div class="rest-mark" dangerouslySetInnerHTML={{ __html: restMarkHtml() }} /> : null}
      </div>
    </div>
  );
}
