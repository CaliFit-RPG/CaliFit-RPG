import type { Exercise, FamilyProjection, GameEvent, PersonId } from "../engine";
import type { GoalId, WeeklyGoalsView } from "../game/goals";
import { dayKeyProgress } from "../game/project-game";
import { ExerciseIcon } from "./exercise-icon";
import { GoalsPanel } from "./goals-panel";
import { CaptureSubmit, SportSheet, lastAmountText } from "./sport-sheet";
import { readLastWalkAmount, type RunMode } from "./run-mode";
import { Modal } from "./stil/modal";

const EXERCISE_NAME: Record<Exercise, string> = {
  PUSHUP: "Liegestütz",
  SQUAT: "Kniebeuge",
  SITUP: "Sit-up",
  PLANK: "Plank",
  JOG: "Laufen",
};

export function CaptureModal(props: {
  person: PersonId;
  events: readonly GameEvent[];
  day: string;
  poolTenths: number;
  goals: WeeklyGoalsView;
  family: FamilyProjection;
  exercise: Exercise | null;
  amount: string;
  problem: string | null;
  really: boolean;
  submitting?: boolean;
  runMode?: RunMode;
  onRunMode?: (mode: RunMode) => void;
  onExercise: (exercise: Exercise) => void;
  onAmount: (value: string) => void;
  onSubmit: () => void;
  onConfirm: () => void;
  onClaimGoal: (goalId: GoalId) => void;
  onCloseSport: () => void;
  onClose: () => void;
}) {
  return (
    <Modal
      banner="TRAINING"
      title={props.exercise ? EXERCISE_NAME[props.exercise] : "Was hast du gemacht?"}
      label={props.exercise ? EXERCISE_NAME[props.exercise] : "Training"}
      dimClass="capture-layer"
      framed
      onClose={props.onClose}
    >
      <div class={props.exercise ? "capture-board is-picked" : "capture-board"}>
        <div class={props.exercise ? "stil-modal-title has-leading" : "stil-modal-title"}>
          {props.exercise ? (
            <button type="button" class="wood-back" aria-label="Zurück" onClick={props.onCloseSport}>
              ‹
            </button>
          ) : null}
          <span class="stil-modal-heading">{props.exercise ? EXERCISE_NAME[props.exercise] : "Was hast du gemacht?"}</span>
        </div>
        <div class="tiles">
          {(Object.keys(EXERCISE_NAME) as Exercise[]).map((id) => (
            <button
              key={id}
              type="button"
              class={`tile tile-${id}${props.exercise === id ? " on" : ""}`}
              data-testid={`tile-${id}`}
              aria-label={EXERCISE_NAME[id]}
              onClick={() => {
                props.onExercise(id);
                const prefill =
                  id === "JOG" && (props.runMode ?? "jog") === "walk"
                    ? (readLastWalkAmount(props.person) ?? "")
                    : (lastAmountText(props.events, props.person, id) ?? "");
                props.onAmount(prefill);
              }}
            >
              <ExerciseIcon exercise={id} />
              <span class="tile-caption">{EXERCISE_NAME[id]}</span>
            </button>
          ))}
        </div>
      </div>
      <div class="capture-rest">
        {props.exercise ? (
          <SportSheet
            exercise={props.exercise}
            amount={props.amount}
            problem={props.problem}
            really={props.really}
            onAmount={props.onAmount}
            onSubmit={props.onSubmit}
            events={props.events}
            person={props.person}
            day={props.day}
            poolTenths={props.poolTenths}
            runMode={props.runMode}
            onRunMode={props.onRunMode}
          />
        ) : (
          <GoalsPanel
            goals={props.goals}
            dayKeys={dayKeyProgress(props.events, props.person, props.day)}
            family={props.family}
            onClaim={props.onClaimGoal}
          />
        )}
      </div>
      {props.exercise ? (
        <CaptureSubmit
          problem={props.problem}
          really={props.really}
          submitting={props.submitting}
          onSubmit={props.onSubmit}
          onConfirm={props.onConfirm}
        />
      ) : null}
    </Modal>
  );
}
