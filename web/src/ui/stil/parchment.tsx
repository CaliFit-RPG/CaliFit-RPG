import type { ComponentChildren } from "preact";

/** Pergamentfläche mit gerissener Oberkante. */
export function Parchment(props: { children: ComponentChildren }) {
  return (
    <div class="stil-parch" data-testid="stil-parch">
      {props.children}
    </div>
  );
}
