import type { Sex } from "../bilderbuch/colors";
import { Portrait } from "../bilderbuch/figure";
import { foeMarkup } from "../bilderbuch/foe-draw";
import { itemArt } from "../bilderbuch/gear/art";
import type { LootItem } from "../engine/types";
import { BOSS_SKILL_META } from "../game/boss-skills";
import {
  FAMILY_BOSS_BONUS_JOG_MIN,
  FAMILY_BOSS_BONUS_SETS,
  type FamilyBossStatus,
} from "../game/family-boss";
import { formatCompact } from "./format";
import { portraitLook } from "./hero-screen-model";
import { itemWord } from "./mission-found-model";
import { formatJog } from "./sport-amount";
import { Modal } from "./stil/modal";

export function FamilyBossModal(props: {
  status: FamilyBossStatus;
  sex: Sex;
  winLoot: LootItem | null;
  onStartRaid: () => void;
  onClaim50: () => void;
  onClaimWin: () => void;
  onClose: () => void;
}) {
  const { status } = props;
  const shownWinLoot = props.winLoot ?? status.winLoot;
  const bossHtml = foeMarkup(status.boss.id, 0, "boss") ?? "";
  const weekLabel =
    status.daysLeftInWeek === 0
      ? "Endet heute"
      : status.daysLeftInWeek === 1
        ? "Endet morgen"
        : `Noch ${status.daysLeftInWeek} Tage`;
  const nextBossLabel =
    status.daysLeftInWeek === 0
      ? "Ab Mitternacht erscheint der nächste Wochenboss"
      : `Nächster Wochenboss am Montag (in ${status.daysLeftInWeek + 1} Tagen)`;

  return (
    <div class="fboss-layer">
      <Modal banner="Wochenboss" title={status.boss.name} framed onClose={props.onClose}>
        <div class="fboss-modal" data-testid="family-boss-modal">
          <div class="stil-modal-title">{status.boss.name}</div>
          <div class="fboss-stage">
            <div class="fboss-meta-row">
              <span class="fboss-week-chip">{weekLabel}</span>
              {status.defeatedWeeksCount > 0 ? (
                <span class="fboss-trophy-chip" data-testid="fboss-trophies">
                  🏆 {status.defeatedWeeksCount}
                </span>
              ) : null}
            </div>
            <div class="fboss-hero-art" dangerouslySetInnerHTML={{ __html: bossHtml }} />
            <span class="fboss-subtitle">{status.boss.subtitle}</span>
            <div class="fboss-skills-list" aria-label="Spezialattacken">
              {status.boss.skills.map((skillId) => {
                const meta = BOSS_SKILL_META[skillId];
                return (
                  <div key={skillId} class="fboss-skill-row" style={{ "--boss-tint": meta.tint }}>
                    <span class="fboss-skill-chip">⚡ {meta.label.replace(/!$/, "")}</span>
                    <div class="fboss-skill-copy">
                      <span>{meta.desc}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div class="fboss-hp-card">
            <div class="fboss-hp-head">
              <span>{status.defeated ? "Besiegt!" : "Gemeinsame Boss-LP"}</span>
              <b data-testid="fboss-hp-numbers">
                {formatCompact(status.remainingHp)} / {formatCompact(status.maxHp)} ({status.hpPercent}%)
              </b>
            </div>
            <div
              class="fboss-hp-bar"
              data-testid="fboss-hp-bar"
              role="progressbar"
              aria-valuenow={status.remainingHp}
              aria-valuemin={0}
              aria-valuemax={status.maxHp}
            >
              <div class="fboss-hp-segments" style={{ width: `${status.dealtPercent}%` }}>
                {status.contributors.map((member) => (
                  <i
                    key={member.personId}
                    class="fboss-hp-seg"
                    title={`${member.name}: ${formatCompact(member.damage)}`}
                    style={{
                      flexGrow: Math.max(1, member.damage),
                      background: member.color,
                    }}
                  />
                ))}
              </div>
              <span class="fboss-half-mark" aria-hidden="true" />
            </div>
            <div class="fboss-milestones-row" data-testid="fboss-milestones">
              <span class={status.halfReached ? "fboss-milestone-chip is-done" : "fboss-milestone-chip"}>
                🪙 50%: +{formatCompact(status.milestone50Gold)} Gold
              </span>
              <span class={status.defeated ? "fboss-milestone-chip is-done" : "fboss-milestone-chip"}>
                🏆 0%: +{formatCompact(status.winGold)} · +{status.winKeys} 🔑 · 1 Teil
              </span>
            </div>
          </div>

          {status.defeated ? (
            <div class="fboss-victory-card" data-testid="fboss-victory-stats">
              <div class="fboss-victory-head">
                <b>🏆 Gemeinsam besiegt!</b>
                <span class="fboss-victory-next">{nextBossLabel}</span>
              </div>
              <div class="fboss-victory-grid">
                <div class="fboss-victory-stat">
                  <span>Gesamtschaden</span>
                  <b>{formatCompact(status.damageDealt)}</b>
                </div>
                <div class="fboss-victory-stat">
                  <span>Angriffe</span>
                  <b>{status.totalHits}</b>
                </div>
                <div class="fboss-victory-stat">
                  <span>Familie</span>
                  <b>{status.contributors.length}</b>
                </div>
              </div>
            </div>
          ) : null}

          <div class="fboss-team-box" data-testid="fboss-contributors">
            <div class="fboss-team-head">
              <b>Familien-Beiträge</b>
              <span class="fboss-team-bonus" data-testid="fboss-team-bonus">
                {status.teammates.length > 0
                  ? `+${status.teamBonusPct}% Team-Schaden (${status.teammates.length} ${status.teammates.length === 1 ? "Gefährte" : "Gefährten"})`
                  : "Trainiere gemeinsam für Team-Bonus!"}
              </span>
            </div>
            {status.contributors.length === 0 ? (
              <p class="fboss-empty-hint">Noch kein Angriff in dieser Woche — mach den ersten Schlag!</p>
            ) : (
              <div class="fboss-contrib-list">
                {status.contributors.map((member) => (
                  <div key={member.personId} class="fboss-contrib-row" data-testid={`fboss-contrib-${member.personId}`}>
                    <span class="fboss-contrib-dot" style={{ background: member.color }} />
                    <div class="fboss-contrib-face">
                      <Portrait person={member.personId} level={member.level} look={portraitLook(member.look)} frame="who" />
                    </div>
                    <div class="fboss-contrib-main">
                      <span class="fboss-contrib-name">{member.name}</span>
                      <div class="fboss-contrib-meta">
                        <span class="fboss-effort-badge" data-testid={`fboss-effort-${member.personId}`}>
                          {member.hits}×
                        </span>
                      </div>
                    </div>
                    <b class="fboss-contrib-dmg">
                      {formatCompact(member.damage)} ({member.sharePercent}%)
                    </b>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div class="fboss-actions">
            {status.canClaim50 ? (
              <button
                type="button"
                class="fboss-claim-btn is-half"
                data-testid="fboss-claim-50"
                onClick={props.onClaim50}
              >
                50 %-Zwischenziel abholen (+{formatCompact(status.milestone50Gold)} Gold)
              </button>
            ) : status.milestone50Claimed && !status.defeated ? (
              <div class="fboss-claimed-pill">50 %-Belohnung abgeholt ✓</div>
            ) : null}

            {status.canClaimWin ? (
              <button
                type="button"
                class="fboss-claim-btn is-win"
                data-testid="fboss-claim-win"
                onClick={props.onClaimWin}
              >
                Familienschatz öffnen! (+{formatCompact(status.winGold)} Gold · +{status.winKeys} Schlüssel · 1 Teil)
              </button>
            ) : status.winClaimed ? (
              <div class="fboss-claimed-pill is-win" data-testid="fboss-win-claimed">
                {shownWinLoot !== null ? (
                  <>
                    <span
                      class="fboss-loot-tile"
                      dangerouslySetInnerHTML={{
                        __html: itemArt(
                          {
                            id: shownWinLoot.itemId,
                            slot: shownWinLoot.slot,
                            ilvl: shownWinLoot.ilvl,
                            quality: shownWinLoot.quality,
                            uniqueId: shownWinLoot.uniqueId,
                          },
                          props.sex,
                        ).kachel,
                      }}
                    />
                    <span>Schatz erhalten: {itemWord(shownWinLoot)} ✓</span>
                  </>
                ) : (
                  "Familienschatz abgeholt ✓"
                )}
              </div>
            ) : null}

            {!status.defeated || !status.participated ? (
              <>
                <button
                  type="button"
                  class="fboss-go-btn"
                  data-testid="fboss-start"
                  disabled={status.attemptsLeft <= 0}
                  onClick={props.onStartRaid}
                >
                  {status.attemptsLeft > 0
                    ? status.defeated
                      ? "Noch mitfeiern (1 Angriff für Familienschatz)"
                      : `Boss angreifen (${status.attemptsLeft}/${status.attemptLimit} frei)`
                    : `Heute 0/${status.attemptLimit} frei`}
                </button>

                {(() => {
                  const jogShown = Math.min(FAMILY_BOSS_BONUS_JOG_MIN, status.bonus.jogMinutes);
                  const jogText = Math.round(jogShown * 60) % 60 !== 0 ? formatJog(jogShown) : String(Math.round(jogShown));
                  return (
                    <div class={status.bonus.earned ? "fboss-bonus-pill is-done" : "fboss-bonus-pill"} data-testid="fboss-bonus-pill">
                      {status.bonus.earned
                        ? `★ Tages-Bonus aktiv (${status.attemptsLeft}/${status.attemptLimit} frei)`
                        : `Bonus (+1 Angriff): ${Math.min(FAMILY_BOSS_BONUS_SETS, status.bonus.maxExerciseSets)}/${FAMILY_BOSS_BONUS_SETS} Sätze (1 Übung) oder ${jogText}/${FAMILY_BOSS_BONUS_JOG_MIN}m Laufen`}
                    </div>
                  );
                })()}
              </>
            ) : null}
          </div>
        </div>
      </Modal>
    </div>
  );
}
