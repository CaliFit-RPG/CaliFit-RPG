import { useMemo, useRef, useState } from "preact/hooks";
import type { GameEvent, PersonId } from "../engine";
import { companionSkillIconSvg, companionSvg } from "../bilderbuch/companions";
import { goldOf } from "../game/project-game";
import {
  COMPANIONS,
  COMPANION_ROW_TITLES,
  COMPANION_ROW_UNLOCK_LEVELS,
  COMPANION_STAGE_LABELS,
  MAX_COMPANION_LEVEL,
  MAX_COMPANION_SKILL_LEVEL,
  companionById,
  companionLevelMult,
  companionLevelPowerPct,
  companionProgress,
  companionSkillById,
  companionSkillCost,
  companionSkillsFor,
  cumulativeSportTotals,
  formatCompanionGoal,
  settleCompanions,
  type CompanionId,
} from "../game/companions";
import { DetailCard } from "./detail-card";
import { ExerciseIcon } from "./exercise-icon";
import { formatCompact, formatMissingGold } from "./format";
import { SkillIcon } from "./skill-icons";
import "./companion-board.css";

const SHORT_NAME: Readonly<Record<CompanionId, string>> = {
  glutloewe: "Glutlöwe",
  silberluchs: "Luchs",
  schildkroete: "Schildkröte",
  sterneneule: "Eule",
  phoenixkueken: "Phönix",
};

/** Begleiter-Auswahl, kumulierter Sport-Fortschritt und 4-Reihen-Skillbaum. */
export function CompanionBoard(props: {
  events: readonly GameEvent[];
  person: PersonId;
  day: string;
  heroLevel: number;
  onChooseCompanion: (companionId: CompanionId | null) => Promise<boolean> | void;
  onUpgradeSkill: (companionId: CompanionId, skillId: string, toLevel: number) => Promise<boolean> | void;
  onSelectSkill: (companionId: CompanionId, row: 1 | 2 | 3 | 4, skillId: string | null) => Promise<boolean> | void;
}) {
  const gold = goldOf(props.events, props.person);
  const totals = useMemo(
    () => cumulativeSportTotals(props.events, props.person, props.day),
    [props.events, props.person, props.day],
  );
  const settled = useMemo(
    () => settleCompanions(props.events, props.person, props.day, props.heroLevel),
    [props.events, props.person, props.day, props.heroLevel],
  );

  const [selectedCompanion, setSelectedCompanion] = useState<CompanionId>(settled.activeId ?? "glutloewe");
  const [openSkillId, setOpenSkillId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const cardAnchor = useRef<HTMLElement | null>(null);

  const def = companionById(selectedCompanion) ?? COMPANIONS[0];
  const progress = companionProgress(def.id, totals, props.heroLevel);
  const levelBonusPct = companionLevelPowerPct(progress.level);
  const levelMult = companionLevelMult(progress.level);
  const isActiveCompanion = settled.activeId === def.id;
  const treeSkills = companionSkillsFor(def.id);
  const rowSelection = settled.selectedByCompanion[def.id];
  const openSkill = openSkillId === null ? undefined : companionSkillById(openSkillId);

  function closeCard() {
    setOpenSkillId(null);
  }

  async function handleBuyOrUpgrade(skillId: string, toLevel: number) {
    if (busy) return;
    setBusy(true);
    try {
      const ok = await Promise.resolve(props.onUpgradeSkill(def.id, skillId, toLevel));
      if (ok && toLevel === 1) {
        closeCard();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleSelectRow(row: 1 | 2 | 3 | 4, skillId: string | null) {
    if (busy) return;
    setBusy(true);
    try {
      await Promise.resolve(props.onSelectSkill(def.id, row, skillId));
      closeCard();
    } finally {
      setBusy(false);
    }
  }

  const nextMissing =
    progress.nextMilestone !== null ? Math.max(0, progress.nextMilestone - progress.amount) : 0;

  return (
    <div class="comp-board" data-testid="companion-board">
      <div class="comp-picker" role="tablist" aria-label="Begleiter wählen">
        {COMPANIONS.map((item) => {
          const prog = companionProgress(item.id, totals, props.heroLevel);
          const selected = item.id === def.id;
          const active = settled.activeId === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={selected}
              class={`comp-tab${selected ? " is-selected" : ""}${active ? " is-active" : ""}`}
              data-testid={`companion-tab-${item.id}`}
              onClick={() => {
                closeCard();
                setSelectedCompanion(item.id);
              }}
            >
              <span class="comp-tab-art" dangerouslySetInnerHTML={{ __html: companionSvg(item.id, prog.stage) }} />
              <span class="comp-tab-name">{SHORT_NAME[item.id]}</span>
              <span class="comp-tab-lv">St. {prog.level}</span>
            </button>
          );
        })}
      </div>

      <section class="comp-hero-card" style={{ "--comp-accent": def.accent }} data-testid={`companion-card-${def.id}`}>
        <div class="comp-hero-top">
          <div class="comp-portrait" dangerouslySetInnerHTML={{ __html: companionSvg(def.id, progress.stage) }} />
          <div class="comp-meta">
            <div class="comp-title-row">
              <strong class="comp-name">{def.name}</strong>
              <div class="comp-title-pills">
                <span class="comp-lv-pill" data-testid="companion-level">
                  St. {progress.level}/{MAX_COMPANION_LEVEL}
                </span>
                {levelBonusPct > 0 ? (
                  <span class="comp-bonus-pill" data-testid="companion-level-bonus">
                    +{levelBonusPct.toFixed(1).replace(".", ",")} % Kraft
                  </span>
                ) : null}
              </div>
            </div>
            <p class="comp-role">
              {COMPANION_STAGE_LABELS[progress.stage]} · {def.roleLabel}
            </p>
            <div class="comp-actions-row">
              <button
                type="button"
                class={`comp-equip-btn${isActiveCompanion ? " is-active" : ""}`}
                data-testid="companion-choose-btn"
                disabled={busy}
                onClick={() => {
                  if (busy) return;
                  setBusy(true);
                  void Promise.resolve(props.onChooseCompanion(isActiveCompanion ? null : def.id)).finally(() => {
                    setBusy(false);
                  });
                }}
              >
                {isActiveCompanion ? "Aktiv ✓ (Ablegen)" : "Mitnehmen"}
              </button>
            </div>
          </div>
        </div>

        <div class="comp-milestone">
          <div class="comp-milestone-head">
            <span class="comp-ex-pill">
              <ExerciseIcon exercise={def.exercise} size={18} />
              <span>
                {formatCompanionGoal(def.exercise, progress.amount)} {def.exerciseLabel}
              </span>
            </span>
            <span class="comp-milestone-next">
              {progress.rawLevel > progress.level
                ? `Begrenzt auf Helden-St. ${props.heroLevel}`
                : progress.nextMilestone !== null
                  ? `Noch ${formatCompanionGoal(def.exercise, nextMissing)} → St. ${progress.level + 1}`
                  : "Meisterstufe erreicht"}
            </span>
          </div>
          <div class="comp-bar" role="progressbar" aria-valuenow={progress.pct} aria-valuemin={0} aria-valuemax={100}>
            <span class="comp-bar-fill" style={{ width: `${progress.pct}%` }} />
          </div>
          {progress.rawLevel > progress.level && progress.nextMilestone !== null ? (
            <p class="comp-cap-note">
              Sport-Meilenstein für St. {progress.rawLevel} erreicht – steigt mit Helden-St. {progress.level + 1} mit auf.
            </p>
          ) : null}
        </div>
      </section>

      <div class="comp-tree" data-testid="companion-tree">
        {([1, 2, 3, 4] as const).map((row) => {
          const reqLv = COMPANION_ROW_UNLOCK_LEVELS[row];
          const rowUnlocked = progress.level >= reqLv;
          const rowItems = treeSkills.filter((s) => s.row === row);
          const activeInRow = rowSelection[row];
          return (
            <div class={`comp-row${rowUnlocked ? "" : " is-locked"}`} key={row} data-testid={`companion-row-${row}`}>
              <div class="comp-row-head">
                <b class="comp-row-title">{COMPANION_ROW_TITLES[row]}</b>
                {!rowUnlocked ? (
                  <span class="comp-row-lock">
                    <SkillIcon name="lock" size={11} /> Ab Begleiter-St. {reqLv}
                  </span>
                ) : null}
              </div>
              <div class={`comp-row-nodes${rowItems.length === 1 ? " is-single" : ""}`}>
                {rowItems.map((item) => {
                  const lv = settled.skillLevels[item.id] ?? 0;
                  const owned = lv >= 1;
                  const isSelected = rowUnlocked && owned && activeInRow === item.id;
                  const nextToLv = owned ? lv + 1 : 1;
                  const nextCost = nextToLv <= MAX_COMPANION_SKILL_LEVEL ? companionSkillCost(row, nextToLv) : null;
                  const buyable = !owned && rowUnlocked && nextCost !== null && gold >= nextCost;
                  const upgradeable = owned && rowUnlocked && nextCost !== null && gold >= nextCost;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      class={`comp-node${owned ? " is-owned" : " is-locked"}${isSelected ? " is-active" : ""}${buyable ? " is-buy" : ""}${upgradeable ? " is-upgrade" : ""}`}
                      data-testid={`companion-skill-${item.id}`}
                      data-owned={owned ? "1" : "0"}
                      data-active={isSelected ? "1" : "0"}
                      data-upgradeable={upgradeable ? "1" : "0"}
                      onClick={(event) => {
                        cardAnchor.current = event.currentTarget;
                        setOpenSkillId((cur) => (cur === item.id ? null : item.id));
                      }}
                    >
                      <span class="comp-node-top">
                        <span class="comp-node-icon" dangerouslySetInnerHTML={{ __html: companionSkillIconSvg(item.icon) }} />
                        <span class="comp-node-text">
                          <span class="comp-node-name">
                            {item.name}
                            {item.tradeoff ? <small class="comp-tradeoff-tag">±</small> : null}
                          </span>
                          <span class="comp-node-desc">{item.effectSummary(owned ? lv : 1, levelMult)}</span>
                        </span>
                      </span>
                      <span class="comp-node-foot">
                        {owned ? (
                          <span class="comp-node-lv">
                            St. {lv}/{MAX_COMPANION_SKILL_LEVEL}
                          </span>
                        ) : null}
                        {isSelected ? <span class="comp-node-pill is-on">Aktiv ✓</span> : null}
                        {!isSelected && owned && !rowUnlocked ? (
                          <span class="comp-node-pill is-tier">
                            <SkillIcon name="lock" size={10} /> Pausiert
                          </span>
                        ) : null}
                        {!isSelected && owned && rowUnlocked ? <span class="comp-node-pill is-choose">Aktivieren</span> : null}
                        {!owned && nextCost !== null ? (
                          <span class={`comp-node-pill ${!rowUnlocked ? "is-tier" : buyable ? "is-buy" : "is-poor"}`}>
                            {!rowUnlocked ? <SkillIcon name="lock" size={10} /> : <i aria-hidden="true" />}
                            {formatCompact(nextCost)}
                          </span>
                        ) : upgradeable && nextCost !== null ? (
                          <span class="comp-node-pill is-upgrade">↑ {formatCompact(nextCost)}</span>
                        ) : null}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {openSkill !== undefined && openSkill.companionId === def.id ? (() => {
        const lv = settled.skillLevels[openSkill.id] ?? 0;
        const owned = lv >= 1;
        const rowUnlocked = progress.level >= COMPANION_ROW_UNLOCK_LEVELS[openSkill.row];
        const isActiveInRow = rowSelection[openSkill.row] === openSkill.id;
        const nextToLv = owned ? lv + 1 : 1;
        const cost = nextToLv <= MAX_COMPANION_SKILL_LEVEL ? companionSkillCost(openSkill.row, nextToLv) : null;
        const canAfford = cost !== null && gold >= cost;
        return (
          <DetailCard
            anchor={cardAnchor.current}
            label={openSkill.name}
            onClose={closeCard}
            footer={
              <>
                {owned && rowUnlocked ? (
                  <button
                    type="button"
                    class={`comp-detail-select${isActiveInRow ? " is-on" : ""}`}
                    data-testid={`companion-skill-select-${openSkill.id}`}
                    disabled={busy}
                    onClick={() => {
                      void handleSelectRow(openSkill.row, isActiveInRow ? null : openSkill.id);
                    }}
                  >
                    {isActiveInRow ? "Deaktivieren" : "Aktivieren"}
                  </button>
                ) : null}
                {cost !== null && rowUnlocked ? (
                  <button
                    type="button"
                    class={`detail-check${canAfford ? "" : " is-off"}`}
                    data-testid={`companion-skill-act-${openSkill.id}`}
                    disabled={!canAfford || busy}
                    aria-label={owned ? `Auf St. ${nextToLv} aufwerten für ${cost} Gold` : `Freischalten für ${cost} Gold`}
                    onClick={() => {
                      void handleBuyOrUpgrade(openSkill.id, nextToLv);
                    }}
                  >
                    ✓
                  </button>
                ) : null}
              </>
            }
          >
            <div class="comp-detail-body">
              <div class="comp-detail-head">
                <span class="comp-detail-face" dangerouslySetInnerHTML={{ __html: companionSkillIconSvg(openSkill.icon) }} />
                <div>
                  <b class="comp-detail-title">{openSkill.name}</b>
                  <p class="comp-detail-sub">
                    {openSkill.kind === "spell" ? "Begleiter-Zauber" : "Begleiter-Aura"} ·{" "}
                    {owned ? `Stufe ${lv} / ${MAX_COMPANION_SKILL_LEVEL}` : "Noch nicht erlernt"}
                  </p>
                </div>
              </div>

              {openSkill.tradeoff && openSkill.penaltySummary ? (
                <p class="comp-detail-warn">⚠️ Nachteil: {openSkill.penaltySummary}</p>
              ) : null}

              <div class="comp-detail-effect">
                <span>{owned ? "Aktuell:" : "Ab Stufe 1:"}</span>
                <b>{openSkill.effectSummary(owned ? lv : 1, levelMult)}</b>
              </div>

              {owned && cost !== null ? (
                <div class="comp-detail-preview">
                  <span>Nächste Stufe ({lv} → {nextToLv}):</span>
                  <b>{openSkill.effectSummary(nextToLv, levelMult)}</b>
                </div>
              ) : null}

              {levelBonusPct > 0 ? (
                <p class="comp-level-note" data-testid="companion-detail-level-note">
                  Inkl. +{levelBonusPct.toFixed(1).replace(".", ",")} % durch Begleiter-St. {progress.level}
                </p>
              ) : null}

              {!rowUnlocked ? (
                <p class="skill-tier-lock-note">
                  Wird mit {def.name} Stufe {COMPANION_ROW_UNLOCK_LEVELS[openSkill.row]} (über {def.exerciseLabel}) freigeschaltet.
                </p>
              ) : cost !== null ? (
                <div class={`comp-detail-cost${canAfford ? "" : " is-poor"}`}>
                  <SkillIcon name="coin" size={22} />
                  <b>{formatCompact(cost)}</b>
                  {canAfford ? (
                    <span class="comp-detail-after">Danach: {formatCompact(Math.max(0, gold - cost))}</span>
                  ) : (
                    <span class="detail-missing">{formatMissingGold(cost, gold)}</span>
                  )}
                </div>
              ) : (
                <p class="skill-upgrade-max">Maximale Stufe erreicht.</p>
              )}
            </div>
          </DetailCard>
        );
      })() : null}
    </div>
  );
}
