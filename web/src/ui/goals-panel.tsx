import { Portrait } from "../bilderbuch/figure";
import { EXERCISE_ORDER, type Exercise, type FamilyProjection } from "../engine";
import type { DailyGoalId, DailyGoalStatus, ExerciseSetProgress, FamilyGoalStatus, GoalId, PersonalWeeklyGoalStatus, WeeklyGoalsView } from "../game/goals";
import { DAILY_KEY_JOG_MINUTES, type DayKeyProgress } from "../game/project-game";
import { ExerciseIcon } from "./exercise-icon";
import { formatCompact } from "./format";
import { portraitLook } from "./hero-screen-model";
import { formatJog } from "./sport-amount";
import "./goals-panel.css";

const DAILY_EXERCISE: Partial<Record<DailyGoalId, Exercise>> = {
  "daily-pushup": "PUSHUP",
  "daily-squat": "SQUAT",
  "daily-situp": "SITUP",
  "daily-plank": "PLANK",
  "daily-jog": "JOG",
};

function DualExerciseIcon(props: { left: Exercise; right: Exercise }) {
  return (
    <span class="goal-dual-icon" data-testid="goal-dual-icon" aria-hidden="true">
      <span class="goal-dual-half is-left">
        <ExerciseIcon exercise={props.left} size={14} />
      </span>
      <span class="goal-dual-half is-right">
        <ExerciseIcon exercise={props.right} size={14} />
      </span>
    </span>
  );
}

const EXERCISE_LABEL: Record<Exercise, string> = {
  PUSHUP: "Liegestütz",
  SQUAT: "Kniebeuge",
  SITUP: "Sit-up",
  PLANK: "Plank",
  JOG: "Laufen",
};

function ExerciseBreakdownStrip({ items }: { items: readonly ExerciseSetProgress[] }) {
  return (
    <div class="goal-breakdown" data-testid="goal-breakdown" aria-label="Fortschritt je Übung">
      {items.map((item) => {
        const done = item.count >= item.target;
        const partial = !done && item.count > 0;
        const cls = done ? "goal-bd-chip is-done" : partial ? "goal-bd-chip is-partial" : "goal-bd-chip";
        return (
          <span
            key={item.exercise}
            class={cls}
            data-testid={`goal-bd-${item.exercise}`}
            aria-label={`${EXERCISE_LABEL[item.exercise]}: ${Math.min(item.count, item.target)} von ${item.target}`}
          >
            <ExerciseIcon exercise={item.exercise} size={14} />
            <span class="goal-bd-val">{done ? "✓" : item.target === 1 ? "0" : `${item.count}/${item.target}`}</span>
          </span>
        );
      })}
    </div>
  );
}

export function CoinGlyph() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="10" fill="#f6c438" stroke="#3a220f" stroke-width="2.4" />
      <circle cx="12" cy="12" r="6" fill="#ffe17d" />
    </svg>
  );
}

/** Einheitlicher goldener Schlüssel (identisch zu Missionen & Belohnungsblatt). */
export function GoldKeyGlyph() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="8" cy="12" r="5" fill="#f6c438" stroke="#3a220f" stroke-width="2.2" />
      <circle cx="8" cy="12" r="2" fill="#fff8e8" />
      <path d="M13 12h8M18 12v3M21 12v4" stroke="#3a220f" stroke-width="2.4" stroke-linecap="round" />
    </svg>
  );
}

export function GoalIcon({ id }: { id: GoalId }) {
  const dailyEx = DAILY_EXERCISE[id as DailyGoalId];
  if (dailyEx !== undefined) {
    return <ExerciseIcon exercise={dailyEx} size={26} />;
  }
  if (id === "daily-xp" || id === "personal-xp") {
    return <img src="/art/stil/xp.webp" alt="" width={24} height={24} />;
  }
  if (id === "daily-all") {
    return (
      <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
        <rect x="3" y="4" width="18" height="16" rx="3" fill="#fff2c6" stroke="#3a220f" stroke-width="2" />
        <path d="m7 9.5 1.8 1.8L12 8M14 9.5h4M7 15l1.8 1.8L12 13.5M14 15h4" fill="none" stroke="#1e8348" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
    );
  }
  if (id === "daily-variety" || id === "daily-all5" || id === "personal-variety") {
    return (
      <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="7.5" cy="9" r="4.2" fill="#f59c1a" stroke="#3a220f" stroke-width="1.8" />
        <circle cx="16.5" cy="9" r="4.2" fill="#46a84c" stroke="#3a220f" stroke-width="1.8" />
        <circle cx="12" cy="16" r="4.2" fill="#4299e1" stroke="#3a220f" stroke-width="1.8" />
      </svg>
    );
  }
  if (id.startsWith("family-")) {
    return (
      <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
        <path
          d="M12 3 4 9.5V20a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V9.5L12 3Z"
          fill="#f6c438"
          stroke="#3a220f"
          stroke-width="2.2"
          stroke-linejoin="round"
        />
        <path
          d="M12 17.5c-2.6-1.8-4-3.2-4-4.8a2.2 2.2 0 0 1 4-1.2 2.2 2.2 0 0 1 4 1.2c0 1.6-1.4 3-4 4.8Z"
          fill="#e25241"
          stroke="#3a220f"
          stroke-width="1.5"
          stroke-linejoin="round"
        />
      </svg>
    );
  }
  if (id === "personal-strength") {
    return <DualExerciseIcon left="PUSHUP" right="SQUAT" />;
  }
  if (id === "personal-days" || id === "personal-combos") {
    return (
      <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
        <rect x="3" y="5" width="18" height="16" rx="3" fill="#fff2c6" stroke="#3a220f" stroke-width="2.2" />
        <path d="M3 10h18M8 3v4M16 3v4" stroke="#3a220f" stroke-width="2.2" stroke-linecap="round" />
        <path d="m8.5 15 2.2 2.2L15.8 12" fill="none" stroke="#1e8348" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
    );
  }
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="m12 3 2.5 5.4 6 .7-4.5 4 1.2 5.9L12 16l-5.2 3 1.2-5.9-4.5-4 6-.7L12 3Z"
        fill="#f6c438"
        stroke="#3a220f"
        stroke-width="2"
        stroke-linejoin="round"
      />
    </svg>
  );
}

function pct(current: number, target: number): number {
  if (target <= 0) {
    return 100;
  }
  return Math.max(0, Math.min(100, Math.round((current / target) * 100)));
}

function formatGold(gold: number): string {
  return gold >= 10_000 ? formatCompact(gold) : String(gold);
}

function ScopeGlyph({ scope }: { scope: "keys" | "daily" | "weekly" | "family" }) {
  if (scope === "keys") {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="8" cy="12" r="5" fill="#ffe17d" stroke="#fff8e8" stroke-width="1.8" />
        <circle cx="8" cy="12" r="2" fill="#7d4502" />
        <path d="M13 12h8M18 12v3M21 12v4" stroke="#fff8e8" stroke-width="2.2" stroke-linecap="round" />
      </svg>
    );
  }
  if (scope === "daily") {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="5" fill="#ffe17d" stroke="#fff8e8" stroke-width="1.8" />
        <path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M18.7 5.3l-1.8 1.8M7.1 16.9l-1.8 1.8" stroke="#ffe17d" stroke-width="2.2" stroke-linecap="round" />
      </svg>
    );
  }
  if (scope === "weekly") {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
        <rect x="3" y="5" width="18" height="16" rx="3" fill="none" stroke="#fff8e8" stroke-width="2.2" />
        <path d="M3 10h18M8 2.5v4M16 2.5v4" stroke="#fff8e8" stroke-width="2.2" stroke-linecap="round" />
      </svg>
    );
  }
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 3 4 9.5V20a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V9.5L12 3Z" fill="none" stroke="#fff8e8" stroke-width="2.2" stroke-linejoin="round" />
      <path d="M12 17c-2.2-1.5-3.4-2.7-3.4-4a1.8 1.8 0 0 1 3.4-.9 1.8 1.8 0 0 1 3.4.9c0 1.3-1.2 2.5-3.4 4Z" fill="#ffe17d" />
    </svg>
  );
}

export function DailyKeysCard(props: { keys: DayKeyProgress; daily: DailyGoalStatus }) {
  const { keys, daily } = props;
  const slot1Done = keys.earnedToday >= 1;
  const slot2Done = keys.earnedToday >= 2;
  const slot3Done = keys.dailyClaimed || daily.claimed;
  const slot3Ready = !slot3Done && daily.claimable;
  const slots = [
    {
      id: 1,
      done: slot1Done,
      ready: false,
      label: "1 Übung",
      value: slot1Done ? "✓" : `${Math.min(1, keys.exercisesWith3Sets)}/1`,
    },
    {
      id: 2,
      done: slot2Done,
      ready: false,
      label: "3 Übungen",
      value: slot2Done ? "✓" : `${Math.min(3, keys.exercisesWith3Sets)}/3`,
    },
    {
      id: 3,
      done: slot3Done,
      ready: slot3Ready,
      label: "Tagesziele",
      value: slot3Done ? "✓" : slot3Ready ? "Bereit" : `${Math.min(daily.current, daily.target)}/${daily.target}`,
    },
  ] as const;

  return (
    <section class="goal-card is-keys" data-testid="daily-keys-card" aria-label="Heute: Tagesschlüssel">
      <div class="goal-band is-keys">
        <div class="goal-band-title">
          <ScopeGlyph scope="keys" />
          <span class="goal-band-eyebrow">Heute</span>
          <span class="goal-band-sep" aria-hidden="true">·</span>
          <h3 class="goal-band-name">Tagesschlüssel</h3>
        </div>
        <span class="goal-band-count" data-testid="daily-keys-count">
          {keys.totalToday}/3
        </span>
      </div>
      <div class="goal-body">
        <div class="daily-key-slots" data-testid="daily-key-slots">
          {slots.map((slot) => (
            <div
              key={slot.id}
              class={`daily-key-slot${slot.done ? " is-done" : slot.ready ? " is-ready" : ""}`}
              data-testid={`daily-key-slot-${slot.id}`}
            >
              <span class="daily-key-slot-icon">
                <GoldKeyGlyph />
              </span>
              <span class="daily-key-slot-label">{slot.label}</span>
              <span class="daily-key-slot-val">{slot.value}</span>
            </div>
          ))}
        </div>
        <div class="goal-breakdown daily-key-breakdown" data-testid="daily-key-breakdown" aria-label="Schlüssel-Fortschritt je Übung">
          {EXERCISE_ORDER.map((exercise) => {
            const sets = keys.setsByExercise[exercise];
            const isJog = exercise === "JOG";
            const done = isJog ? sets >= 3 || keys.jogMinutes >= DAILY_KEY_JOG_MINUTES : sets >= 3;
            const partial = !done && (isJog ? keys.jogMinutes > 0 || sets > 0 : sets > 0);
            const cls = done ? "goal-bd-chip is-done" : partial ? "goal-bd-chip is-partial" : "goal-bd-chip";
            const val = done
              ? "✓"
              : isJog
                ? `${Math.floor(keys.jogMinutes)}/${DAILY_KEY_JOG_MINUTES}m`
                : `${sets}/3`;
            const ariaLabel = isJog
              ? `Laufen: ${Math.floor(keys.jogMinutes)} von ${DAILY_KEY_JOG_MINUTES} Min. oder ${Math.min(sets, 3)} von 3 Sätzen`
              : `${EXERCISE_LABEL[exercise]}: ${Math.min(sets, 3)} von 3 Sätzen`;
            return (
              <span key={exercise} class={cls} data-testid={`daily-key-ex-${exercise}`} aria-label={ariaLabel}>
                <ExerciseIcon exercise={exercise} size={14} />
                <span class="goal-bd-val">{val}</span>
              </span>
            );
          })}
        </div>
        <div class="daily-key-rule" data-testid="daily-key-rule">
          <span>3 Sätze oder</span>
          <ExerciseIcon exercise="JOG" size={14} />
          <span>10 Min. = 1 Übung ✓</span>
        </div>
      </div>
    </section>
  );
}

export function DailyGoalCard(props: {
  goal: DailyGoalStatus;
  onClaim?: (goalId: GoalId) => void;
  compact?: boolean;
}) {
  const { goal } = props;
  const shownCurrent = Math.min(goal.current, goal.target);
  return (
    <section
      class={`goal-card is-daily${goal.claimable ? " is-ready" : ""}${props.compact ? " is-compact" : ""}`}
      data-testid="goal-daily-card"
      aria-label={`Heute: ${goal.title}`}
    >
      <div class="goal-band is-daily">
        <div class="goal-band-title">
          <ScopeGlyph scope="daily" />
          <span class="goal-band-eyebrow">Heute</span>
          <span class="goal-band-sep" aria-hidden="true">·</span>
          <h3 class="goal-band-name">{goal.title}</h3>
        </div>
        <span class="goal-band-count" data-testid="goal-daily-progress">
          {shownCurrent}/{goal.target}
        </span>
      </div>
      <div class="goal-body">
        <div class="goal-subtasks" data-testid="goal-daily-tasks">
          {goal.tasks.map((task) => {
            const shown = Math.min(task.current, task.target);
            const jogHasSec = task.id === "daily-jog" && Math.round(shown * 60) % 60 !== 0;
            const ariaNow = task.id === "daily-jog" ? Math.round(shown * 100) / 100 : shown;
            const countText = task.done
              ? "✓"
              : jogHasSec
                ? `${formatJog(shown)}/${task.target}m`
                : `${task.id === "daily-jog" ? Math.round(shown) : shown}/${task.target}`;
            return (
              <div key={task.id} class={`goal-subtask${task.done ? " is-done" : ""}`} data-testid={`goal-daily-task-${task.id}`}>
                <span class="goal-subtask-icon">
                  <GoalIcon id={task.id} />
                </span>
                <div class="goal-subtask-main">
                  <div class="goal-subtask-top">
                    <span class="goal-subtask-title">{task.title}</span>
                    <span class="goal-subtask-count">{countText}</span>
                  </div>
                  <div class="goal-bar is-slim" role="progressbar" aria-valuemin={0} aria-valuemax={task.target} aria-valuenow={ariaNow}>
                    <div class={`goal-bar-fill${task.done ? " is-done" : ""}`} style={{ width: `${pct(task.current, task.target)}%` }} />
                  </div>
                  {task.breakdown ? <ExerciseBreakdownStrip items={task.breakdown} /> : null}
                </div>
              </div>
            );
          })}
        </div>
        <div class="goal-daily-foot">
          <div class="goal-rewards">
            {goal.claimable && props.onClaim ? (
              <button
                type="button"
                class="goal-claim-btn"
                data-testid="goal-claim-daily"
                onClick={() => props.onClaim?.(goal.id)}
              >
                <GoldKeyGlyph />+{goal.keyReward} · Abholen
              </button>
            ) : goal.claimed ? (
              <span class="goal-pill is-claimed" data-testid="goal-claimed-daily">
                ✓
              </span>
            ) : (
              <>
                <span class="goal-pill is-key" aria-label={`+${goal.keyReward} Schlüssel`}>
                  <GoldKeyGlyph />
                  +{goal.keyReward}
                </span>
                <span class="goal-pill" aria-label={`+${goal.goldReward} Gold`}>
                  <CoinGlyph />
                  +{formatGold(goal.goldReward)}
                </span>
              </>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

export function FamilyGoalCard(props: {
  goal: FamilyGoalStatus;
  family: FamilyProjection;
  onClaim: (goalId: GoalId) => void;
}) {
  const { goal } = props;
  const shownCurrent = Math.min(goal.current, goal.target);
  return (
    <section
      class={`goal-card is-family${goal.claimable ? " is-ready" : ""}`}
      data-testid="goal-family-card"
      aria-label={`Familie: ${goal.title}`}
    >
      <div class="goal-band is-family">
        <div class="goal-band-title">
          <ScopeGlyph scope="family" />
          <span class="goal-band-eyebrow">Familie</span>
          <span class="goal-band-sep" aria-hidden="true">·</span>
          <h3 class="goal-band-name">{goal.title}</h3>
        </div>
        <span class="goal-band-count" data-testid="goal-family-progress">
          {shownCurrent}/{goal.target} {goal.unit}
        </span>
      </div>
      <div class="goal-body">
        <div
          class="goal-bar"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={goal.target}
          aria-valuenow={shownCurrent}
        >
          <div class={`goal-bar-fill${goal.done ? " is-done" : ""}`} style={{ width: `${pct(goal.current, goal.target)}%` }} />
        </div>
        <div class="goal-family-foot">
          <div class="goal-contributors" aria-label="Familienbeiträge">
            {goal.contributors.map((contributor) => {
              const entry = props.family[contributor.personId];
              return (
                <span
                  key={contributor.personId}
                  class={`goal-pip${contributor.count > 0 ? "" : " is-idle"}`}
                  role="img"
                  aria-label={`${contributor.name}: ${contributor.count} ${goal.unit}`}
                  data-testid={`goal-contributor-${contributor.personId}`}
                >
                  <Portrait
                    person={contributor.personId}
                    level={entry?.board.level ?? 1}
                    look={portraitLook(entry?.look ?? null)}
                    frame="who"
                  />
                  {contributor.count > 0 ? (
                    <span class="goal-pip-days" aria-hidden="true">
                      {contributor.count}
                    </span>
                  ) : null}
                </span>
              );
            })}
          </div>
          <div class="goal-rewards">
            {goal.claimable ? (
              <button
                type="button"
                class="goal-claim-btn"
                data-testid={`goal-claim-${goal.id}`}
                onClick={() => props.onClaim(goal.id)}
              >
                <GoldKeyGlyph />+{goal.keyReward} · Abholen
              </button>
            ) : goal.claimed ? (
              <span class="goal-pill is-claimed" data-testid={`goal-claimed-${goal.id}`}>
                ✓
              </span>
            ) : (
              <>
                <span class="goal-pill is-key" aria-label={`+${goal.keyReward} Schlüssel`}>
                  <GoldKeyGlyph />
                  +{goal.keyReward}
                </span>
                <span class="goal-pill" aria-label={`+${goal.goldReward} Gold`}>
                  <CoinGlyph />
                  +{formatGold(goal.goldReward)}
                </span>
              </>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

function WeeklyGoalsCard(props: { goal: PersonalWeeklyGoalStatus; onClaim: (goalId: GoalId) => void }) {
  const { goal } = props;
  const shownCurrent = Math.min(goal.current, goal.target);
  return (
    <section
      class={`goal-card is-weekly${goal.claimable ? " is-ready" : ""}`}
      data-testid="goal-weekly-card"
      aria-label={`Diese Woche: ${goal.title}`}
    >
      <div class="goal-band is-weekly">
        <div class="goal-band-title">
          <ScopeGlyph scope="weekly" />
          <span class="goal-band-eyebrow">Woche</span>
          <span class="goal-band-sep" aria-hidden="true">·</span>
          <h3 class="goal-band-name">{goal.title}</h3>
        </div>
        <span class="goal-band-count" data-testid="goal-weekly-progress">
          {shownCurrent}/{goal.target}
        </span>
      </div>
      <div class="goal-body">
        <div class="goal-subtasks" data-testid="goal-weekly-tasks">
          {goal.tasks.map((task) => {
            const shown = Math.min(task.current, task.target);
            return (
              <div
                key={task.id}
                class={`goal-subtask${task.done ? " is-done" : ""}`}
                data-testid={`goal-row-${task.id}`}
              >
                <span class="goal-subtask-icon goal-icon">
                  <GoalIcon id={task.id} />
                </span>
                <div class="goal-subtask-main">
                  <div class="goal-subtask-top">
                    <span class="goal-subtask-title">{task.title}</span>
                    <span class="goal-subtask-count" data-testid={`goal-progress-${task.id}`}>
                      {task.done ? "✓" : `${shown}/${task.target}`}
                    </span>
                  </div>
                  <div
                    class="goal-bar is-slim"
                    role="progressbar"
                    aria-valuemin={0}
                    aria-valuemax={task.target}
                    aria-valuenow={shown}
                  >
                    <div class={`goal-bar-fill${task.done ? " is-done" : ""}`} style={{ width: `${pct(task.current, task.target)}%` }} />
                  </div>
                  {task.breakdown ? <ExerciseBreakdownStrip items={task.breakdown} /> : null}
                </div>
              </div>
            );
          })}
        </div>
        <div class="goal-daily-foot">
          <div class="goal-rewards">
            {goal.claimable ? (
              <button
                type="button"
                class="goal-claim-btn"
                data-testid="goal-claim-weekly"
                onClick={() => props.onClaim(goal.id)}
              >
                <GoldKeyGlyph />+{goal.keyReward} · Abholen
              </button>
            ) : goal.claimed ? (
              <span class="goal-pill is-claimed" data-testid="goal-claimed-weekly">
                ✓
              </span>
            ) : (
              <>
                <span class="goal-pill is-key" aria-label={`+${goal.keyReward} Schlüssel`}>
                  <GoldKeyGlyph />
                  +{goal.keyReward}
                </span>
                <span class="goal-pill" aria-label={`+${goal.goldReward} Gold`}>
                  <CoinGlyph />
                  +{formatGold(goal.goldReward)}
                </span>
              </>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

export function GoalsPanel(props: {
  goals: WeeklyGoalsView;
  dayKeys?: DayKeyProgress;
  family: FamilyProjection;
  onClaim: (goalId: GoalId) => void;
}) {
  return (
    <div class="goals-panel" data-testid="goals-panel">
      {props.dayKeys ? <DailyKeysCard keys={props.dayKeys} daily={props.goals.daily} /> : null}
      <DailyGoalCard goal={props.goals.daily} onClaim={props.onClaim} />
      <WeeklyGoalsCard goal={props.goals.weekly} onClaim={props.onClaim} />
      <FamilyGoalCard goal={props.goals.family} family={props.family} onClaim={props.onClaim} />
    </div>
  );
}
