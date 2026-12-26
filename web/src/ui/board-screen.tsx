import { useMemo, useState } from "preact/hooks";
import { Portrait } from "../bilderbuch/figure";
import { project, sportTotals, type GameEvent, type PersonId } from "../engine";
import type { FamilyGoalStatus, GoalId } from "../game/goals";
import { goldFound } from "../game/project-game";
import { BOARD_TABS, formatBoardValue, missionRankValue, PERIODS, rankBoard, rankMetric, shownPeriod, type BoardMetric, type PeriodKey } from "./board-model";
import { formatCompact } from "./format";
import { GoldKeyGlyph } from "./goals-panel";
import { portraitLook } from "./hero-screen-model";
import { SeriesBadge } from "./series-badge";

function DaysCalendarIcon(props: { size: number }) {
  return (
    <svg viewBox="0 0 36 36" width={props.size} height={props.size} aria-hidden="true">
      <rect x="4" y="7" width="28" height="25" rx="5" fill="#fff7e2" stroke="#2b1d12" stroke-width="2.4" />
      <path d="M5.2 12.5h25.6v-2a3.5 3.5 0 0 0-3.5-3.5H8.7a3.5 3.5 0 0 0-3.5 3.5v2Z" fill="#d94436" />
      <line x1="4" y1="13" x2="32" y2="13" stroke="#2b1d12" stroke-width="2" />
      <rect x="10" y="3.5" width="3.2" height="6" rx="1.6" fill="#fff7e2" stroke="#2b1d12" stroke-width="1.8" />
      <rect x="22.8" y="3.5" width="3.2" height="6" rx="1.6" fill="#fff7e2" stroke="#2b1d12" stroke-width="1.8" />
      <path d="M11.5 22.5l4.2 4.2 8.8-8.8" fill="none" stroke="#1e8348" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round" />
    </svg>
  );
}

export function BoardScreen(props: {
  person: PersonId;
  events: readonly GameEvent[];
  day: string;
  family: ReturnType<typeof project>;
  memberIds: readonly PersonId[];
  nameById: Readonly<Record<PersonId, string>>;
  familyGoal: FamilyGoalStatus;
  onClaimGoal: (goalId: GoalId) => void;
}) {
  const [period, setPeriod] = useState<PeriodKey>("week");
  const [metric, setMetric] = useState<BoardMetric>("days");

  const lists = useMemo(
    () =>
      props.memberIds.map((personId) => ({
        personId,
        sports: sportTotals(personId, props.events, props.day),
        gold: goldFound(props.events, personId, props.day),
        mission: missionRankValue(props.events, personId),
      })),
    [props.memberIds, props.events, props.day],
  );

  const ranked = useMemo(
    () =>
      rankBoard(
        props.memberIds
          .filter((personId) => Boolean(props.family[personId]))
          .map((personId) => ({ personId, line: props.family[personId].board })),
        period,
      ),
    [props.memberIds, props.family, period],
  );

  const activePeriod = shownPeriod(metric, period);
  const metricRows = useMemo(
    () =>
      rankMetric(
        lists.map((row) => ({
          personId: row.personId,
          value:
            metric === "xp"
              ? 0
              : metric === "days"
                ? (props.family[row.personId]?.board.activeDays[activePeriod] ?? 0)
                : metric === "mission"
                  ? row.mission
                  : metric === "gold"
                    ? row.gold[activePeriod]
                    : row.sports[metric][activePeriod],
        })),
      ),
    [lists, metric, activePeriod, props.family],
  );

  return (
    <section class="stil-screen" data-testid="screen-board" aria-label="Bestenliste">
      <h2 class="screen-title">Bestenliste</h2>
      <div class="stil-screen-body">
        {props.familyGoal.claimable ? (
          <button
            type="button"
            class="goal-claim-btn board-family-claim"
            data-testid={`goal-claim-${props.familyGoal.id}`}
            onClick={() => props.onClaimGoal(props.familyGoal.id)}
          >
            <GoldKeyGlyph />+{props.familyGoal.keyReward} · {props.familyGoal.title} abholen!
          </button>
        ) : null}
        <div class="board-tabs">
          {([1, 2] as const).map((row) => (
            <div class="board-tab-row" key={row}>
              {BOARD_TABS.filter((tab) => tab.row === row).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  class={metric === tab.id ? "wood-btn on board-tab" : "wood-btn board-tab"}
                  aria-pressed={metric === tab.id}
                  aria-label={tab.label}
                  data-testid={`board-tab-${tab.id}`}
                  onClick={() => setMetric(tab.id)}
                >
                  {tab.id === "days" ? <DaysCalendarIcon size={34} /> : <img src={tab.image} alt="" width={36} height={36} />}
                </button>
              ))}
            </div>
          ))}
        </div>
        <div class="periods" role="group" aria-label="Zeitraum">
          {(metric === "mission" ? PERIODS.filter((item) => item.id === "all") : PERIODS).map((item) => {
            const pressed = metric === "mission" ? item.id === "all" : period === item.id;
            return (
              <button
                key={item.id}
                type="button"
                class={pressed ? "wood-btn on" : "wood-btn"}
                aria-pressed={pressed}
                disabled={metric === "mission"}
                data-testid={`period-${item.id}`}
                onClick={() => {
                  if (metric !== "mission") {
                    setPeriod(item.id);
                  }
                }}
              >
                {item.label}
              </button>
            );
          })}
        </div>
        <p class="board-metric-label" data-testid="board-metric-label">
          {BOARD_TABS.find((item) => item.id === metric)?.label ?? "Aktivtage"}
        </p>
        {(metric === "xp" ? ranked : metricRows).map((row) => {
          const entry = props.family[row.personId];
          if (!entry) {
            return null;
          }
          const line = entry.board;
          const tab = BOARD_TABS.find((item) => item.id === metric);
          return (
            <article
              key={row.personId}
              class={row.personId === props.person ? "board-row mine" : "board-row"}
              data-testid={`board-${row.personId}`}
              data-rank={row.rank}
            >
              <p class="board-rank">{row.rank}</p>
              <div
                class={line.resting ? "board-face rests" : "board-face"}
                data-testid={line.resting ? `resting-${row.personId}` : undefined}
                role={line.resting ? "img" : undefined}
                aria-label={line.resting ? "ruht" : undefined}
              >
                <Portrait person={row.personId} level={line.level} look={portraitLook(entry.look)} frame="who" />
                <span class="level-pip" data-testid={`board-level-${row.personId}`}>
                  {line.level}
                </span>
              </div>
              <div class="board-who">
                <p class="board-line">{props.nameById[row.personId] ?? row.personId}</p>
                <SeriesBadge weeks={line.weeksInRow} testId={`series-${row.personId}`} />
              </div>
              {metric === "xp" && "xp" in row ? (
                <p class="board-xp" data-testid={`board-xp-${row.personId}`}>
                  {row.xp >= 10_000 ? formatCompact(row.xp) : row.xp} XP
                </p>
              ) : (
                <p class="board-pill" data-testid={`board-value-${row.personId}`}>
                  {metric === "days" ? (
                    <DaysCalendarIcon size={26} />
                  ) : (
                    <img src={tab?.image ?? ""} alt="" width={28} height={28} />
                  )}
                  {formatBoardValue(metric === "xp" ? "gold" : metric, "value" in row ? row.value : 0)}
                </p>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}
