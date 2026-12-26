import type { SkillClock } from "../game/fight";

export type CombatHudBuff = {
  readonly key: string;
  readonly label: string;
  readonly tone: "def" | "atk" | "spd" | "dot" | "frost";
};

function sec(ticks: number): number {
  return Math.max(1, Math.ceil(ticks / 20));
}

export function hasActiveCombatShield(kit: SkillClock | undefined, companionShieldHp = 0): boolean {
  if ((companionShieldHp ?? 0) > 0) {
    return true;
  }
  if (!kit) {
    return false;
  }
  return (
    kit.standfest > 0 ||
    (kit.dornenschild ?? 0) > 0 ||
    (kit.bollwerkHp ?? 0) > 0 ||
    (kit.lichtSchildHp ?? 0) > 0 ||
    (kit.frostpanzer ?? 0) > 0 ||
    (kit.aegis ?? 0) > 0 ||
    (kit.spiegelwall ?? 0) > 0 ||
    (kit.weltenDef ?? 0) > 0 ||
    (kit.notfunkeDr ?? 0) > 0
  );
}

export function combatActiveBuffs(input: {
  readonly kit: SkillClock | undefined;
  readonly frostShield: number;
  readonly puddleTicks: number;
  readonly stunTicks: number;
  readonly timeFreezeTicks: number;
  readonly moorJumpDodge?: boolean;
  readonly moorJumpCounter?: boolean;
  readonly companionShieldHp?: number;
  readonly companionDmgBuff?: number;
  readonly companionRateBuff?: number;
  readonly companionCritBuff?: number;
  readonly companionDrBuff?: number;
  readonly companionNextHitPct?: number;
  readonly companionRunBuff?: number;
  readonly spiegelCounter?: boolean;
  readonly vulkanBurnTicks?: number;
}): CombatHudBuff[] {
  const out: CombatHudBuff[] = [];
  const compShield = Math.max(0, Math.ceil(input.companionShieldHp ?? 0));
  if (compShield > 0) {
    out.push({ key: "compShield", label: `🐾 Schild ${compShield}`, tone: "frost" });
  }
  if ((input.companionDmgBuff ?? 0) > 0) {
    out.push({ key: "compDmg", label: `🐾 Kraft ${sec(input.companionDmgBuff ?? 0)}s`, tone: "atk" });
  }
  if ((input.companionRateBuff ?? 0) > 0) {
    out.push({ key: "compRate", label: `🐾 Angriffsgeschw. ${sec(input.companionRateBuff ?? 0)}s`, tone: "spd" });
  }
  if ((input.companionCritBuff ?? 0) > 0) {
    out.push({ key: "compCrit", label: `🐾 Krit ${sec(input.companionCritBuff ?? 0)}s`, tone: "atk" });
  }
  if ((input.companionDrBuff ?? 0) > 0) {
    out.push({ key: "compDr", label: `🐾 Schutz ${sec(input.companionDrBuff ?? 0)}s`, tone: "def" });
  }
  if ((input.companionNextHitPct ?? 0) > 0) {
    out.push({ key: "compHit", label: `🐾 +${Math.round(input.companionNextHitPct ?? 0)}% Schlag`, tone: "atk" });
  }
  if ((input.companionRunBuff ?? 0) > 0) {
    out.push({ key: "compRun", label: `🐾 Lauftempo ${sec(input.companionRunBuff ?? 0)}s`, tone: "spd" });
  }
  const frostNow = Math.max(0, Math.ceil(input.frostShield));
  if (frostNow > 0) {
    out.push({ key: "frost", label: `❄️ Schild ${frostNow}`, tone: "frost" });
  }
  if (input.puddleTicks > 0) {
    out.push({ key: "puddle", label: `💧 Pfütze ${sec(input.puddleTicks)}s`, tone: "def" });
  }
  if (input.stunTicks > 0) {
    out.push({ key: "stun", label: `💫 Betäubt ${sec(input.stunTicks)}s`, tone: "atk" });
  }
  if (input.timeFreezeTicks > 0) {
    out.push({ key: "tfreeze", label: `⏳ Zeitstopp ${sec(input.timeFreezeTicks)}s`, tone: "frost" });
  }
  if ((input.vulkanBurnTicks ?? 0) > 0) {
    out.push({ key: "vulkanBurn", label: `🔥 Brennt ${sec(input.vulkanBurnTicks ?? 0)}s`, tone: "dot" });
  }
  if (input.spiegelCounter) {
    out.push({ key: "spiegelCounter", label: "🪞 Konter +25%", tone: "atk" });
  }
  if (input.moorJumpDodge && input.moorJumpCounter) {
    out.push({ key: "moorJump", label: "🐸 Sprung +40%", tone: "spd" });
  } else if (input.moorJumpDodge) {
    out.push({ key: "moorDodge", label: "🐸 Ausweichen", tone: "spd" });
  } else if (input.moorJumpCounter) {
    out.push({ key: "moorCounter", label: "🐸 +40% Schlag", tone: "atk" });
  }
  const kit = input.kit;
  if (!kit) {
    return out;
  }
  if ((kit.bollwerkHp ?? 0) > 0) {
    out.push({
      key: "bollwerk",
      label: `🛡️ Bollwerk ${Math.max(1, Math.round(kit.bollwerkHp ?? 0))}`,
      tone: "frost",
    });
  }
  if ((kit.lichtSchildHp ?? 0) > 0) {
    out.push({
      key: "lichtschild",
      label: `✨ Schild ${Math.max(1, Math.round(kit.lichtSchildHp ?? 0))}`,
      tone: "frost",
    });
  }
  if ((kit.notfunkeDr ?? 0) > 0) out.push({ key: "notfunkeDr", label: `⚡ Barriere ${sec(kit.notfunkeDr ?? 0)}s`, tone: "def" });
  if (kit.standfest > 0) out.push({ key: "standfest", label: `Schild ${sec(kit.standfest)}s`, tone: "def" });
  if ((kit.dornenschild ?? 0) > 0) out.push({ key: "dornen", label: `Dornen ${sec(kit.dornenschild ?? 0)}s`, tone: "def" });
  if ((kit.frostpanzer ?? 0) > 0) out.push({ key: "frostpanzer", label: `❄️ Panzer ${sec(kit.frostpanzer ?? 0)}s`, tone: "frost" });
  if ((kit.aegis ?? 0) > 0) out.push({ key: "aegis", label: `✨ Aegis ${sec(kit.aegis ?? 0)}s`, tone: "def" });
  if ((kit.weltenDef ?? 0) > 0) out.push({ key: "weltenbaum", label: `🌳 Baum ${sec(kit.weltenDef ?? 0)}s`, tone: "def" });
  if ((kit.regenTicks ?? 0) > 0) out.push({ key: "regen", label: `💚 Heilung ${Math.max(1, Math.ceil(kit.regenTicks ?? 0))}s`, tone: "def" });
  if ((kit.ruheRegenTicks ?? 0) > 0) out.push({ key: "ruheRegen", label: `🌿 Ruhe ${Math.max(1, Math.ceil(kit.ruheRegenTicks ?? 0))}s`, tone: "def" });
  if (kit.mutsprung > 0) out.push({ key: "mut", label: `Mut ${sec(kit.mutsprung)}s`, tone: "atk" });
  if ((kit.kampfrausch ?? 0) > 0) out.push({ key: "rausch", label: `Rausch ${sec(kit.kampfrausch ?? 0)}s`, tone: "atk" });
  if ((kit.scharfblick ?? 0) > 0) out.push({ key: "krit", label: `Krit ${sec(kit.scharfblick ?? 0)}s`, tone: "atk" });
  if ((kit.blutdurst ?? 0) > 0) out.push({ key: "blut", label: `Raub ${sec(kit.blutdurst ?? 0)}s`, tone: "atk" });
  if ((kit.berserker ?? 0) > 0) out.push({ key: "berserker", label: `🔥 Zorn ${sec(kit.berserker ?? 0)}s`, tone: "atk" });
  if ((kit.seelenfeuer ?? 0) > 0) out.push({ key: "seelenfeuer", label: `🔮 Feuer ${sec(kit.seelenfeuer ?? 0)}s`, tone: "atk" });
  if ((kit.zwilling ?? 0) > 0) out.push({ key: "zwilling", label: `⚔️ Zwilling ${sec(kit.zwilling ?? 0)}s`, tone: "atk" });
  if ((kit.flink ?? 0) > 0) out.push({ key: "flink", label: `⚡ Flink ${sec(kit.flink ?? 0)}s`, tone: "spd" });
  if ((kit.klingenDodge ?? 0) > 0) out.push({ key: "klingenDodge", label: `🌪️ Ausw. ${sec(kit.klingenDodge ?? 0)}s`, tone: "spd" });
  if ((kit.schattenDodge ?? 0) > 0) out.push({ key: "schattenDodge", label: `🌑 Ausw. ${sec(kit.schattenDodge ?? 0)}s`, tone: "spd" });
  if (kit.spurt || (kit.spurtFight ?? 0) > 0) out.push({ key: "spurt", label: "Spurt", tone: "spd" });
  if (kit.miss || (kit.missCharges ?? 0) > 0) {
    const charges = kit.missCharges ?? 1;
    out.push({ key: "blick", label: charges > 1 ? `Felsblick ×${charges}` : "Felsblick", tone: "def" });
  }
  if ((kit.giftTicks ?? 0) > 0) {
    const secStr = (Math.round((kit.giftTicks ?? 0) * 7.5) / 10).toString().replace(".", ",");
    out.push({ key: "gift", label: `Gift ${secStr}s`, tone: "dot" });
  }
  if ((kit.kometDebuff ?? 0) > 0) out.push({ key: "komet", label: `☄️ Verw. ${sec(kit.kometDebuff ?? 0)}s`, tone: "dot" });
  if ((kit.schildWeak ?? 0) > 0) out.push({ key: "schildWeak", label: `🛡️ Schw. ${sec(kit.schildWeak ?? 0)}s`, tone: "def" });
  if ((kit.kraftschub ?? 0) > 0) out.push({ key: "kraftschub", label: `💪 Schub ${sec(kit.kraftschub ?? 0)}s`, tone: "atk" });
  if ((kit.nebelTicks ?? 0) > 0) out.push({ key: "heilnebel", label: `🌫️ Nebel ${Math.max(1, Math.ceil(kit.nebelTicks ?? 0))}s`, tone: "def" });
  if ((kit.brechDebuff ?? 0) > 0) out.push({ key: "brechhieb", label: `🔨 Bruch ${sec(kit.brechDebuff ?? 0)}s`, tone: "atk" });
  if ((kit.spiegelwall ?? 0) > 0) out.push({ key: "spiegelwall", label: `🪞 Spiegel ${sec(kit.spiegelwall ?? 0)}s`, tone: "def" });
  if ((kit.sneakBuff ?? 0) > 0) out.push({ key: "schleichen", label: "Hinterhalt (1×)", tone: "spd" });
  if ((kit.sneakDodgeTicks ?? 0) > 0) out.push({ key: "schleichenDodge", label: `👻 Ausw. ${sec(kit.sneakDodgeTicks ?? 0)}s`, tone: "spd" });
  return out;
}

/** Verhindert falsches „BOSS BESIEGT!“ bei einem K.O. im „Nachschlag liefern“-Modus (`prevRemainingHp === 0`). */
export function isFamilyBossDefeatedResult(foeHp: number, prevRemainingHp: number, newRemainingHp: number): boolean {
  return foeHp <= 0 || (prevRemainingHp > 0 && newRemainingHp === 0);
}
