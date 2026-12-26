import type { ComponentChildren } from "preact";

/** Dunkle Pille mit Goldrand. Das Bild oder Symbol sitzt links, der Name steht am Element. */
export function Pill(props: { value: string; label: string; image?: string; icon?: ComponentChildren; className?: string; testId?: string }) {
  return (
    <span class={props.className ? `stil-pill ${props.className}` : "stil-pill"} data-testid={props.testId ?? "stil-pill"} role="img" aria-label={props.label}>
      {props.image ? <img src={props.image} alt="" width={38} height={38} aria-hidden="true" /> : null}
      {props.icon ? (
        <span class="stil-pill-icon" aria-hidden="true">
          {props.icon}
        </span>
      ) : null}
      <span>{props.value}</span>
    </span>
  );
}
