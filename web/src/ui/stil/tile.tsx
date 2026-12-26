/** Dunkle Kachel mit Goldrand. Aktiv bekommt einen goldenen Ring. */
export function Tile(props: { label: string; image?: string; active?: boolean }) {
  return (
    <div class={props.active ? "stil-tile on" : "stil-tile"} data-testid={props.active ? "stil-tile-on" : "stil-tile"}>
      {props.image ? <img src={props.image} alt="" width={56} height={56} loading="lazy" aria-hidden="true" /> : null}
      <span>{props.label}</span>
    </div>
  );
}
