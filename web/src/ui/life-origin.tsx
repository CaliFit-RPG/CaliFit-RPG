import { formatCompact } from "./format";
import { lifeOriginLabel } from "./sheet-model";

/** Ruhige 1-Zeilen-Herkunft des Grundlebens im Attribute-Tab. */
export function LifeOrigin(props: { level: number; endurance: number; defense?: number; lifePoints: number }) {
  const label = lifeOriginLabel(props.level, props.endurance, props.lifePoints, props.defense);
  const shown = props.lifePoints >= 10_000 ? formatCompact(props.lifePoints) : String(props.lifePoints);
  return (
    <p class="life-origin" data-testid="life-origin" role="img" aria-label={label}>
      <span class="life-origin-label">Grundleben</span>
      <span class="life-origin-formula" aria-hidden="true">
        {props.defense !== undefined ? (
          <>
            (St. {props.level} + AUS {props.endurance}) × 10 + VER {props.defense} × 4 = <strong>{shown}</strong>
          </>
        ) : (
          <>
            (St. {props.level} + Ausdauer {props.endurance}) × 10 = <strong>{shown}</strong>
          </>
        )}
      </span>
    </p>
  );
}
