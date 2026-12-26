import { useEffect, useMemo, useState } from "preact/hooks";
import {
  ATTRIBUTE_ORDER,
  EXERCISE_ORDER,
  displayXp,
  today,
  type Attribute,
  type BoardLine,
  type CharacterView,
  type FamilyProjection,
  type GameEvent,
  type LookChoice,
  type PersonId,
} from "../engine";
import { trainingThresholdTenths } from "../engine/mechanics";
import { Hero } from "./Hero";
import { freePoints } from "./capture";
import { Coin } from "./coin-flight";
import { ExerciseIcon } from "./exercise-icon";
import { formatCompact, formatMissingGold } from "./format";
import { LifeOrigin } from "./life-origin";
import { RecordFamily } from "./record-family";
import { ShieldFamily } from "./shield-family";
import {
  attributeAria,
  attributeTotal,
  familyRecordRows,
  familySeriesRows,
  levelXpPercent,
  levelXpText,
  recordDayText,
  sheetDoll,
  shieldFilled,
  type SeriesLine,
} from "./sheet-model";
import { activeBonus, activeEffectiveSkillLevels, activeRawBonus, activeSkillBonus, activeWeaponProfile, wornItems, wornPieces } from "../game/worn";
import { activeCompanionCombat, hasActiveCompanionAura, mergeCompanionAura } from "../game/companions";
import { activeCharmCombat, combineCompanionAndCharmAura } from "../game/charms";
import { formatDamageRange } from "../game/weapons";
import { attributePointDelta, boostHero, heroStats } from "../game/hero";
import { goldOf, pointsResetCost, stageOf } from "../game/project-game";
import { passiveEisenhautDrPercent, passiveLoadoutOf, passiveZweiterAtemLifePercent, totalGoldBonus, totalMagicFindBonus } from "../game/skills";
import { NORDSTERN_UNIQUE_ID, isWinterMonth } from "../game/events";
import { NORDSTERN_OFFSEASON_SHIELD_FRAC, NORDSTERN_SHIELD_FRAC } from "../game/fight";
import { DerivedIcon, StatIcon } from "./stat-icon";
import { CombatStatsPanel, WerteOrigin, formatAttributePointEffect } from "./werte-origin";
import { Bar } from "./stil/bar";
import { LvPill } from "./stil/lv-pill";
import { Modal } from "./stil/modal";
import { OrangeButton } from "./stil/orange-button";
import { Parchment } from "./stil/parchment";
import { STAT_ABBREV, type StatTone } from "./stil/stat-text";

type WerteTab = "combat" | "attrs";

const ATTR_NAME: Record<Attribute, string> = {
  STR: "Stärke",
  DEX: "Geschicklichkeit",
  DEF: "Verteidigung",
  END: "Ausdauer",
};

const ATTR_SHORT: Record<Attribute, string> = {
  STR: "Stärke",
  DEX: "Geschick",
  DEF: "Verteidigung",
  END: "Ausdauer",
};

const ATTR_TONE: Record<Attribute, StatTone> = {
  STR: "sta",
  DEX: "ges",
  DEF: "ver",
  END: "aus",
};

const ATTR_ROLE: Record<Attribute, string> = {
  STR: "Schaden",
  DEX: "Angriffsgeschw.·Ausw.·Krit",
  DEF: "Schutz · Leben",
  END: "Leben",
};

const EXERCISE_NAME = {
  PUSHUP: "Liegestütz",
  SQUAT: "Kniebeuge",
  SITUP: "Sit-up",
  PLANK: "Plank",
  JOG: "Laufen",
} as const;

export function CharacterSheet(props: {
  person: PersonId;
  personName?: string;
  memberNames?: Readonly<Record<PersonId, string>>;
  view: CharacterView;
  board: BoardLine;
  familyRecords: Readonly<Record<PersonId, BoardLine["records"]>>;
  familySeries: Readonly<Record<PersonId, SeriesLine>>;
  family?: FamilyProjection;
  events: readonly GameEvent[];
  day?: string;
  levelUp: boolean;
  winter?: boolean;
  reward: string | null;
  look?: LookChoice | null;
  onAllocate: (attribute: Attribute) => void;
  onResetPoints?: () => void;
  onCapture: () => void;
  onOpenCompanion?: () => void;
}) {
  const { view } = props;
  const spent = ATTRIBUTE_ORDER.reduce((sum, id) => sum + view.attributes[id].points, 0);
  const free = freePoints(view.level, spent);
  const shields = view.series.shields;
  const filled = shieldFilled(view.series.weeksInRow);
  const xpText = levelXpText(view.level, view.lifetimeTenths);
  const bonus = useMemo(
    () => activeBonus({ events: props.events, personId: props.person, level: view.level }),
    [props.events, props.person, view.level],
  );
  const rawBonus = useMemo(
    () => activeRawBonus({ events: props.events, personId: props.person, level: view.level }),
    [props.events, props.person, view.level],
  );
  const pieces = useMemo(
    () => wornPieces(props.events, props.person, view.level),
    [props.events, props.person, view.level],
  );
  const slots = useMemo(() => passiveLoadoutOf(props.events, props.person, view.level), [props.events, props.person, view.level]);
  const effSkillLevels = useMemo(
    () => activeEffectiveSkillLevels({ events: props.events, personId: props.person, level: view.level }),
    [props.events, props.person, view.level],
  );
  const gearSkillBonus = useMemo(
    () => activeSkillBonus({ events: props.events, personId: props.person, level: view.level }),
    [props.events, props.person, view.level],
  );
  const weaponProfile = useMemo(
    () => activeWeaponProfile({ events: props.events, personId: props.person, level: view.level }),
    [props.events, props.person, view.level],
  );
  const companion = useMemo(
    () => activeCompanionCombat(props.events, props.person, props.day ?? today(), view.level),
    [props.events, props.person, props.day, view.level],
  );
  const charm = useMemo(
    () => activeCharmCombat(props.events, props.person),
    [props.events, props.person],
  );
  const combinedAura = useMemo(
    () => combineCompanionAndCharmAura(companion?.aura, charm?.aura),
    [companion, charm],
  );
  const worn = useMemo(
    () => wornItems(props.events, props.person, view.level),
    [props.events, props.person, view.level],
  );
  const hasShield = worn.nebenhand?.slot === "schild";
  const hasNordstern = Object.values(worn).some((item) => item?.uniqueId === NORDSTERN_UNIQUE_ID);
  const nordsternShieldPct = hasNordstern
    ? (isWinterMonth(props.day ?? today()) ? NORDSTERN_SHIELD_FRAC : NORDSTERN_OFFSEASON_SHIELD_FRAC) * 100
    : 0;
  const baseHero = useMemo(() => heroStats(view), [view]);
  const goldFund = totalGoldBonus(bonus.gold + (combinedAura?.gold ?? 0), slots, effSkillLevels, baseHero);
  const magicFund = totalMagicFindBonus(bonus.magicFind + (combinedAura?.magicFind ?? 0), slots, effSkillLevels, baseHero);
  const passiveEisenhautPct = passiveEisenhautDrPercent(slots, effSkillLevels, baseHero);
  const passiveZweiterAtemPct = passiveZweiterAtemLifePercent(slots, effSkillLevels, baseHero);
  const effectiveBonus = useMemo(
    () => mergeCompanionAura(bonus, combinedAura, hasShield),
    [bonus, combinedAura, hasShield],
  );
  const boostInput = useMemo(
    () => ({
      ...effectiveBonus,
      weaponSpeed: weaponProfile.speedMult,
      weaponDamage: weaponProfile.damageMult,
      weaponSkillMult: weaponProfile.skillDamageMult,
      weaponFlat: weaponProfile.baseDamage,
      weaponMin: weaponProfile.baseMin,
      weaponMax: weaponProfile.baseMax,
    }),
    [effectiveBonus, weaponProfile],
  );
  const boosted = useMemo(() => boostHero(baseHero, boostInput), [baseHero, boostInput]);
  const attrEffects = useMemo(
    () => ({
      STR: formatAttributePointEffect("STR", attributePointDelta(view, "STR", boostInput)),
      DEX: formatAttributePointEffect("DEX", attributePointDelta(view, "DEX", boostInput)),
      DEF: formatAttributePointEffect("DEF", attributePointDelta(view, "DEF", boostInput)),
      END: formatAttributePointEffect("END", attributePointDelta(view, "END", boostInput)),
    }),
    [view, boostInput],
  );
  const [werteTab, setWerteTab] = useState<WerteTab | null>(null);
  const [confirmRespec, setConfirmRespec] = useState(false);
  const [pointNotice, setPointNotice] = useState<string | null>(null);
  const [record, setRecord] = useState<(typeof EXERCISE_ORDER)[number] | null>(null);
  const [shield, setShield] = useState(false);
  const gold = useMemo(() => goldOf(props.events, props.person), [props.events, props.person]);
  const stage = useMemo(() => stageOf(props.events, props.person), [props.events, props.person]);
  const respecGold = spent > 0 ? pointsResetCost(spent, stage) : 0;
  const canAffordRespec = spent > 0 && gold >= respecGold;
  const dayThreshold = trainingThresholdTenths(view.level);
  const qualifyingDaysThisWeek = props.board.dayTenths.filter((tenths) => tenths >= dayThreshold).length;

  useEffect(() => {
    if (!confirmRespec) {
      return;
    }
    const timer = window.setTimeout(() => setConfirmRespec(false), 4_000);
    return () => window.clearTimeout(timer);
  }, [confirmRespec]);

  useEffect(() => {
    if (pointNotice === null) {
      return;
    }
    const timer = window.setTimeout(() => setPointNotice(null), 2_200);
    return () => window.clearTimeout(timer);
  }, [pointNotice]);

  return (
    <section class="card sheet" aria-label="Charakter" tabindex={0}>
      <div class="sheet-scene">
        <Hero
          key={props.levelUp ? "level-up" : "held"}
          person={props.person}
          level={view.level}
          resting={props.board.resting}
          levelUp={props.levelUp}
          winter={props.winter}
          look={sheetDoll(props.person, props.look ?? null)}
          pieces={pieces}
          companion={companion ? { id: companion.companionId, stage: companion.stage, hasAura: hasActiveCompanionAura(companion.aura) } : null}
          onOpenCompanion={props.onOpenCompanion}
        />
        <OrangeButton label="Los" image="/art/stil/stiefel.webp" onClick={props.onCapture} />
      </div>
      <Parchment>
        <div class="sheet-id">
          <LvPill level={view.level} testId="chip-level" />
          <p class="sheet-name">{props.personName ?? props.person}</p>
          <div class="sheet-core-pills">
            <button
              type="button"
              class="lp-pill"
              data-testid="stat-life"
              aria-label={`Leben ${Math.round(boosted.life)}, Kampfwerte öffnen`}
              onClick={() => setWerteTab("combat")}
            >
              <span class="lp-gem" aria-hidden="true" />
              <span>{Math.round(boosted.life) >= 10_000 ? formatCompact(Math.round(boosted.life)) : Math.round(boosted.life)}</span>
            </button>
            <button
              type="button"
              class="atk-pill"
              data-testid="stat-damage"
              aria-label={`Schaden ${boosted.damageMin !== undefined && boosted.damageMax !== undefined ? formatDamageRange(boosted.damageMin, boosted.damageMax) : boosted.damage.toFixed(1).replace(".", ",")}, Kampfwerte öffnen`}
              onClick={() => setWerteTab("combat")}
            >
              <DerivedIcon stat="damage" size={14} />
              <span>
                {boosted.damageMin !== undefined && boosted.damageMax !== undefined
                  ? formatDamageRange(boosted.damageMin, boosted.damageMax)
                  : boosted.damage.toFixed(1).replace(".", ",")}
              </span>
              <span class="lp-chevron" aria-hidden="true">›</span>
            </button>
          </div>
        </div>

        <Bar tone="xp" percent={levelXpPercent(view.level, view.lifetimeTenths)} value={xpText} testId="xp-next" />

        {free > 0 ? (
          <button
            type="button"
            class="sheet-points-banner"
            data-testid="sheet-points-banner"
            onClick={() => setWerteTab("attrs")}
          >
            <span>✨ {free === 1 ? "1 freier Punkt" : `${free} freie Punkte`}</span>
            <span class="sheet-points-cta">Wirkung ansehen ›</span>
          </button>
        ) : null}

        <div class="sheet-stats">
          {ATTRIBUTE_ORDER.map((id) => {
            const score = view.attributes[id];
            const total = attributeTotal(score);
            return (
              <div class="sheet-attr" key={id}>
                <button
                  type="button"
                  class={`sheet-attr-btn ${ATTR_TONE[id]}`}
                  data-testid={`attr-${id}`}
                  data-base={score.base}
                  data-form={score.form}
                  data-points={score.points}
                  aria-label={attributeAria(STAT_ABBREV[ATTR_TONE[id]], ATTR_NAME[id], score)}
                  onClick={() => setWerteTab("attrs")}
                >
                  <StatIcon attribute={id} size={16} />
                  <span class="attr-read attr-name">{ATTR_SHORT[id]}</span>
                  <span class="attr-read attr-val">{total}</span>
                  <span class="attr-role">{ATTR_ROLE[id]}</span>
                </button>
                {free > 0 ? (
                  <button
                    type="button"
                    class="point"
                    data-testid={`point-${id}`}
                    aria-label={`+ ${ATTR_NAME[id]}`}
                    onClick={() => props.onAllocate(id)}
                  >
                    <span class="point-gem awake" aria-hidden="true">+</span>
                  </button>
                ) : null}
              </div>
            );
          })}
        </div>

        <div class="record-grid">
          {EXERCISE_ORDER.map((id) => {
            const best = props.board.records[id];
            return (
              <button
                type="button"
                class="record-tile"
                key={id}
                data-testid={`record-${id}`}
                data-day={best.bestDay}
                data-week={best.bestWeek}
                aria-label={`${EXERCISE_NAME[id]} ${recordDayText(id, best.bestDay)}`}
                onClick={() => setRecord(id)}
              >
                <ExerciseIcon exercise={id} size={34} />
                <span class="record-val">{recordDayText(id, best.bestDay)}</span>
              </button>
            );
          })}
        </div>

        <div class="week-row">
          <WeekDays days={props.board.dayTenths} />
          <button
            type="button"
            class={shields === 0 ? "shield-pill is-empty" : "shield-pill"}
            data-testid="stat-shields"
            data-shields={shields}
            aria-label={`Schutzschilde ${shields}`}
            onClick={() => setShield(true)}
          >
            <img src="/art/stil/schild.webp" alt="" width={28} height={28} />
          </button>
        </div>
      </Parchment>

      {werteTab !== null ? (
        <Modal
          banner="WERTE"
          title={werteTab === "combat" ? "Kampfwerte" : "Attribute"}
          framed
          dimClass="werte-layer"
          onClose={() => setWerteTab(null)}
        >
          <div class="werte-tabs" role="tablist" aria-label="Werte-Ansicht">
            <button
              type="button"
              role="tab"
              aria-selected={werteTab === "combat"}
              class={werteTab === "combat" ? "werte-tab on" : "werte-tab"}
              data-testid="werte-tab-combat"
              onClick={() => setWerteTab("combat")}
            >
              Kampf
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={werteTab === "attrs"}
              class={werteTab === "attrs" ? "werte-tab on" : "werte-tab"}
              data-testid="werte-tab-attrs"
              onClick={() => setWerteTab("attrs")}
            >
              Attribute
              {free > 0 ? <span class="werte-tab-dot" aria-hidden="true" /> : null}
            </button>
          </div>

          {werteTab === "combat" ? (
            <CombatStatsPanel
              baseHero={baseHero}
              boosted={boosted}
              bonus={bonus}
              rawBonus={rawBonus}
              weaponProfile={weaponProfile}
              skillBonus={gearSkillBonus}
              companionAura={companion?.aura ?? null}
              charmBonus={charm ? { name: charm.charm.name, aura: charm.aura } : null}
              passiveEisenhautPct={passiveEisenhautPct}
              passiveZweiterAtemPct={passiveZweiterAtemPct}
              nordsternShieldPct={nordsternShieldPct}
              magicFund={magicFund}
              goldFund={goldFund}
              testId="werte-derived"
            />
          ) : (
            <div class="werte-attrs-pane" data-testid="werte-attrs-pane">
              {free > 0 ? (
                <p class="werte-free-banner" data-testid="werte-free-banner">
                  ✨ {free === 1 ? "1 freier Punkt" : `${free} freie Punkte`} zum Verteilen
                </p>
              ) : null}
              <div class="werte-list">
                {ATTRIBUTE_ORDER.map((id) => {
                  const score = view.attributes[id];
                  return (
                    <div class="werte-line" key={id}>
                      <WerteOrigin attribute={id} abbrev={STAT_ABBREV[ATTR_TONE[id]]} tone={ATTR_TONE[id]} score={score} pointEffect={attrEffects[id]} />
                      {free > 0 ? (
                        <button
                          type="button"
                          class="point"
                          data-testid={`modal-point-${id}`}
                          aria-label={`+ ${ATTR_NAME[id]}`}
                          onClick={() => {
                            props.onAllocate(id);
                            setPointNotice(`+1 ${ATTR_SHORT[id]} (${attrEffects[id]})`);
                          }}
                        >
                          <span class="point-gem awake" aria-hidden="true">+</span>
                        </button>
                      ) : null}
                    </div>
                  );
                })}
              </div>
              {pointNotice ? (
                <p class="life-origin" data-testid="werte-point-notice" aria-live="polite">
                  {pointNotice}
                </p>
              ) : null}
              <LifeOrigin
                level={view.level}
                endurance={view.attributes.END.total}
                defense={view.attributes.DEF.total}
                lifePoints={Math.round(baseHero.life)}
              />
              {view.poolTenths > 0 ? (
                <div class="life-origin" data-testid="werte-pool">
                  <span class="life-origin-label">Erholungsbonus</span>
                  <span class="life-origin-formula">+{displayXp(view.poolTenths)} XP verfügbar</span>
                </div>
              ) : null}
              {spent > 0 && props.onResetPoints ? (
                <button
                  type="button"
                  class={`wood-btn werte-respec${confirmRespec ? " is-confirm" : ""}${!canAffordRespec ? " is-poor" : ""}`}
                  data-testid="werte-reset-points"
                  disabled={!canAffordRespec}
                  onClick={() => {
                    if (!canAffordRespec) {
                      return;
                    }
                    if (confirmRespec) {
                      setConfirmRespec(false);
                      props.onResetPoints?.();
                      setPointNotice("Punkte zurückgesetzt");
                      return;
                    }
                    setConfirmRespec(true);
                  }}
                >
                  <span class="werte-respec-copy">
                    {confirmRespec ? "Wirklich neu verteilen?" : `Punkte neu verteilen (${spent})`}
                  </span>
                  <span class="werte-respec-cost">
                    <Coin />
                    {formatCompact(respecGold)}
                    {canAffordRespec && confirmRespec ? (
                      <span class="werte-respec-remaining"> (übrig: {formatCompact(gold - respecGold)})</span>
                    ) : !canAffordRespec ? (
                      <span class="werte-respec-missing">({formatMissingGold(respecGold, gold)})</span>
                    ) : null}
                  </span>
                </button>
              ) : null}
            </div>
          )}
        </Modal>
      ) : null}

      {record ? (
        <RecordFamily
          exercise={record}
          name={EXERCISE_NAME[record]}
          rows={familyRecordRows(props.familyRecords, record, props.memberNames)}
          self={props.person}
          onClose={() => setRecord(null)}
        />
      ) : null}
      {shield ? (
        <ShieldFamily
          weeksInRow={view.series.weeksInRow}
          qualifyingDaysThisWeek={qualifyingDaysThisWeek}
          shields={shields}
          filled={filled}
          level={view.level}
          bonus={view.series.bonus}
          current={familySeriesRows(props.familySeries, "weeksInRow", props.memberNames)}
          longest={familySeriesRows(props.familySeries, "longestWeeks", props.memberNames)}
          family={props.family}
          self={props.person}
          onClose={() => setShield(false)}
        />
      ) : null}
    </section>
  );
}

const WEEKDAYS = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"] as const;

function WeekDays(props: { days: readonly [number, number, number, number, number, number, number] }) {
  const caption = WEEKDAYS.map((label, index) => `${label} ${displayXp(props.days[index] ?? 0)} XP`).join(", ");
  return (
    <section class="week-days" data-testid="week-chart-slot" aria-label={`Wochenchart ${caption}`}>
      {props.days.map((tenths, index) => (
        <span
          class={tenths > 0 ? "week-day on" : "week-day"}
          key={WEEKDAYS[index]}
          data-testid={`week-bar-${index}`}
          data-tenths={tenths}
        >
          <span class="week-mark" />
          <span class="week-label">{WEEKDAYS[index]}</span>
        </span>
      ))}
    </section>
  );
}
