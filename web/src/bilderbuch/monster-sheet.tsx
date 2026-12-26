import { PERSON_LOOK, dollVars } from "./colors";
import { dollMarkup } from "./doll";
import { foeMarkup } from "./foe-draw";
import { AREA_MONSTERS, type Species } from "../game/monsters";

export function MonsterSheet() {
  return (
    <main class="monster-sheet">
      <h1>Monsterbogen</h1>
      {AREA_MONSTERS.map((pack) => (
        <section key={pack.areaId} id={`gebiet-${pack.areaId}`} data-area={pack.areaId}>
          <h2>Gebiet {pack.areaId}</h2>
          <div class="monster-row">
            {pack.species.map((item) => (
              <Pair key={item.id} item={item} boss={false} />
            ))}
          </div>
          <h3>Boss</h3>
          <div class="monster-row">
            <Pair item={pack.boss} boss />
          </div>
        </section>
      ))}
    </main>
  );
}

function Pair(props: { item: Species; boss: boolean }) {
  const hero = dollMarkup({ look: PERSON_LOOK.Held1, id: `held-${props.item.id}`, label: "Held 1" });
  return (
    <article class="monster-pair" data-species={props.item.id}>
      <Figure label="Held" width={120} height={170} html={hero} doll />
      <Cell item={props.item} variant={0} boss={props.boss} />
      <Cell item={props.item} variant={1} boss={props.boss} />
      <b>{props.item.name}</b>
    </article>
  );
}

function Cell(props: { item: Species; variant: 0 | 1; boss: boolean }) {
  const role = props.boss ? "boss" : "leader";
  const html = foeMarkup(props.item.id, props.variant, role);
  return (
    <Figure
      label={`Variante ${props.variant + 1}`}
      width={props.boss ? 220 : 120}
      height={props.boss ? 300 : 170}
      html={html ?? slime(props.variant === 0 ? "#5bc95b" : "#4aa3e0")}
    />
  );
}

function Figure(props: { label: string; width: number; height: number; html: string; doll?: boolean }) {
  return (
    <div class="monster-fig" style={{ width: `${props.width}px`, height: `${props.height}px` }}>
      <i>{props.label}</i>
      <div
        class={props.doll ? "doll-host look-bilderbuch" : undefined}
        style={props.doll ? dollVars(PERSON_LOOK.Held1) : undefined}
        dangerouslySetInnerHTML={{ __html: props.html }}
      />
    </div>
  );
}

function slime(color: string): string {
  return `<svg class="slime" viewBox="0 0 120 100" preserveAspectRatio="xMidYMax meet"><ellipse cx="60" cy="96" rx="54" ry="5" fill="#2a2118" opacity="0.28"/><ellipse cx="60" cy="63" rx="46" ry="36" fill="${color}" stroke="#2a2118" stroke-width="4"/><circle cx="44" cy="56" r="6" fill="#2a2118"/><circle cx="74" cy="56" r="6" fill="#2a2118"/><path d="M48 72h24" fill="none" stroke="#2a2118" stroke-width="4" stroke-linecap="round"/></svg>`;
}
