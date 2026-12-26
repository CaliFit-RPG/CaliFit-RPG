import { useEffect, useState } from "preact/hooks";
import type { SkillId } from "../game/skills";
import { MAX_EFFECTIVE_SKILL_LEVEL, MAX_SKILL_LEVEL, PASSIVE_SLOT2_LEVEL, SKILLS, skillById, skillStyleBonus, skillUpgradeCost } from "../game/skills";
import { SKILL_FACTS, isPassiveSkill, skillLineLabel, skillLineText, skillUpgradePreview, type SkillCardKind } from "../game/skill-facts";
import { skillSvg } from "../bilderbuch/skills";
import { formatCompact, formatMissingGold } from "./format";
import { SkillIcon } from "./skill-icons";

const STYLE_LABELS: Record<"STR" | "DEX" | "DEF" | "END", string> = {
  STR: "Stärke",
  DEX: "Geschick",
  DEF: "Verteidigung",
  END: "Ausdauer",
};

export function SkillDetailBody(props: {
  id: SkillId;
  kind: SkillCardKind;
  aim: number | null;
  slots: readonly (SkillId | null)[];
  lockedSlots?: ReadonlySet<number>;
  attrs?: { readonly str: number; readonly dex: number; readonly def: number; readonly end: number };
  baseLevel?: number;
  gearBonus?: number;
  effLevel?: number;
  tierLockText?: string | null;
  upgradeCost?: number | null;
  gold?: number;
  onUpgrade?: (expectedToLevel: number) => Promise<boolean> | void;
  onUpgradeBatch?: (targetLevel: number) => Promise<boolean> | void;
  onChip: (index: number) => void;
}) {
  const skill = skillById(props.id);
  if (skill === undefined) {
    return null;
  }
  const lines = SKILL_FACTS[props.id];
  const passive = isPassiveSkill(props.id);
  const styleBonus = props.attrs ? skillStyleBonus(props.id, props.attrs) : 0;
  const styleLabel = STYLE_LABELS[skill.styleHint];
  const baseLv = props.baseLevel ?? 1;
  const gearPlus = props.gearBonus ?? 0;
  const effLv = props.effLevel ?? Math.max(1, baseLv);
  const isOwned = props.kind !== "buy" && props.kind !== "poor" && props.kind !== "tier";
  const canAffordUp = props.upgradeCost != null && (props.gold ?? 0) >= props.upgradeCost;
  const canUpgrade = isOwned && props.onUpgrade !== undefined && baseLv < MAX_SKILL_LEVEL && props.upgradeCost != null;
  const [confirmTarget, setConfirmTarget] = useState<number | null>(null);
  const [upgrading, setUpgrading] = useState(false);
  const previewTargetLv = confirmTarget ?? baseLv + 1;
  const nextEffLv = Math.min(MAX_EFFECTIVE_SKILL_LEVEL, effLv + Math.max(1, previewTargetLv - baseLv));
  const previewLines = canUpgrade ? skillUpgradePreview(props.id, effLv, nextEffLv) : null;
  const maxPlan = (() => {
    if (!canUpgrade) return { targetLevel: baseLv, cost: 0 };
    let lv = baseLv;
    let spent = 0;
    const avail = props.gold ?? 0;
    while (lv < MAX_SKILL_LEVEL) {
      const step = skillUpgradeCost(props.id, lv);
      if (step === null || spent + step > avail) break;
      spent += step;
      lv += 1;
    }
    return { targetLevel: lv, cost: spent };
  })();

  useEffect(() => {
    setConfirmTarget(null);
    setUpgrading(false);
  }, [props.id, baseLv]);

  return (
    <div class="skill-detail">
      <div class="skill-detail-head">
        <span class="skill-face skill-hero" dangerouslySetInnerHTML={{ __html: skillSvg(props.id) }} />
        <div class="skill-detail-meta">
          <b class="skill-detail-name">{skill.name}</b>
          <span class="skill-mode-row">
            <span class={passive ? "skill-mode is-passive" : "skill-mode"}>
              {passive ? "Passiv" : skill.oncePerMission ? "1× / Mission" : "Aktiv"}
            </span>
            {isOwned ? (
              <span class="skill-lv-pill" data-testid="skill-detail-level">
                St. {baseLv}
                {gearPlus > 0 ? <em class="skill-lv-plus"> (+{gearPlus})</em> : null}
              </span>
            ) : null}
          </span>
        </div>
      </div>
      {props.kind === "tier" && props.tierLockText ? (
        <p class="skill-tier-lock-note" data-testid="skill-tier-lock-note">
          {props.tierLockText}
        </p>
      ) : null}
      {previewLines !== null ? (
        <div class="upgrade-preview-banner" data-testid="skill-preview-banner">
          Vorschau für St. {previewTargetLv}{gearPlus > 0 ? ` (eff. St. ${nextEffLv})` : ""}
        </div>
      ) : null}
      <span class="skill-style-explain" data-testid={styleBonus > 0 ? "skill-style-bonus" : "skill-style-hint"}>
        <span class={styleBonus > 0 ? "skill-style-badge" : "skill-style-badge is-inactive"}>
          {styleBonus > 0 ? `★ ${styleLabel}-Stil (+${Math.round(styleBonus * 100)} %)` : `Stil: ${styleLabel}`}
        </span>
        <span class="skill-style-why">
          {styleBonus > 0
            ? `Aktiv, weil ${styleLabel} dein höchstes Attribut ist.`
            : `+10 % Wirkung, wenn ${styleLabel} dein höchstes Attribut ist.`}
        </span>
      </span>
      <span class="skill-rows">
        {previewLines !== null
          ? previewLines.map((row, index) => (
              <span class="skill-row" key={`${row.line.icon}-${"form" in row.line ? row.line.form : "cd"}-${index}`}>
                <SkillIcon name={row.line.icon} size={24} />
                <span class="skill-row-label">{row.label}</span>
                {row.changed ? (
                  <span class="upgrade-preview" data-testid={`skill-preview-${index}`}>
                    <b class="upgrade-cur">{row.current}</b>
                    <span class="upgrade-arrow" aria-hidden="true">→</span>
                    <b class="upgrade-next">{row.next}</b>
                  </span>
                ) : (
                  <b>{row.current}</b>
                )}
              </span>
            ))
          : lines.map((line, index) => (
              <span class="skill-row" key={`${line.icon}-${"form" in line ? line.form : "cd"}-${index}`}>
                <SkillIcon name={line.icon} size={24} />
                <span class="skill-row-label">{skillLineLabel(line)}</span>
                <b>{skillLineText(line, skill.cdS, isOwned ? effLv : 1, props.id)}</b>
              </span>
            ))}
      </span>
      {isOwned && props.onUpgrade ? (
        baseLv >= MAX_SKILL_LEVEL ? (
          <span class="skill-upgrade-max" data-testid="skill-upgrade-max">
            Maximalstufe {MAX_SKILL_LEVEL}
            {gearPlus > 0 ? ` (+${gearPlus} Ausrüstung)` : ""}
          </span>
        ) : props.upgradeCost != null ? (
          confirmTarget !== null ? (
            <div class="skill-upgrade-confirm" data-testid={`skill-upgrade-confirm-bar-${props.id}`}>
              <button
                type="button"
                class="skill-confirm-yes"
                data-testid={`skill-upgrade-confirm-${props.id}`}
                aria-label={`Auf Stufe ${confirmTarget} aufwerten`}
                disabled={upgrading}
                onClick={() => {
                  if (upgrading) {
                    return;
                  }
                  const target = confirmTarget;
                  setUpgrading(true);
                  setConfirmTarget(null);
                  const task =
                    target > baseLv + 1 && props.onUpgradeBatch
                      ? props.onUpgradeBatch(target)
                      : props.onUpgrade?.(target);
                  void Promise.resolve(task).finally(() => {
                    setUpgrading(false);
                  });
                }}
              >
                ✓
              </button>
              <span class="skill-confirm-label">
                {(() => {
                  const chosenCost = confirmTarget > baseLv + 1 ? maxPlan.cost : props.upgradeCost;
                  const remaining = (props.gold ?? 0) - chosenCost;
                  return (
                    <>
                      St. {baseLv} → {confirmTarget} · <SkillIcon name="coin" size={16} /> {formatCompact(chosenCost)}
                      {remaining >= 0 ? <span class="skill-upgrade-remaining"> (übrig: {formatCompact(remaining)})</span> : null}
                    </>
                  );
                })()}
              </span>
              <button
                type="button"
                class="skill-confirm-no"
                data-testid={`skill-upgrade-cancel-${props.id}`}
                aria-label="Aufwertung abbrechen"
                onClick={() => setConfirmTarget(null)}
              >
                ×
              </button>
            </div>
          ) : (
            <div class="skill-upgrade-actions">
              <button
                type="button"
                class={`skill-upgrade-btn${canAffordUp ? "" : " is-poor"}`}
                data-testid={`skill-upgrade-${props.id}`}
                disabled={!canAffordUp}
                onClick={() => setConfirmTarget(baseLv + 1)}
              >
                <span>↑ St. {baseLv + 1}</span>
                <span class="skill-upgrade-cost">
                  <SkillIcon name="coin" size={18} />
                  {formatCompact(props.upgradeCost)}
                  {!canAffordUp ? <span class="detail-missing">({formatMissingGold(props.upgradeCost, props.gold ?? 0)})</span> : null}
                </span>
              </button>
              {props.onUpgradeBatch && maxPlan.targetLevel >= baseLv + 2 ? (
                <button
                  type="button"
                  class="skill-upgrade-btn skill-upgrade-max-btn"
                  data-testid={`skill-upgrade-max-${props.id}`}
                  onClick={() => setConfirmTarget(maxPlan.targetLevel)}
                >
                  <span>↑ Max (St. {maxPlan.targetLevel})</span>
                  <span class="skill-upgrade-cost">
                    <SkillIcon name="coin" size={18} />
                    {formatCompact(maxPlan.cost)}
                  </span>
                </button>
              ) : null}
            </div>
          )
        ) : null
      ) : null}
      {props.kind === "buy" || props.kind === "poor" || props.kind === "tier" ? null : (
        <span class="skill-chips">
          {props.slots.map((slot, index) => {
            const lockedSlot = props.lockedSlots?.has(index) ?? false;
            const placed = slot === null ? undefined : SKILLS.find((item) => item.id === slot);
            const mine = !lockedSlot && index === props.aim && props.kind === "placed";
            const aim = !lockedSlot && index === props.aim && props.kind !== "placed";
            return (
              <button
                key={index}
                type="button"
                class={`skill-chip${lockedSlot ? " is-locked" : ""}${mine ? " is-mine" : ""}${aim ? " is-aim" : ""}`}
                data-testid={`skill-chip-${index}`}
                aria-label={lockedSlot ? `Gesperrt bis Stufe ${PASSIVE_SLOT2_LEVEL}` : (placed?.name ?? "leer")}
                disabled={lockedSlot}
                onClick={() => {
                  if (!lockedSlot) {
                    props.onChip(index);
                  }
                }}
              >
                {lockedSlot ? (
                  <SkillIcon name="lock" size={18} />
                ) : placed !== undefined ? (
                  <span dangerouslySetInnerHTML={{ __html: skillSvg(placed.id) }} />
                ) : null}
              </button>
            );
          })}
        </span>
      )}
    </div>
  );
}
