import type { Exercise } from "../engine";

/** Dieselben Bilder wie die Erfassen-Kacheln. */
export const ICON_EXERCISES = ["PUSHUP", "SQUAT", "SITUP", "PLANK", "JOG"] as const;
export type IconExercise = Exercise | "JOG";

const EXERCISE_IMAGE: { readonly [E in IconExercise]: string } = {
  PUSHUP: "/art/stil/ex-PUSHUP.webp",
  SQUAT: "/art/stil/ex-SQUAT.webp",
  SITUP: "/art/stil/ex-SITUP.webp",
  PLANK: "/art/stil/ex-PLANK.webp",
  JOG: "/art/stil/ex-JOG.webp",
};

export function exerciseImage(exercise: IconExercise): string {
  return EXERCISE_IMAGE[exercise];
}

export function ExerciseIcon(props: { exercise: IconExercise; size?: number }) {
  const size = props.size ?? 48;
  return (
    <img
      class={`exercise-icon icon-${props.exercise}`}
      src={exerciseImage(props.exercise)}
      alt=""
      width={size}
      height={size}
      aria-hidden="true"
    />
  );
}
