import { Fragment } from "preact";
import { useState } from "preact/hooks";
import { Portrait } from "../bilderbuch/figure";
import type { FamilyProjection, PersonId } from "../engine";
import { requiredTrainingDays, trainingThresholdTenths } from "../engine/mechanics";
import { portraitLook } from "./hero-screen-model";
import { shieldMarks, weekCountLabel, weekCountText, type RecordMedal, type RecordRow } from "./sheet-model";
import { Modal } from "./stil/modal";

const MEDAL_SRC: Record<RecordMedal, string> = {
  gold: "/art/stil/pokal.webp",
  silver: "/art/stil/pokal-silber.webp",
  bronze: "/art/stil/pokal-bronze.webp",
};

type ShieldTab = "current" | "longest";

function FlameCrest(props: { lit: boolean }) {
  return (
    <svg class={`shield-crest${props.lit ? " is-lit" : ""}`} viewBox="0 0 64 64" width="54" height="54" aria-hidden="true">
      <circle cx="32" cy="32" r="28" fill={props.lit ? "#ffe9a8" : "#efe3c9"} stroke="#3a220f" stroke-width="3" />
      <circle cx="32" cy="32" r="22" fill={props.lit ? "#ffd369" : "#e3d3b4"} opacity="0.7" />
      <path
        d="M32 11 C24 22 17 26 19 37 C20.5 45.5 26 51 32 51 C38 51 43.5 45.5 45 37 C47 26 40 22 32 11 Z"
        fill={props.lit ? "#ff7e1b" : "#b99c74"}
        stroke="#3a220f"
        stroke-width="3"
        stroke-linejoin="round"
      />
      <path
        d="M32 24 C27.5 31 26 36 28 42 C29.5 45 31 46.5 32 46.5 C33 46.5 34.5 45 36 42 C38 36 36.5 31 32 24 Z"
        fill={props.lit ? "#ffe97d" : "#dfd1b4"}
      />
      <circle cx="24" cy="20" r="2.4" fill={props.lit ? "#fff7cf" : "transparent"} />
      <circle cx="43" cy="24" r="2" fill={props.lit ? "#fff7cf" : "transparent"} />
    </svg>
  );
}

/** Bildhafter, selbsterklärender Serie-&-Schild-Dialog mit Flammen-Bühne, Schrittstein-Pfad, Schild-Schmiede & Familienliste. */
export function ShieldFamily(props: {
  weeksInRow: number;
  qualifyingDaysThisWeek: number;
  shields: number;
  filled: number;
  level: number;
  bonus: number;
  current: readonly RecordRow[];
  longest: readonly RecordRow[];
  family?: FamilyProjection;
  self: PersonId;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<ShieldTab>("current");
  const marks = shieldMarks(props.shields);
  const reqDays = requiredTrainingDays(props.level);
  const minXp = Math.trunc(trainingThresholdTenths(props.level) / 10);
  const doneDays = Math.min(reqDays, Math.max(0, props.qualifyingDaysThisWeek));
  const weekDone = doneDays >= reqDays;
  const rows = tab === "current" ? props.current : props.longest;
  const listTestId = tab === "current" ? "shield-current" : "shield-longest";

  return (
    <Modal banner="SERIE" title="Deine Wochen-Serie" label="SCHILD" framed dimClass="record-layer shield-layer" onClose={props.onClose}>
      <section class="shield-card" data-testid="shield-guide" aria-label="Serien-Status">
        <div class="shield-stage">
          <div class="shield-streak-pill" data-testid="shield-streak">
            <FlameCrest lit={props.weeksInRow > 0} />
            <div class="shield-streak-copy">
              <strong>
                {props.weeksInRow} {props.weeksInRow === 1 ? "Woche" : "Wochen"}
              </strong>
              <span>in Folge aktiv</span>
            </div>
          </div>
          <span class={props.bonus > 0 ? "shield-bonus on" : "shield-bonus"} data-testid="shield-bonus">
            <img src="/art/stil/xp.webp" alt="" width={16} height={16} aria-hidden="true" />+{props.bonus} %
          </span>
        </div>

        <div class={`shield-week-box${weekDone ? " is-done" : ""}`} data-testid="shield-week-status">
          <div class="shield-week-head">
            <span class="shield-week-title">
              {weekDone ? "✓ Woche geschafft!" : `Diese Woche: ${doneDays} von ${reqDays} Tagen`}
            </span>
            <span class="shield-week-sub">⭐ ab {minXp} XP/Tag</span>
          </div>
          <div
            class="shield-stone-track"
            aria-label={`${doneDays} von ${reqDays} Trainingstagen diese Woche`}
          >
            {Array.from({ length: reqDays }, (_, idx) => {
              const done = idx < doneDays;
              const nextStone = !done && idx === doneDays;
              return (
                <Fragment key={idx}>
                  {idx > 0 ? <span class={done ? "shield-track-line on" : "shield-track-line"} aria-hidden="true" /> : null}
                  <span
                    class={done ? "shield-day-dot on" : nextStone ? "shield-day-dot is-next" : "shield-day-dot"}
                  >
                    {done ? "✓" : idx + 1}
                  </span>
                </Fragment>
              );
            })}
            <span class={`shield-goal-medal${weekDone ? " on" : ""}`}>
              {props.bonus >= 30 ? "🔥 Max 30%" : "🔥 +3%"}
            </span>
          </div>
        </div>

        <div class="shield-guard-box">
          <div class="shield-forge-top">
            <div class="shield-vault-slots" data-testid="shield-own" role="img" aria-label={`Schutzschilde ${props.shields} von 2`}>
              {marks.map((full, index) => (
                <span key={index} class={full ? "shield-slot is-full" : "shield-slot is-empty"}>
                  <img
                    class={full ? "shield-icon" : "shield-icon is-empty"}
                    src="/art/stil/schild.webp"
                    alt=""
                    width={32}
                    height={32}
                    data-testid={`shield-mark-${index}`}
                  />
                </span>
              ))}
              <div class="shield-vault-copy">
                <strong class="shield-count">{props.shields} / 2 Schilde</strong>
                <span>retten Pause</span>
              </div>
            </div>
            <div class="shield-equation" aria-label="4 Wochen in Folge ergeben 1 Schutzschild">
              <span class="shield-eq-pill">4× 🔥 → 🛡️</span>
              <span class="shield-progress-label">{props.filled} / 4 Wo.</span>
            </div>
          </div>
          <div class="shield-progress">
            <div class="shield-segs" aria-hidden="true">
              {[0, 1, 2, 3].map((index) => (
                <span class={index < props.filled ? "shield-seg on" : "shield-seg"} data-testid={`shield-box-${index}`} key={index} />
              ))}
            </div>
          </div>
        </div>
      </section>

      <div class="werte-tabs" role="tablist" aria-label="Serien-Rangliste">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "current"}
          class={tab === "current" ? "werte-tab on" : "werte-tab"}
          data-testid="shield-tab-current"
          onClick={() => setTab("current")}
        >
          Aktuell
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "longest"}
          class={tab === "longest" ? "werte-tab on" : "werte-tab"}
          data-testid="shield-tab-longest"
          onClick={() => setTab("longest")}
        >
          Rekord
        </button>
      </div>

      <ol class="record-family is-shield-ranks" data-testid={listTestId}>
        {rows.map((row) => {
          const entry = props.family?.[row.personId];
          return (
            <li
              class={row.personId === props.self ? "record-row is-self" : "record-row"}
              key={row.personId}
              data-testid={`${listTestId}-row-${row.personId}`}
              data-place={row.place}
              data-amount={row.amount}
              aria-current={row.personId === props.self ? "true" : undefined}
              aria-label={weekCountLabel(row.place, row.name ?? row.personId, row.amount)}
            >
              {row.medal ? (
                <img class="shield-rank-medal" src={MEDAL_SRC[row.medal]} alt="" width={24} height={24} />
              ) : (
                <span class="record-medal-gap" aria-hidden="true">{row.place}.</span>
              )}
              {entry ? (
                <span class="shield-rank-face">
                  <Portrait person={row.personId} level={entry.board.level} look={portraitLook(entry.look)} frame="who" />
                </span>
              ) : null}
              <span class="record-who">{row.name ?? row.personId}</span>
              <span class="record-bar" aria-hidden="true">
                <span style={{ width: `${row.bar}%` }} />
              </span>
              <span class="record-amount">🔥 {weekCountText(row.amount)}</span>
            </li>
          );
        })}
      </ol>
    </Modal>
  );
}
