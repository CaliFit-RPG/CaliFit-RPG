import { useId, useState } from "preact/hooks";
import type { Attribute, AttributeScore } from "../engine";
import { bonusSaturation, type BonusName, type BonusTotals } from "../game/bonus-keys";
import type { CompanionAuraBonus } from "../game/companions";
import type { CharmAura } from "../game/charms";
import { boostHero, heroDps, type AttributePointDelta, type HeroStats } from "../game/hero";
import { skillById } from "../game/skills";
import { formatDamageRange } from "../game/weapons";
import type { WeaponSpeedProfile } from "../game/worn";
import { ExerciseIcon } from "./exercise-icon";
import { formatCompact } from "./format";
import { DerivedIcon, StatIcon } from "./stat-icon";
import { trainingExercises, werteLineLabel } from "./sheet-model";
import type { StatTone } from "./stil/stat-text";

const FULL_NAME: Record<Attribute, string> = {
  STR: "Stärke",
  DEX: "Geschicklichkeit",
  DEF: "Verteidigung",
  END: "Ausdauer",
};

function fmtEffectNum(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 0.1) {
    return fmtPct(value);
  }
  return value.toFixed(2).replace(".", ",");
}

/** Formatiert die konkrete Auswirkung von +1 Punkt auf einem Basisattribut. */
export function formatAttributePointEffect(attr: Attribute, delta: AttributePointDelta): string {
  switch (attr) {
    case "STR":
      return `+${fmtEffectNum(delta.damage)} Schaden / Treffer`;
    case "DEX": {
      const parts: string[] = [];
      if (delta.ratePct >= 0.05) {
        parts.push(`+${fmtEffectNum(delta.ratePct)} % Angriffsgeschw.`);
      }
      if (delta.dodgePct >= 0.05) {
        parts.push(`+${fmtEffectNum(delta.dodgePct)} % Ausw.`);
      }
      if (delta.critChancePct >= 0.01) {
        parts.push(`+${fmtEffectNum(delta.critChancePct)} % Krit`);
      }
      return parts.join(" · ");
    }
    case "DEF":
      return delta.armorPct >= 0.01
        ? `+${fmtEffectNum(delta.armorPct)} % Schutz · +${fmtEffectNum(delta.life)} Leben`
        : `+${fmtEffectNum(delta.life)} Leben`;
    case "END":
      return `+${fmtEffectNum(delta.life)} Leben`;
  }
}

/** Aufgeräumte Attribut-Zeile: Kopfzeile mit Gesamtwert, darunter Basis · Training · Punkte und +1 Punkt-Wirkung. */
export function WerteOrigin(props: { attribute: Attribute; abbrev: string; tone: StatTone; score: AttributeScore; pointEffect?: string }) {
  const icons = trainingExercises(props.attribute);
  const name = FULL_NAME[props.attribute];
  const total = props.score.base + props.score.form + props.score.points;
  return (
    <div class={`werte-card ${props.tone}`} role="img" aria-label={werteLineLabel(name, props.score)} data-testid={`werte-${props.attribute}`}>
      <div class="werte-card-head">
        <span class={`werte-dot ${props.tone}`} aria-hidden="true" />
        <StatIcon attribute={props.attribute} size={18} />
        <span class="werte-card-name">{name}</span>
        <strong class="werte-card-total">{total}</strong>
      </div>
      <div class="werte-card-parts">
        <span class="werte-part">
          Basis <b>{props.score.base}</b>
        </span>
        <span class="werte-part">
          <span class="werte-part-icons" aria-hidden="true">
            {icons.map((exercise) => (
              <ExerciseIcon key={exercise} exercise={exercise} size={15} />
            ))}
          </span>
          Training <b>{props.score.form}</b>
        </span>
        <span class="werte-part">
          Punkte <b>{props.score.points}</b>
        </span>
      </div>
      {props.pointEffect ? (
        <div class="werte-card-effect" data-testid={`werte-effect-${props.attribute}`}>
          <span class="werte-effect-tag">+1 Punkt</span>
          <span class="werte-effect-val">{props.pointEffect}</span>
        </div>
      ) : null}
    </div>
  );
}

type StatId = "weaponDamage" | "damage" | "rate" | "dps" | "critChance" | "critDmg" | "life" | "armor" | "dodge" | "block" | "thorns" | "cdr" | "magicFind" | "gold";

const STAT_HELP: Record<StatId, string> = {
  weaponDamage: "Von–Bis-Grundschaden deiner angelegten Waffe(n) je nach Waffengattung, Fundwert und Stufe.",
  damage: "Von–Bis-Schaden pro einzelnem Treffer (aus Stärke, Waffenschaden & Ausrüstung).",
  rate: "Wie oft dein Held pro Sekunde zuschlägt (aus Geschick, Waffengattung & Angriffsgeschw.-Boni).",
  dps: "Durchschnittlicher Schaden pro Sekunde aus Einzelschlag, Angriffsgeschwindigkeit und Krit-Treffern.",
  critChance: "Wie oft ein besonders starker Krit-Treffer landet (aus Geschick & Rüstung).",
  critDmg: "Wie viel Extra-Schaden ein Krit-Treffer anrichtet.",
  life: "Wie viele Trefferpunkte dein Held im Kampf aushält (aus Ausdauer & Verteidigung).",
  armor: "Verringert jeden gegnerischen Treffer prozentual (aus Verteidigung & Ausrüstung).",
  dodge: "Chance, einem Angriff komplett auszuweichen (aus Geschick & Ausrüstung).",
  block: "Chance, einen Treffer komplett abzuwehren – nur mit angelegtem Schild.",
  thorns: "Wirft bei jedem erlittenen oder geblockten Treffer Stachel-Schaden auf den Angreifer zurück.",
  cdr: "Verkürzt die Abklingzeit all deiner aktiven Kampffähigkeiten (bis max. −35 % Ausrüstungs-Bonus).",
  magicFind: "Erhöht die Chance auf seltenere grüne, blaue, gelbe und lila Funde.",
  gold: "Erhöht alles gefundene Gold in Missionen und Truhen.",
};

function fmtPct(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1).replace(".", ",");
}

function capTag(key: BonusName, rawBonus?: Readonly<Record<BonusName, number>>): "ok" | "soft" | "high" {
  return rawBonus ? bonusSaturation(key, rawBonus[key]) : "ok";
}

export function CombatStatsPanel(props: {
  baseHero?: HeroStats;
  boosted: HeroStats;
  bonus: BonusTotals;
  rawBonus?: Readonly<Record<BonusName, number>>;
  weaponProfile?: WeaponSpeedProfile;
  skillBonus?: Readonly<Record<string, number>>;
  companionAura?: CompanionAuraBonus | null;
  charmBonus?: { readonly name: string; readonly aura: CharmAura } | null;
  passiveEisenhautPct?: number;
  passiveZweiterAtemPct?: number;
  nordsternShieldPct?: number;
  magicFund: number;
  goldFund: number;
  testId?: string;
}) {
  const [tip, setTip] = useState<StatId | null>(null);
  const { baseHero, boosted, bonus, rawBonus } = props;
  const skillEntries = Object.entries(props.skillBonus ?? {}).filter(([, val]) => val > 0);
  const hintId = useId();
  const toggleTip = (id: StatId) => setTip((current) => (current === id ? null : id));

  const fmtDec2 = (val: number) => val.toFixed(2).replace(".", ",");
  const preGear =
    baseHero !== undefined
      ? props.weaponProfile && props.weaponProfile.baseMax > 0
        ? boostHero(baseHero, {
            dmg: 0,
            life: 0,
            weaponSpeed: props.weaponProfile.speedMult,
            weaponDamage: props.weaponProfile.damageMult,
            weaponSkillMult: props.weaponProfile.skillDamageMult,
            weaponFlat: props.weaponProfile.baseDamage,
            weaponMin: props.weaponProfile.baseMin,
            weaponMax: props.weaponProfile.baseMax,
          })
        : baseHero
      : undefined;

  const ca = props.companionAura;
  const ch = props.charmBonus?.aura;
  const nordsternPct = props.nordsternShieldPct ?? 0;
  const baseLifeRounded = Math.round(boosted.life);
  const zweiterAtemGain =
    (props.passiveZweiterAtemPct ?? 0) > 0
      ? Math.max(1, Math.round(baseLifeRounded * ((props.passiveZweiterAtemPct ?? 0) / 100)))
      : 0;
  const nordsternShieldHp =
    nordsternPct > 0 ? Math.max(1, Math.round((baseLifeRounded + zweiterAtemGain) * (nordsternPct / 100))) : 0;
  const fmtSignedPct = (val: number) => `${val >= 0 ? "+" : "−"}${fmtPct(Math.abs(val))} %`;
  const appendComp = (parts: string[], val: number | undefined, invert = false) => {
    if (val !== undefined && Math.abs(val) > 1e-6) {
      const signed = invert ? (val >= 0 ? `−${fmtPct(val)} %` : `+${fmtPct(Math.abs(val))} %`) : fmtSignedPct(val);
      parts.push(`Begleiter: ${signed}`);
    }
  };
  const appendCharm = (parts: string[], val: number | undefined, invert = false) => {
    if (val !== undefined && Math.abs(val) > 1e-6) {
      const signed = invert ? (val >= 0 ? `−${fmtPct(val)} %` : `+${fmtPct(Math.abs(val))} %`) : fmtSignedPct(val);
      const label = props.charmBonus?.name ? `Glücksbringer (${props.charmBonus.name})` : "Glücksbringer";
      parts.push(`${label}: ${signed}`);
    }
  };
  const statBreakdown = (id: StatId): string | null => {
    switch (id) {
      case "weaponDamage":
        if (props.weaponProfile && props.weaponProfile.baseMax > 0) {
          const skillNote =
            props.weaponProfile.skillDamageMult > 1
              ? ` · Fähigkeiten ×${fmtDec2(props.weaponProfile.skillDamageMult)}`
              : "";
          return `${props.weaponProfile.label}: ${formatDamageRange(props.weaponProfile.baseMin, props.weaponProfile.baseMax)} · Stärke-Faktor ×${fmtDec2(props.weaponProfile.damageMult)}${skillNote}`;
        }
        return "Ohne Waffe: Grundschaden kommt nur aus Stufe & Stärke.";
      case "damage": {
        if (!preGear) {
          return null;
        }
        const baseStr =
          preGear.damageMin !== undefined && preGear.damageMax !== undefined
            ? formatDamageRange(preGear.damageMin, preGear.damageMax)
            : fmtPct(preGear.damage);
        const curStr =
          boosted.damageMin !== undefined && boosted.damageMax !== undefined
            ? formatDamageRange(boosted.damageMin, boosted.damageMax)
            : fmtPct(boosted.damage);
        const parts: string[] = [`Basis (Waffe + Stärke): ${baseStr}`];
        if (bonus.dmg > 0) parts.push(`Ausrüstung: +${fmtPct(bonus.dmg)} %`);
        appendComp(parts, ca?.dmg);
        appendCharm(parts, ch?.dmg);
        return `${parts.join(" · ")} → Gesamt: ${curStr}`;
      }
      case "rate": {
        if (!baseHero) {
          return null;
        }
        const parts: string[] = [`Basis (Geschick): ${fmtDec2(baseHero.rate)} /s`];
        if (props.weaponProfile && props.weaponProfile.speedMult !== 1) parts.push(`Waffe: ×${fmtDec2(props.weaponProfile.speedMult)}`);
        if (bonus.hit > 0) parts.push(`Ausrüstung: +${fmtPct(bonus.hit)} %`);
        appendComp(parts, ca?.hit);
        appendCharm(parts, ch?.hit);
        return `${parts.join(" · ")} → Gesamt: ${fmtDec2(boosted.rate)} /s`;
      }
      case "dps":
        return `Einzelschlag (${fmtPct(boosted.damage)}) × Angriffsgeschw. (${fmtDec2(boosted.rate)} /s) inkl. Krit (${fmtPct(boosted.critChance * 100)} % für ${fmtPct(boosted.critMult * 100)} %) = ${heroDps(boosted).toFixed(1).replace(".", ",")} /s`;
      case "critChance": {
        if (!baseHero) {
          return null;
        }
        const parts: string[] = [`Basis (Geschick): ${fmtPct(baseHero.critChance * 100)} %`];
        if (bonus.critChance > 0) parts.push(`Ausrüstung: +${fmtPct(bonus.critChance)} %`);
        appendComp(parts, ca?.critChance);
        appendCharm(parts, ch?.critChance);
        return `${parts.join(" · ")} → Gesamt: ${fmtPct(boosted.critChance * 100)} %`;
      }
      case "critDmg": {
        if (!baseHero) {
          return null;
        }
        const parts: string[] = [`Basis: ${fmtPct(baseHero.critMult * 100)} %`];
        if (bonus.critDmg > 0) parts.push(`Ausrüstung: +${fmtPct(bonus.critDmg)} %`);
        appendComp(parts, ca?.critDmg);
        appendCharm(parts, ch?.critDmg);
        return `${parts.join(" · ")} → Gesamt: ${fmtPct(boosted.critMult * 100)} %`;
      }
      case "life": {
        if (!baseHero) {
          return null;
        }
        const parts: string[] = [`Basis (Stufe, Ausdauer & Verteidigung): ${Math.round(baseHero.life)}`];
        if (bonus.life > 0) parts.push(`Ausrüstung: +${fmtPct(bonus.life)} %`);
        appendComp(parts, ca?.life);
        appendCharm(parts, ch?.life);
        const breathNote =
          (props.passiveZweiterAtemPct ?? 0) > 0 ? ` · Zweiter Atem im Kampf: +${fmtPct(props.passiveZweiterAtemPct ?? 0)} % Max-LP` : "";
        const frostNote =
          nordsternShieldHp > 0 ? ` · Nordstern-Kälteschild (Start & Boss): +${nordsternShieldHp} LP (${fmtPct(nordsternPct)} %)` : "";
        return `${parts.join(" · ")} → Gesamt: ${Math.round(boosted.life)}${breathNote}${frostNote}`;
      }
      case "armor": {
        if (!baseHero) {
          return null;
        }
        const ironNote =
          (props.passiveEisenhautPct ?? 0) > 0 ? ` Im Kampf zusätzlich −${fmtPct(props.passiveEisenhautPct ?? 0)} % Passiv-Schutz.` : "";
        const parts: string[] = [`Basis (Verteidigung ${Math.round(boosted.def)}): ${fmtPct(baseHero.armor * 100)} %`];
        if (bonus.armor > 0) parts.push(`Ausrüstung: +${fmtPct(bonus.armor)} %`);
        appendComp(parts, ca?.armor);
        appendCharm(parts, ch?.armor);
        return `${parts.join(" · ")} → Gesamt: ${fmtPct(boosted.armor * 100)} %.${ironNote}`;
      }
      case "dodge": {
        if (!baseHero) {
          return null;
        }
        const parts: string[] = [`Basis (Geschick): ${fmtPct(baseHero.dodge * 100)} %`];
        if (bonus.dodge > 0) parts.push(`Ausrüstung: +${fmtPct(bonus.dodge)} %`);
        appendComp(parts, ca?.dodge);
        appendCharm(parts, ch?.dodge);
        return `${parts.join(" · ")} → Gesamt: ${fmtPct(boosted.dodge * 100)} %`;
      }
      case "block": {
        const compBlock = boosted.block > 0 ? (ca?.block ?? 0) : 0;
        const charmBlock = boosted.block > 0 ? (ch?.block ?? 0) : 0;
        const parts: string[] = [];
        if (bonus.block > 0) parts.push(`Ausrüstung (nur mit Schild): +${fmtPct(bonus.block)} %`);
        appendComp(parts, compBlock);
        appendCharm(parts, charmBlock);
        return parts.length > 0
          ? `${parts.join(" · ")} → Gesamt: ${fmtPct(boosted.block * 100)} %`
          : "Kein Schild mit Blockchance angelegt → 0 %.";
      }
      case "thorns": {
        const parts: string[] = [];
        if (bonus.thorns > 0) parts.push(`Ausrüstung: ${fmtPct(bonus.thorns)} %`);
        appendComp(parts, ca?.thorns);
        appendCharm(parts, ch?.thorns);
        return parts.length > 0
          ? `${parts.join(" · ")} Stachel-Rückschlag (gedeckelt auf Helden-Schaden) → Gesamt: ${fmtPct((boosted.thorns ?? 0) * 100)} %`
          : "Keine Dornen-Ausrüstung angelegt → 0 %.";
      }
      case "cdr": {
        const parts: string[] = [];
        if (bonus.cdr > 0) parts.push(`Ausrüstung: −${fmtPct(bonus.cdr)} %`);
        appendComp(parts, ca?.cdr, true);
        appendCharm(parts, ch?.cdr, true);
        return parts.length > 0
          ? `${parts.join(" · ")} auf aktive Skill-Abklingzeiten → Gesamt: −${fmtPct((boosted.cdr ?? 0) * 100)} %`
          : "Keine Abklingzeit-Boni angelegt → 0 %.";
      }
      case "magicFind": {
        const compMf = ca?.magicFind ?? 0;
        const charmMf = ch?.magicFind ?? 0;
        const skillMf = Math.max(0, Math.round((props.magicFund - bonus.magicFind - compMf - charmMf) * 10) / 10);
        const parts: string[] = [`Ausrüstung: +${fmtPct(bonus.magicFind)} %`];
        if (Math.abs(compMf) > 1e-6) parts.push(`Begleiter: ${fmtSignedPct(compMf)}`);
        if (Math.abs(charmMf) > 1e-6) parts.push(`Glücksbringer: ${fmtSignedPct(charmMf)}`);
        if (skillMf > 0) parts.push(`Glückspfad: +${fmtPct(skillMf)} %`);
        return `${parts.join(" + ")} → Gesamt: +${fmtPct(props.magicFund)} %`;
      }
      case "gold": {
        const compGold = ca?.gold ?? 0;
        const charmGold = ch?.gold ?? 0;
        const skillGold = Math.max(0, Math.round((props.goldFund - bonus.gold - compGold - charmGold) * 10) / 10);
        const parts: string[] = [`Ausrüstung: +${fmtPct(bonus.gold)} %`];
        if (Math.abs(compGold) > 1e-6) parts.push(`Begleiter: ${fmtSignedPct(compGold)}`);
        if (Math.abs(charmGold) > 1e-6) parts.push(`Glücksbringer: ${fmtSignedPct(charmGold)}`);
        if (skillGold > 0) parts.push(`${skillById("goldregen")?.name ?? "Kriegsbeute"}: +${fmtPct(skillGold)} %`);
        return `${parts.join(" + ")} → Gesamt: +${fmtPct(props.goldFund)} %`;
      }
    }
  };

  const renderGroupTip = (ids: readonly StatId[]) => {
    if (tip === null || !ids.includes(tip)) {
      return null;
    }
    const formula = statBreakdown(tip);
    return (
      <div class="werte-tip" id={hintId} data-testid={`werte-tip-${tip}`}>
        {formula ? <b class="werte-tip-formula">{formula}</b> : null}
        <p class="werte-tip-help">{STAT_HELP[tip]}</p>
      </div>
    );
  };

  const includedSub = (value: number, compVal = 0, charmVal = 0): { text: string; neg: boolean } | null => {
    const parts: string[] = [];
    if (value > 0) parts.push(`+${fmtPct(value)} % Ausrüstung`);
    if (Math.abs(compVal) > 1e-6) parts.push(`${fmtSignedPct(compVal)} Begleiter`);
    if (Math.abs(charmVal) > 1e-6) parts.push(`${fmtSignedPct(charmVal)} Glücksbringer`);
    if (parts.length === 0) return null;
    return { text: `inkl. ${parts.join(" · ")}`, neg: value + compVal + charmVal < -1e-6 };
  };
  const includedLifeSub = (value: number): { text: string; neg: boolean } | null => {
    const parts: string[] = [];
    if (value > 0) parts.push(`+${fmtPct(value)} % Ausrüstung`);
    const compLife = ca?.life ?? 0;
    const charmLife = ch?.life ?? 0;
    if (Math.abs(compLife) > 1e-6) parts.push(`${fmtSignedPct(compLife)} Begleiter`);
    if (Math.abs(charmLife) > 1e-6) parts.push(`${fmtSignedPct(charmLife)} Glücksbringer`);
    if ((props.passiveZweiterAtemPct ?? 0) > 0) parts.push(`+${fmtPct(props.passiveZweiterAtemPct ?? 0)} % Zweiter Atem (Kampf)`);
    if (nordsternShieldHp > 0) parts.push(`❄️ +${nordsternShieldHp} Schild (${fmtPct(nordsternPct)} %)`);
    if (parts.length === 0) return null;
    return { text: `inkl. ${parts.join(" · ")}`, neg: value + compLife + charmLife < -1e-6 };
  };
  const includedArmorSub = (value: number): { text: string; neg: boolean } | null => {
    const parts: string[] = [];
    if (value > 0) parts.push(`+${fmtPct(value)} % Ausrüstung`);
    const compArmor = ca?.armor ?? 0;
    const charmArmor = ch?.armor ?? 0;
    if (Math.abs(compArmor) > 1e-6) parts.push(`${fmtSignedPct(compArmor)} Begleiter`);
    if (Math.abs(charmArmor) > 1e-6) parts.push(`${fmtSignedPct(charmArmor)} Glücksbringer`);
    if ((props.passiveEisenhautPct ?? 0) > 0) parts.push(`−${fmtPct(props.passiveEisenhautPct ?? 0)} % Passiv-Schutz (Kampf)`);
    if (parts.length === 0) return null;
    return { text: `inkl. ${parts.join(" · ")}`, neg: value + compArmor + charmArmor < -1e-6 };
  };

  return (
    <section class="werte-groups" data-testid={props.testId ?? "werte-derived"} aria-label="Kampfwerte">
      <p class="werte-caption" data-testid="werte-caption">
        Gesamtwerte inkl. Ausrüstung · Antippen für Herkunft
      </p>
      <div class="werte-group">
        <div class="werte-group-head">
          <p class="werte-group-title">Angriff</p>
          {props.weaponProfile ? <span class="werte-weapon-pill">{props.weaponProfile.label}</span> : null}
        </div>
        <div class="werte-tile-grid">
          <StatTile
            id="weaponDamage"
            testId="derived-weaponDamage"
            icon="weaponDamage"
            label="Waffenschaden"
            value={
              props.weaponProfile && props.weaponProfile.baseMax > 0
                ? formatDamageRange(props.weaponProfile.baseMin, props.weaponProfile.baseMax)
                : "0"
            }
            included={
              props.weaponProfile && props.weaponProfile.skillDamageMult > 1
                ? `Fähigkeiten +${Math.round((props.weaponProfile.skillDamageMult - 1) * 100)} %`
                : null
            }
            active={tip === "weaponDamage"}
            onTap={toggleTip}
          />
          <StatTile
            id="damage"
            testId="derived-damage"
            icon="damage"
            label="Schaden / Treffer"
            value={
              boosted.damageMin !== undefined && boosted.damageMax !== undefined
                ? formatDamageRange(boosted.damageMin, boosted.damageMax)
                : boosted.damage.toFixed(1).replace(".", ",")
            }
            included={includedSub(bonus.dmg, ca?.dmg ?? 0, ch?.dmg ?? 0)}
            capState={capTag("dmg", rawBonus)}
            active={tip === "damage"}
            onTap={toggleTip}
          />
          <StatTile
            id="rate"
            testId="derived-rate"
            icon="rate"
            label="Angriffsgeschw."
            value={`${boosted.rate.toFixed(2).replace(".", ",")} /s`}
            included={includedSub(bonus.hit, ca?.hit ?? 0, ch?.hit ?? 0)}
            capState={capTag("hit", rawBonus)}
            active={tip === "rate"}
            onTap={toggleTip}
          />
          <StatTile
            id="dps"
            testId="derived-dps"
            icon="dps"
            label="Schaden / Sek."
            value={heroDps(boosted).toFixed(1).replace(".", ",")}
            active={tip === "dps"}
            onTap={toggleTip}
          />
          <StatTile
            id="critChance"
            testId="derived-critChance"
            icon="critChance"
            label="Krit. Chance"
            value={`${fmtPct(boosted.critChance * 100)} %`}
            included={includedSub(bonus.critChance, ca?.critChance ?? 0, ch?.critChance ?? 0)}
            capState={capTag("critChance", rawBonus)}
            active={tip === "critChance"}
            onTap={toggleTip}
          />
          <StatTile
            id="critDmg"
            testId="derived-critDmg"
            icon="critDmg"
            label="Krit. Schaden"
            value={`${fmtPct(boosted.critMult * 100)} %`}
            included={includedSub(bonus.critDmg, ca?.critDmg ?? 0, ch?.critDmg ?? 0)}
            capState={capTag("critDmg", rawBonus)}
            active={tip === "critDmg"}
            onTap={toggleTip}
          />
        </div>
        {renderGroupTip(["weaponDamage", "damage", "rate", "dps", "critChance", "critDmg"])}
      </div>

      <div class="werte-group">
        <div class="werte-group-head">
          <p class="werte-group-title">Verteidigung</p>
        </div>
        <div class="werte-tile-grid">
          <StatTile
            id="life"
            testId="derived-life"
            icon="life"
            label="Leben"
            value={Math.round(boosted.life) >= 10_000 ? formatCompact(Math.round(boosted.life)) : String(Math.round(boosted.life))}
            included={includedLifeSub(bonus.life)}
            capState={capTag("life", rawBonus)}
            active={tip === "life"}
            onTap={toggleTip}
          />
          <StatTile
            id="armor"
            testId="derived-armor"
            icon="armor"
            label="Schutz"
            value={`${fmtPct(boosted.armor * 100)} %`}
            included={includedArmorSub(bonus.armor)}
            capState={capTag("armor", rawBonus)}
            active={tip === "armor"}
            onTap={toggleTip}
          />
          <StatTile
            id="dodge"
            testId="derived-dodge"
            icon="dodge"
            label="Ausweichen"
            value={`${fmtPct(boosted.dodge * 100)} %`}
            included={includedSub(bonus.dodge, ca?.dodge ?? 0, ch?.dodge ?? 0)}
            capState={capTag("dodge", rawBonus)}
            active={tip === "dodge"}
            onTap={toggleTip}
          />
          <StatTile
            id="block"
            testId="derived-block"
            icon="block"
            label="Blockchance"
            value={`${fmtPct(boosted.block * 100)} %`}
            included={includedSub(bonus.block, boosted.block > 0 ? (ca?.block ?? 0) : 0, boosted.block > 0 ? (ch?.block ?? 0) : 0)}
            capState={capTag("block", rawBonus)}
            active={tip === "block"}
            onTap={toggleTip}
          />
          <StatTile
            id="thorns"
            testId="derived-thorns"
            icon="thorns"
            label="Dornen"
            value={`${fmtPct((boosted.thorns ?? 0) * 100)} %`}
            included={includedSub(bonus.thorns, ca?.thorns ?? 0, ch?.thorns ?? 0)}
            capState={capTag("thorns", rawBonus)}
            active={tip === "thorns"}
            onTap={toggleTip}
          />
          <StatTile
            id="cdr"
            testId="derived-cdr"
            icon="cdr"
            label="Abklingzeit"
            value={(boosted.cdr ?? 0) > 0 ? `−${fmtPct((boosted.cdr ?? 0) * 100)} %` : "0 %"}
            included={
              bonus.cdr > 0 || (ca?.cdr ?? 0) > 0 || (ch?.cdr ?? 0) > 0
                ? {
                    text: `inkl. ${[
                      bonus.cdr > 0 ? `−${fmtPct(bonus.cdr)} % Ausrüstung` : null,
                      (ca?.cdr ?? 0) > 0 ? `−${fmtPct(ca?.cdr ?? 0)} % Begleiter` : null,
                      (ch?.cdr ?? 0) > 0 ? `−${fmtPct(ch?.cdr ?? 0)} % Glücksbringer` : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}`,
                    neg: false,
                  }
                : null
            }
            capState={capTag("cdr", rawBonus)}
            active={tip === "cdr"}
            onTap={toggleTip}
          />
        </div>
        {renderGroupTip(["life", "armor", "dodge", "block", "thorns", "cdr"])}
      </div>

      <div class="werte-group">
        <div class="werte-group-head">
          <p class="werte-group-title">Beute & Glück</p>
        </div>
        <div class="werte-tile-grid">
          <StatTile
            id="magicFind"
            testId="derived-magicFind"
            icon="magicFind"
            label="Beuteglück"
            value={`+${fmtPct(props.magicFund)} %`}
            included={includedSub(bonus.magicFind, ca?.magicFind ?? 0, ch?.magicFind ?? 0)}
            capState={capTag("magicFind", rawBonus)}
            active={tip === "magicFind"}
            onTap={toggleTip}
          />
          <StatTile
            id="gold"
            testId="derived-gold"
            icon="gold"
            label="Goldfund"
            value={`+${fmtPct(props.goldFund)} %`}
            included={includedSub(bonus.gold, ca?.gold ?? 0, ch?.gold ?? 0)}
            capState={capTag("gold", rawBonus)}
            active={tip === "gold"}
            onTap={toggleTip}
          />
        </div>
        {renderGroupTip(["magicFind", "gold"])}
      </div>

      {skillEntries.length > 0 ? (
        <div class="werte-group">
          <div class="werte-group-head">
            <p class="werte-group-title">Ausrüstungs-Fähigkeiten</p>
          </div>
          <div class="werte-skill-chips" data-testid="werte-skill-bonuses">
            {skillEntries.map(([id, plus]) => (
              <span class="werte-skill-chip" key={id}>
                +{plus} {skillById(id)?.name ?? id}
              </span>
            ))}
          </div>
        </div>
      ) : null}
    </section>
  );
}

function StatTile(props: {
  id: StatId;
  testId: string;
  icon: StatId;
  label: string;
  value: string;
  included?: string | { readonly text: string; readonly neg: boolean } | null;
  capState?: "ok" | "soft" | "high";
  active: boolean;
  onTap: (id: StatId) => void;
}) {
  const sub =
    props.included === undefined || props.included === null
      ? null
      : typeof props.included === "string"
        ? { text: props.included, neg: false }
        : props.included;
  return (
    <button
      type="button"
      class={`werte-tile${props.active ? " is-open" : ""}`}
      data-testid={props.testId}
      aria-expanded={props.active}
      onClick={() => props.onTap(props.id)}
    >
      <span class="werte-tile-top">
        <DerivedIcon stat={props.icon} size={18} />
        <span class="werte-tile-label">{props.label}</span>
      </span>
      <span class="werte-tile-bottom">
        <strong class="werte-row-val">{props.value}</strong>
        {props.capState === "high" ? (
          <span class="werte-cap" data-testid={`${props.testId}-cap`}>MAX</span>
        ) : props.capState === "soft" ? (
          <span class="werte-cap" data-testid={`${props.testId}-cap`}>Gedämpft</span>
        ) : null}
      </span>
      {sub ? (
        <span class={sub.neg ? "werte-tile-sub is-neg" : "werte-tile-sub"} data-testid={`${props.testId}-sub`}>
          {sub.text}
        </span>
      ) : null}
    </button>
  );
}
