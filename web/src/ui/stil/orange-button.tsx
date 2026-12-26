/** Oranger Knopf. Die Schrift ist dunkel, weil Weiß auf Orange unter 4,5:1 liegt. */
export function OrangeButton(props: { label: string; image?: string; onClick?: () => void; testId?: string; disabled?: boolean; type?: "button" | "submit" }) {
  return (
    <button type={props.type ?? "button"} class="stil-orange" data-testid={props.testId ?? "stil-orange"} disabled={props.disabled} onClick={props.onClick}>
      {props.label}
      {props.image ? <img src={props.image} alt="" width={50} height={50} aria-hidden="true" /> : null}
    </button>
  );
}
