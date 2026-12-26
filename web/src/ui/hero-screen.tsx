import { useMemo } from "preact/hooks";
import type { ComponentChildren } from "preact";
import { CC, EC, HC, HAIR_NAMES, dollVars } from "../bilderbuch/colors";
import { dollMarkup } from "../bilderbuch/doll";
import { FigureStage } from "../bilderbuch/figure";
import { WHO_BOX } from "../bilderbuch/figure-model";
import { displayXp, projectPerson, type GameEvent, type LookChoice, type PersonId } from "../engine";
import { HERO_TABS, dollFromChoice, withSex, type HeroTab } from "./hero-screen-model";

const TAB_WORD: Record<HeroTab, string> = {
  haar: "Haar",
  augen: "Augen",
  hemd: "Hemd",
  hose: "Hose",
  schuhe: "Schuhe",
};

function HeroTabIcon(props: { tab: HeroTab }) {
  switch (props.tab) {
    case "haar":
      return (
        <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">
          <circle cx="5.5" cy="14.5" r="2.6" fill="none" stroke="currentColor" stroke-width="2" />
          <circle cx="14.5" cy="14.5" r="2.6" fill="none" stroke="currentColor" stroke-width="2" />
          <path d="M7.5 12.5 L15.5 3.5 M12.5 12.5 L4.5 3.5" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
        </svg>
      );
    case "augen":
      return (
        <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">
          <path d="M2 10 Q10 3.5 18 10 Q10 16.5 2 10 Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" />
          <circle cx="10" cy="10" r="2.6" fill="currentColor" />
        </svg>
      );
    case "hemd":
      return (
        <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">
          <path d="M6.5 3.5 L10 6 L13.5 3.5 L17.5 6.5 L15.5 10 L14 9 V16.5 H6 V9 L4.5 10 L2.5 6.5 Z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" />
        </svg>
      );
    case "hose":
      return (
        <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">
          <path d="M5.5 3.5 H14.5 L15.5 16.5 H11.5 L10 9.5 L8.5 16.5 H4.5 Z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" />
        </svg>
      );
    case "schuhe":
      return (
        <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">
          <path d="M4 5.5 H9.5 V10.5 L15.5 12.5 C16.8 13 17 15.5 15.5 15.5 H4 Z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" />
        </svg>
      );
  }
}

const CLOTH: Record<"hemd" | "hose" | "schuhe", keyof LookChoice> = {
  hemd: "top",
  hose: "pants",
  schuhe: "shoes",
};

export function HeroScreen(props: {
  person: PersonId;
  events: readonly GameEvent[];
  day: string;
  choice: LookChoice;
  tab: HeroTab;
  moment: boolean;
  onChange: (choice: LookChoice) => void;
  onTab: (tab: HeroTab) => void;
  onDone: () => void;
}) {
  const doll = useMemo(() => dollFromChoice(props.choice), [props.choice]);
  const xp = useMemo(
    () => displayXp(projectPerson(props.person, props.events, props.day).lifetimeTenths),
    [props.person, props.events, props.day],
  );
  return (
    <section class="hero-screen" data-testid="hero-screen" aria-label="Dein Held">
      <div class="hero-wood">
        <p class="hero-banner">DEIN HELD</p>
        <div class="hero-parchment">
          <div class="hero-live" data-testid="hero-live">
            <FigureStage person={props.person} level={1} state="frisch" look={doll} />
          </div>
          {props.moment ? (
            <p class="hero-xp" data-testid="hero-moment">
              {xp} XP
            </p>
          ) : (
            <>
              <div class="hero-tabs" role="tablist" aria-label="Aussehen">
                {HERO_TABS.map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    class="hero-tab"
                    role="tab"
                    data-testid={`hero-tab-${tab}`}
                    aria-selected={props.tab === tab}
                    onClick={() => props.onTab(tab)}
                  >
                    <HeroTabIcon tab={tab} />
                    {TAB_WORD[tab]}
                  </button>
                ))}
              </div>
              <div class="hero-panel">{panel(props)}</div>
              <button type="button" class="hero-done" data-testid="hero-done" onClick={props.onDone}>
                Fertig
              </button>
            </>
          )}
        </div>
      </div>
    </section>
  );
}

function panel(props: {
  choice: LookChoice;
  tab: HeroTab;
  onChange: (choice: LookChoice) => void;
}): ComponentChildren {
  if (props.tab === "haar") {
    return (
      <>
        <div class="hero-row">
          <button type="button" class="hero-sex" data-testid="hero-sex-m" aria-pressed={props.choice.sex === "m"} aria-label="männlich" onClick={() => props.onChange(withSex(props.choice, "m"))}>
            ♂
          </button>
          <button type="button" class="hero-sex" data-testid="hero-sex-w" aria-pressed={props.choice.sex === "w"} aria-label="weiblich" onClick={() => props.onChange(withSex(props.choice, "w"))}>
            ♀
          </button>
        </div>
        <div class="hero-row">
          {HAIR_NAMES[props.choice.sex].map((name, index) => {
            const hair = index as 0 | 1 | 2 | 3 | 4;
            const tile = dollFromChoice({ ...props.choice, hair });
            return (
              <button
                key={name}
                type="button"
                class="hero-tile"
                data-testid={`hero-hair-${index}`}
                aria-pressed={props.choice.hair === index}
                aria-label={name}
                onClick={() => props.onChange({ ...props.choice, hair })}
              >
                <span class="hero-mini" style={dollVars(tile)} dangerouslySetInnerHTML={{ __html: dollMarkup({ look: tile, id: `tile-${props.choice.sex}-${index}`, label: "", viewBox: WHO_BOX }) }} />
              </button>
            );
          })}
        </div>
        {swatches("Haarfarbe", HC, props.choice.hairColor, (hairColor) => props.onChange({ ...props.choice, hairColor }), "hero-hc")}
      </>
    );
  }
  if (props.tab === "augen") {
    return swatches("Augen", EC, props.choice.eyeColor, (eyeColor) => props.onChange({ ...props.choice, eyeColor }), "hero-ec");
  }
  const key = CLOTH[props.tab];
  return swatches(TAB_WORD[props.tab], CC, props.choice[key] as number, (index) => props.onChange({ ...props.choice, [key]: index }), `hero-${key}`);
}

function swatches(label: string, colors: readonly string[], selected: number, onPick: (index: number) => void, test: string) {
  return (
    <div class="hero-row" role="group" aria-label={label}>
      {colors.map((color, index) => (
        <button
          key={color}
          type="button"
          class="hero-swatch"
          data-testid={`${test}-${index}`}
          style={{ background: color }}
          aria-pressed={selected === index}
          aria-label={`${label} ${index + 1}`}
          onClick={() => onPick(index)}
        />
      ))}
    </div>
  );
}
