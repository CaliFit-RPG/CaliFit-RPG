import type { DollLook } from "../bilderbuch/colors";
import { companionSvg, isFlyingCompanion } from "../bilderbuch/companions";
import { FigureStage } from "../bilderbuch/figure";
import type { GearPiece } from "../bilderbuch/gear/art";
import type { PersonId } from "../engine";
import { companionById, type CompanionId, type CompanionStage } from "../game/companions";
import { heroPose } from "./Hero-model";

/** Gewählter Stil. Die SVG-Proben bleiben außen vor. */
export const CHOSEN_LOOK = "bilderbuch" as const;

/**
 * Die einzige Stelle, die das Bild der Person zeichnet.
 * Ruhe kommt aus der Bestenliste (`board.resting`); müde bleibt eine Code-Variante ohne eigenes Bild.
 */
export function Hero(props: {
  person: PersonId;
  level: number;
  resting: boolean;
  levelUp?: boolean;
  winter?: boolean;
  look?: DollLook;
  pieces?: readonly GearPiece[];
  companion?: { readonly id: CompanionId; readonly stage: CompanionStage; readonly hasAura?: boolean } | null;
  onOpenCompanion?: () => void;
}) {
  const compDef = props.companion ? companionById(props.companion.id) : undefined;
  const flying = props.companion ? isFlyingCompanion(props.companion.id) : false;
  const hasAura = Boolean(props.companion?.hasAura);
  return (
    <div
      class="hero"
      data-person={props.person}
      data-look={CHOSEN_LOOK}
      style={compDef ? { "--comp-accent": compDef.accent } : undefined}
    >
      <p class="hero-name">{props.person}</p>
      {hasAura ? <i class="hero-stage-aura" data-testid="hero-stage-aura" aria-hidden="true" /> : null}
      <FigureStage
        person={props.person}
        level={props.level}
        state={heroPose(props.resting)}
        look={props.look}
        pieces={props.pieces}
        levelUp={props.levelUp ?? false}
        winter={props.winter}
      />
      {props.companion ? (
        <button
          type="button"
          class={`hero-companion-pet${flying ? " is-flying" : ""}${hasAura ? " has-aura" : ""}`}
          data-companion={props.companion.id}
          data-testid="hero-companion"
          aria-label={`Begleiter ${compDef?.name ?? "Begleiter"} öffnen`}
          style={compDef ? { "--comp-accent": compDef.accent } : undefined}
          onClick={props.onOpenCompanion}
        >
          {hasAura ? <i class="comp-pet-aura" aria-hidden="true" /> : null}
          <span class="comp-pet-art" dangerouslySetInnerHTML={{ __html: companionSvg(props.companion.id, props.companion.stage) }} />
        </button>
      ) : null}
    </div>
  );
}
