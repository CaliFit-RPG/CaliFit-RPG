import { useEffect, useRef } from "preact/hooks";
import { companionSvg, isFlyingCompanion } from "../bilderbuch/companions";
import { areaOfStage } from "../game/areas";
import type { CompanionId, CompanionStage } from "../game/companions";
import { SCENE_LAYERS, sceneTile } from "./area-scene";
import { foeFigure } from "./foe-figure";
import { IDLE_PAUSE_MS, idleFoeIndex, shouldPause } from "./idle-scene-model";
import "./idle-scene.css";

export function Slime(props: { color: string }) {
  return (
    <svg class="slime" viewBox="0 0 120 100" preserveAspectRatio="xMidYMax meet" aria-hidden="true">
      <ellipse class="slime-shadow" cx="60" cy="96" rx="50" ry="5" fill="#2a2118" opacity="0.26" />
      <path
        class="slime-body"
        d="M16 74 C14 42 34 26 60 26 C86 26 106 42 104 74 C103 90 86 95 60 95 C34 95 17 90 16 74 Z"
        fill={props.color}
        stroke="#3a2416"
        stroke-width="3.5"
        stroke-linejoin="round"
      />
      <ellipse cx="42" cy="40" rx="12" ry="5.5" transform="rotate(-18 42 40)" fill="#fff" opacity="0.45" />
      <g class="foe-eye">
        <circle cx="44" cy="58" r="5.5" fill="#3a2416" />
        <circle cx="45.8" cy="56" r="1.8" fill="#fff" />
      </g>
      <g class="foe-eye">
        <circle cx="76" cy="58" r="5.5" fill="#3a2416" />
        <circle cx="77.8" cy="56" r="1.8" fill="#fff" />
      </g>
      <ellipse cx="34" cy="68" rx="6" ry="3.2" fill="#f3907e" opacity="0.75" />
      <ellipse cx="86" cy="68" rx="6" ry="3.2" fill="#f3907e" opacity="0.75" />
      <path d="M51 70 Q60 77 69 70" fill="none" stroke="#3a2416" stroke-width="3.2" stroke-linecap="round" />
    </svg>
  );
}

export function IdleScene(props: {
  stage: number;
  mapOpen: boolean;
  paused?: boolean;
  companion?: { readonly id: CompanionId; readonly stage: CompanionStage } | null;
}) {
  const mark = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const page = mark.current?.closest(".mission-page");
    if (!(page instanceof HTMLElement)) {
      return;
    }
    let hidden = document.hidden;
    let touchedAt = Date.now();
    let timer = 0;

    const apply = () => {
      const pause = shouldPause({
        hidden,
        overlay: props.mapOpen || props.paused === true,
        fight: false,
        idleMs: Date.now() - touchedAt,
      });
      page.classList.toggle("idle-paused", pause);
    };

    const arm = () => {
      window.clearTimeout(timer);
      const left = IDLE_PAUSE_MS - (Date.now() - touchedAt);
      if (left <= 0) {
        apply();
        return;
      }
      timer = window.setTimeout(apply, left);
    };

    const onHide = () => {
      hidden = document.hidden;
      if (!hidden) {
        touchedAt = Date.now();
      }
      apply();
      arm();
    };

    const onTouch = () => {
      touchedAt = Date.now();
      apply();
      arm();
    };

    page.addEventListener("pointerdown", onTouch);
    page.addEventListener("touchstart", onTouch, { passive: true });
    document.addEventListener("visibilitychange", onHide);
    apply();
    arm();
    return () => {
      page.classList.remove("idle-paused");
      page.removeEventListener("pointerdown", onTouch);
      page.removeEventListener("touchstart", onTouch);
      document.removeEventListener("visibilitychange", onHide);
      window.clearTimeout(timer);
    };
  }, [props.mapOpen, props.paused]);

  const areaId = areaOfStage(props.stage).id;
  const index = idleFoeIndex(props.stage);
  const foe = foeFigure(props.stage, index);
  return (
    <div class="idle-scene" ref={mark}>
      <div class="idle-bg" aria-hidden="true">
        {SCENE_LAYERS.map((layer) => (
          <div key={layer} class="idle-layer" data-layer={layer} dangerouslySetInnerHTML={{ __html: sceneTile(areaId, layer) }} />
        ))}
        <i class="idle-groundline" />
      </div>
      <div class="idle-foe" aria-hidden="true" data-index={String(index)}>
        {foe.html === null ? <Slime color={foe.color} /> : <div class="slime-slot" dangerouslySetInnerHTML={{ __html: foe.html }} />}
      </div>
      {props.companion ? (
        <div
          class={isFlyingCompanion(props.companion.id) ? "idle-companion is-flying" : "idle-companion"}
          data-testid="idle-companion"
          aria-hidden="true"
          dangerouslySetInnerHTML={{ __html: companionSvg(props.companion.id, props.companion.stage) }}
        />
      ) : null}
    </div>
  );
}
