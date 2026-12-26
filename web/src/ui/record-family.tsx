import type { Exercise, PersonId } from "../engine";
import { recordDayText, type RecordMedal, type RecordRow } from "./sheet-model";
import { Modal } from "./stil/modal";

const MEDAL_SRC: Record<RecordMedal, string> = {
  gold: "/art/stil/pokal.webp",
  silver: "/art/stil/pokal-silber.webp",
  bronze: "/art/stil/pokal-bronze.webp",
};

/** Familienvergleich eines Rekords. Die Zeilen kommen fertig sortiert an. */
export function RecordFamily(props: {
  exercise: Exercise;
  name: string;
  rows: readonly RecordRow[];
  self: PersonId;
  onClose: () => void;
}) {
  const title = `REKORD ${props.name}`;
  return (
    <Modal banner={title} title={props.name} label={title} framed dimClass="record-layer" onClose={props.onClose}>
      <ol class="record-family" data-testid="record-family">
        {props.rows.map((row) => (
          <li
            class={row.personId === props.self ? "record-row is-self" : "record-row"}
            key={row.personId}
            data-testid={`record-row-${row.personId}`}
            data-place={row.place}
            data-amount={row.amount}
            aria-current={row.personId === props.self ? "true" : undefined}
            aria-label={`Platz ${row.place}, ${row.name ?? row.personId}, ${recordDayText(props.exercise, row.amount)}`}
          >
            {row.medal ? (
              <img src={MEDAL_SRC[row.medal]} alt="" width={28} height={28} />
            ) : (
              <span class="record-medal-gap" aria-hidden="true" />
            )}
            <span class="record-who">{row.name ?? row.personId}</span>
            <span class="record-bar" aria-hidden="true">
              <span style={{ width: `${row.bar}%` }} />
            </span>
            <span class="record-amount">{recordDayText(props.exercise, row.amount)}</span>
          </li>
        ))}
      </ol>
    </Modal>
  );
}
