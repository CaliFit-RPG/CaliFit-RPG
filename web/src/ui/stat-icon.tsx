import type { Attribute } from "../engine";
import { bonusIcon } from "./gear-bonus-icons";

export type DerivedStatKey =
  | "life"
  | "damage"
  | "weaponDamage"
  | "dps"
  | "armor"
  | "dodge"
  | "block"
  | "cdr"
  | "thorns"
  | "rate"
  | "critChance"
  | "critDmg"
  | "magicFind"
  | "gold";

/** Aussagekräftige Symbole für Grundwerte (auch für Kinder, die noch nicht lesen können). */
export function StatIcon(props: { attribute: Attribute; size?: number }) {
  const size = props.size ?? 18;
  if (props.attribute === "STR") {
    return (
      <svg class="stat-icon" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
        <path d="M18.5 3.5 20.5 5.5 11.5 14.5 9.5 12.5 Z" fill="#f3f5f8" stroke="#3a2416" stroke-width="1.8" stroke-linejoin="round" />
        <path d="M7.5 11.5 12.5 16.5" stroke="#f0a91a" stroke-width="2.4" stroke-linecap="round" />
        <path d="M4.5 19.5 9.5 14.5" stroke="#8a5228" stroke-width="2.6" stroke-linecap="round" />
        <circle cx="4.5" cy="19.5" r="1.6" fill="#f0a91a" stroke="#3a2416" stroke-width="1.2" />
      </svg>
    );
  }
  if (props.attribute === "DEX") {
    return (
      <svg class="stat-icon" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
        <path d="M13.5 2.5 5.5 13 h6 l-1 8.5 8-10.5 h-6 Z" fill="#ffe066" stroke="#3a2416" stroke-width="1.8" stroke-linejoin="round" />
      </svg>
    );
  }
  if (props.attribute === "DEF") {
    return (
      <svg class="stat-icon" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
        <path d="M12 2.8 19.5 5.6 v5.7 c0 4.8-3.2 8.2-7.5 9.9 -4.3-1.7-7.5-5.1-7.5-9.9 V5.6 Z" fill="#d9e4f5" stroke="#3a2416" stroke-width="1.8" stroke-linejoin="round" />
        <path d="M12 5.4 v13.2" stroke="#3a2416" stroke-width="1.4" stroke-linecap="round" />
      </svg>
    );
  }
  return (
    <svg class="stat-icon" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 20.5 C12 20.5 4 15.2 4 9.2 A4.5 4.5 0 0 1 12 6.5 A4.5 4.5 0 0 1 20 9.2 C20 15.2 12 20.5 12 20.5 Z" fill="#e64545" stroke="#3a2416" stroke-width="1.8" stroke-linejoin="round" />
    </svg>
  );
}

/** Passende Symbole für abgeleitete Kampfwerte (konsistent mit den Grundwert- und Skill-Symbolen). */
export function DerivedIcon(props: { stat: DerivedStatKey; size?: number }) {
  const size = props.size ?? 20;
  if (props.stat === "damage") {
    return <StatIcon attribute="STR" size={size} />;
  }
  if (props.stat === "weaponDamage") {
    return (
      <svg class="stat-icon" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
        <path d="M5 19 L14 10" stroke="#8a5228" stroke-width="2.6" stroke-linecap="round" />
        <path d="M12.5 5.5 C16.5 4.2 19.5 6.8 19.8 10.5 C17 11.8 13.8 10.6 11.8 8.2 Z" fill="#d9e4f5" stroke="#3a2416" stroke-width="1.8" stroke-linejoin="round" />
        <path d="M9.5 11.5 L12.5 14.5" stroke="#f0a91a" stroke-width="2.2" stroke-linecap="round" />
      </svg>
    );
  }
  if (props.stat === "dps") {
    return (
      <svg class="stat-icon" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
        <path d="M14.5 2.5 L6.5 12.5 H11.5 L9.5 21.5 L18 11 H13 Z" fill="#f0a91a" stroke="#3a2416" stroke-width="1.8" stroke-linejoin="round" />
      </svg>
    );
  }
  if (props.stat === "armor") {
    return <StatIcon attribute="DEF" size={size} />;
  }
  if (props.stat === "life") {
    return <StatIcon attribute="END" size={size} />;
  }
  if (props.stat === "rate") {
    return <StatIcon attribute="DEX" size={size} />;
  }
  if (props.stat === "dodge") {
    return (
      <svg class="stat-icon" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
        <path d="M4 9.5 c3.5-3.5 9.5-3.5 13 0" fill="none" stroke="#1d6fd6" stroke-width="2.2" stroke-linecap="round" />
        <path d="M14.5 6.8 18 9.8 14 11.6" fill="none" stroke="#1d6fd6" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
        <path d="M6 15.5 c3.5-2.5 8-2.5 11.5 0" fill="none" stroke="#27a347" stroke-width="2.2" stroke-linecap="round" />
      </svg>
    );
  }
  if (props.stat === "block") {
    return bonusIcon("block", size);
  }
  if (props.stat === "cdr") {
    return bonusIcon("cdr", size);
  }
  if (props.stat === "thorns") {
    return bonusIcon("thorns", size);
  }
  if (props.stat === "critChance") {
    return bonusIcon("critChance", size);
  }
  if (props.stat === "critDmg") {
    return bonusIcon("critDmg", size);
  }
  if (props.stat === "gold") {
    return bonusIcon("gold", size);
  }
  if (props.stat === "magicFind") {
    return bonusIcon("magicFind", size);
  }
  return bonusIcon("magicFind", size);
}
