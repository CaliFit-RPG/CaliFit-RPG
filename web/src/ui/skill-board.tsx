import { useEffect, useRef, useState } from "preact/hooks";
import { today, type GameEvent, type PersonId } from "../engine";
import { skillSvg } from "../bilderbuch/skills";
import type { CompanionId } from "../game/companions";
import { goldOf } from "../game/project-game";
import { CompanionBoard } from "./companion-board";
import {
  ACTIVE_SKILLS,
  PASSIVE_SKILLS,
  PASSIVE_SLOT2_LEVEL,
  SKILLS,
  SKILL_TIERS,
  canUnlockSkill,
  effectiveSkillLevels,
  loadoutOf,
  ownedSkillIds,
  passiveLoadoutOf,
  placePassiveSkill,
  placeSkill,
  skillById,
  skillLevelsOf,
  skillTierStatus,
  skillUpgradeCost,
  unlockedPassiveSlots,
  type SkillId,
  type SkillTier,
} from "../game/skills";
import { groupSkills, swapSlots } from "./skill-order";
import { skillCardState } from "../game/skill-facts";
import { DetailCard } from "./detail-card";
import { SkillIcon } from "./skill-icons";
import { SkillDetailBody } from "./skill-detail";
import { formatCompact, formatMissingGold } from "./format";
import "./skill-board.css";

function slotName(name: string): string {
  return name
    .replace("Vorbeischleichen", "Vorbei\u00adschleich\u200ben")
    .replace("Donnerschlag", "Donner\u00adschlag")
    .replace("Dornenschild", "Dornen\u00adschild")
    .replace("Kampfrausch", "Kampf\u00adrausch")
    .replace("Scharfblick", "Scharf\u00adblick")
    .replace("Giftklinge", "Gift\u00adklinge")
    .replace("Sternen-Komet", "Sternen-\u200bKomet")
    .replace("Schatten-Zwilling", "Schatten-\u200bZwilling")
    .replace("Titanen-Bollwerk", "Titanen-\u200bBollwerk")
    .replace("Phönix-Herz", "Phönix-\u200bHerz")
    .replace("Lebensquell", "Lebens\u00adquell")
    .replace("Flinkstich", "Flink\u00adstich")
    .replace("Spaltklinge", "Spalt\u00adklinge")
    .replace("Klingensturm", "Klingen\u00adsturm")
    .replace("Schildstoß", "Schild\u00adstoß")
    .replace("Lebenswelle", "Lebens\u00adwelle")
    .replace("Schattenhieb", "Schatten\u00adhieb")
    .replace("Frostpanzer", "Frost\u00adpanzer")
    .replace("Seelenfeuer", "Seelen\u00adfeuer")
    .replace("Berserker-Zorn", "Berserker-\u200bZorn")
    .replace("Zeitklinge", "Zeit\u00adklinge")
    .replace("Aegis-Licht", "Aegis-\u200bLicht")
    .replace("Weltenbaum", "Welten\u00adbaum")
    .replace("Lichtfunke", "Licht\u00adfunke")
    .replace("Glückspfad", "Glücks\u00adpfad")
    .replace("Standfest", "Stand\u00adfest")
    .replace("Eisenhaut", "Eisen\u00adhaut")
    .replace("Mutsprung", "Mut\u00adsprung")
    .replace("Wuchthieb", "Wucht\u00adhieb")
    .replace("Felsblick", "Fels\u00adblick")
    .replace("Blutdurst", "Blut\u00addurst")
    .replace("Erdbeben", "Erd\u00adbeben")
    .replace("Kriegsbeute", "Kriegs\u00adbeute")
    .replace("Notfunke", "Not\u00adfunke")
    .replace("Wachschild", "Wach\u00adschild")
    .replace("Kraftschub", "Kraft\u00adschub")
    .replace("Heilnebel", "Heil\u00adnebel")
    .replace("Brechhieb", "Brech\u00adhieb")
    .replace("Spiegelwall", "Spiegel\u00adwall")
    .replace("Sonnensturm", "Sonnen\u00adsturm")
    .replace("Kraftader", "Kraft\u00adader")
    .replace("Flinkfuß", "Flink\u00adfuß")
    .replace("Lebensfunke", "Lebens\u00adfunke")
    .replace("Wuchtfluss", "Wucht\u00adfluss")
    .replace("Adlerauge", "Adler\u00adauge")
    .replace("Schildwacht", "Schild\u00adwacht")
    .replace("Schmetterkraft", "Schmetter\u00adkraft")
    .replace("Reflexblick", "Reflex\u00adblick")
    .replace("Dornenhaut", "Dornen\u00adhaut")
    .replace("Windgeist", "Wind\u00adgeist")
    .replace("Quellherz", "Quell\u00adherz")
    .replace("Titanenkraft", "Titanen\u00adkraft")
    .replace("Klingentanz", "Klingen\u00adtanz")
    .replace("Bollwerkhaut", "Bollwerk\u00adhaut");
}

/** Kauf und Plätze. Der Kampf liest die Plätze erst im nächsten Schritt. */
export function SkillBoard(props: {
  events: readonly GameEvent[];
  person: PersonId;
  day?: string;
  initialTab?: "hero" | "passive" | "companion";
  heroLevel?: number;
  attrs?: { readonly str: number; readonly dex: number; readonly def: number; readonly end: number };
  gearSkillBonus?: Readonly<Record<string, number>>;
  onUnlock: (skillId: SkillId, autoSlot?: boolean) => void;
  onUpgradeSkill?: (skillId: SkillId, expectedToLevel?: number) => Promise<boolean> | void;
  onUpgradeSkillBatch?: (skillId: SkillId, expectedFromLevel: number, targetLevel: number) => Promise<boolean> | void;
  onLoadout: (slots: readonly (SkillId | null)[]) => void;
  onPassiveLoadout?: (slots: readonly (SkillId | null)[]) => void;
  onChooseCompanion?: (companionId: CompanionId | null) => Promise<boolean> | void;
  onUpgradeCompanionSkill?: (companionId: CompanionId, skillId: string, toLevel: number) => Promise<boolean> | void;
  onSelectCompanionSkill?: (companionId: CompanionId, row: 1 | 2 | 3 | 4, skillId: string | null) => Promise<boolean> | void;
  onBack: () => void;
}) {
  const [boardTab, setBoardTab] = useState<"hero" | "passive" | "companion">(props.initialTab ?? "hero");
  useEffect(() => {
    if (props.initialTab !== undefined) {
      setBoardTab(props.initialTab);
    }
  }, [props.initialTab]);
  const heroLevel = props.heroLevel ?? 99;
  const gold = goldOf(props.events, props.person);
  const owned = ownedSkillIds(props.events, props.person);
  const baseLevels = skillLevelsOf(props.events, props.person);
  const effLevels = effectiveSkillLevels(props.events, props.person, props.gearSkillBonus ?? {});
  const loadout = loadoutOf(props.events, props.person);
  const passiveLoadout = passiveLoadoutOf(props.events, props.person, heroLevel);
  const passiveMaxSlots = unlockedPassiveSlots(heroLevel);
  const groups = groupSkills(owned, loadout, "active");
  const passiveGroups = groupSkills(owned, passiveLoadout, "passive");
  const offers = [...groups.open, ...groups.locked];
  const passiveOffers = [...passiveGroups.open, ...passiveGroups.locked];
  const [openId, setOpenId] = useState<SkillId | null>(null);
  const [replace, setReplace] = useState<number | null>(null);
  const anchor = useRef<HTMLElement | null>(null);
  const boardRef = useRef<HTMLElement>(null);
  const openRef = useRef<SkillId | null>(null);
  const hover = useRef(0);
  const hoverSuppressUntil = useRef(0);
  const openedByHover = useRef(false);
  const tray = useRef<HTMLDivElement>(null);
  const loadoutRef = useRef(loadout);
  const suppressClick = useRef(false);
  const gestureRef = useRef<{ cancel: () => void } | null>(null);
  const [drag, setDrag] = useState<{ from: number; dx: number; dy: number; target: number; shiftX: number; shiftY: number; reduced: boolean } | null>(null);
  const [live, setLive] = useState("");
  loadoutRef.current = loadout;
  openRef.current = openId;
  const canHover = typeof window !== "undefined" && window.matchMedia("(hover: hover)").matches;
  const skill = openId === null ? undefined : skillById(openId);
  const isOpenPassive = skill?.kind === "passive";
  const openSlots = isOpenPassive ? passiveLoadout : loadout;
  const lockedPassiveSlots = isOpenPassive && passiveMaxSlots < 2 ? new Set([1]) : undefined;
  const state = openId === null ? null : skillCardState(props.events, props.person, openId, heroLevel);
  const rawAim = state === null ? null : replace !== null && !(lockedPassiveSlots?.has(replace) ?? false) ? replace : state.aim;
  const aim = rawAim !== null && (lockedPassiveSlots?.has(rawAim) ?? false) ? 0 : rawAim;
  const openTierStat = skill === undefined ? null : skillTierStatus(skill.tier, heroLevel, owned, skill.kind);
  const prevTierName = skill !== undefined && skill.tier > 1 ? SKILL_TIERS[(skill.tier - 1) as SkillTier].name : "";
  const tierLockText =
    skill !== undefined && openTierStat !== null && !openTierStat.unlocked
      ? `Benötigt Helden-Stufe ${openTierStat.needLevel} (aktuell ${heroLevel}) & ${openTierStat.havePrev}/${openTierStat.needPrev} ${prevTierName}-Fähigkeiten.`
      : null;

  useEffect(
    () => () => {
      window.clearTimeout(hover.current);
      gestureRef.current?.cancel();
    },
    [],
  );

  useEffect(() => {
    if (drag === null) {
      return;
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") {
        return;
      }
      gestureRef.current?.cancel();
      setDrag(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drag]);

  function close() {
    window.clearTimeout(hover.current);
    hoverSuppressUntil.current = Date.now() + 260;
    openedByHover.current = false;
    setOpenId(null);
    setReplace(null);
  }

  function openCard(id: SkillId, node: HTMLElement, fromHover: boolean) {
    if (!fromHover && openRef.current === id && anchor.current === node && !openedByHover.current) {
      close();
      return;
    }
    if (fromHover && Date.now() < hoverSuppressUntil.current) {
      return;
    }
    anchor.current = node;
    openedByHover.current = fromHover;
    setReplace(null);
    setOpenId(id);
  }

  function skillName(id: SkillId | null): string {
    return id === null ? "" : (SKILLS.find((item) => item.id === id)?.name ?? "");
  }

  function slotBoxes(): DOMRect[] {
    return [...(tray.current?.querySelectorAll<HTMLElement>(".skill-place") ?? [])].map((node) => node.getBoundingClientRect());
  }

  function commitMove(from: number, to: number) {
    const slots = loadoutRef.current;
    const name = skillName(slots[from] ?? null);
    props.onLoadout(swapSlots(slots, from, to));
    if (name !== "") {
      setLive(`${name}, Platz ${to + 1}`);
    }
    requestAnimationFrame(() => {
      document.querySelector<HTMLElement>(`[data-testid="skill-slot-${to}"]`)?.focus();
    });
  }

  function startDrag(event: PointerEvent, index: number) {
    suppressClick.current = false;
    if (event.pointerType === "mouse" && event.button !== 0) {
      return;
    }
    const node = event.currentTarget;
    if (!(node instanceof HTMLElement)) {
      return;
    }
    const pointerId = event.pointerId;
    const originX = event.clientX;
    const originY = event.clientY;
    const gesture = { mode: "pending" as "pending" | "drag" | "scroll" | "cancel", done: false };
    let frozen: DOMRect[] = slotBoxes();
    const detachListeners = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", abort);
    };
    gestureRef.current = {
      cancel: () => {
        gesture.mode = "cancel";
        gesture.done = true;
        detachListeners();
        gestureRef.current = null;
      },
    };
    const finish = (ev: PointerEvent, cancelled: boolean) => {
      if (gesture.done || ev.pointerId !== pointerId) {
        return;
      }
      gesture.done = true;
      detachListeners();
      gestureRef.current = null;
      const wasDrag = gesture.mode === "drag" || gesture.mode === "cancel";
      setDrag(null);
      if (!wasDrag) {
        return;
      }
      suppressClick.current = true;
      if (cancelled || gesture.mode !== "drag") {
        return;
      }
      const band = tray.current?.getBoundingClientRect();
      const outside = band !== undefined && (ev.clientY < band.top - 48 || ev.clientY > band.bottom + 48);
      const target = nearestFrozen(ev.clientX);
      if (outside || target === index) {
        return;
      }
      commitMove(index, target);
    };
    const move = (ev: PointerEvent) => {
      if (gesture.done || ev.pointerId !== pointerId || gesture.mode === "scroll" || gesture.mode === "cancel") {
        return;
      }
      const dx = ev.clientX - originX;
      const dy = ev.clientY - originY;
      if (gesture.mode === "pending") {
        if (Math.hypot(dx, dy) < 8) {
          return;
        }
        if (Math.abs(dx) <= Math.abs(dy)) {
          gesture.mode = "scroll";
          return;
        }
        gesture.mode = "drag";
        frozen = slotBoxes();
        suppressClick.current = true;
        try {
          node.setPointerCapture(pointerId);
        } catch {
          /* Der Zeiger kann schon weg sein. */
        }
      }
      ev.preventDefault();
      const target = nearestFrozen(ev.clientX);
      const origin = frozen[index];
      const goal = frozen[target];
      const shiftX = origin !== undefined && goal !== undefined ? origin.left + origin.width / 2 - (goal.left + goal.width / 2) : 0;
      const shiftY = origin !== undefined && goal !== undefined ? origin.top + origin.height / 2 - (goal.top + goal.height / 2) : 0;
      setDrag({
        from: index,
        dx,
        dy,
        target,
        shiftX,
        shiftY,
        reduced: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
      });
    };
    const up = (ev: PointerEvent) => finish(ev, gesture.mode === "cancel");
    const abort = (ev: PointerEvent) => {
      gesture.mode = "cancel";
      finish(ev, true);
    };
    const nearestFrozen = (x: number) => {
      let best = 0;
      let dist = Number.POSITIVE_INFINITY;
      frozen.forEach((box, slot) => {
        const next = Math.abs(x - (box.left + box.width / 2));
        if (next < dist) {
          dist = next;
          best = slot;
        }
      });
      return best;
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", abort);
  }

  function onSlotKey(event: KeyboardEvent, index: number) {
    const id = loadout[index] ?? null;
    if (id === null) {
      return;
    }
    const dir = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 0;
    if (dir === 0) {
      return;
    }
    const to = index + dir;
    if (to < 0 || to > 3) {
      return;
    }
    event.preventDefault();
    commitMove(index, to);
  }

  function act() {
    if (openId === null || state === null || (aim === null && state.kind !== "buy")) {
      return;
    }
    if (state.kind === "buy") {
      props.onUnlock(openId);
      return;
    }
    if ((state.kind === "slot" || state.kind === "swap") && aim !== null) {
      if (isOpenPassive) {
        props.onPassiveLoadout?.(placePassiveSkill(passiveLoadout, openId, aim === 1 && passiveMaxSlots >= 2 ? 1 : 0));
      } else {
        props.onLoadout(placeSkill(loadout, openId, aim));
      }
      close();
    }
  }

  const checkLabel = state?.kind === "slot" || state?.kind === "swap" ? "Einlegen" : "Kaufen";

  const hasFreeSlot = loadout.some((id) => id === null);
  const canPlaceAny = hasFreeSlot && groups.open.some((id) => !loadout.includes(id));
  const canBuyAny = groups.locked.some((id) => {
    const item = skillById(id);
    return item !== undefined && canUnlockSkill(item.id, heroLevel, owned) && gold >= item.gold;
  });

  const hasFreePassiveSlot = passiveLoadout.slice(0, passiveMaxSlots).some((id) => id === null);
  const canPlaceAnyPassive = hasFreePassiveSlot && passiveGroups.open.some((id) => !passiveLoadout.includes(id));
  const canBuyAnyPassive = passiveGroups.locked.some((id) => {
    const item = skillById(id);
    return item !== undefined && canUnlockSkill(item.id, heroLevel, owned) && gold >= item.gold;
  });
  const hasFreeForOpen = isOpenPassive ? hasFreePassiveSlot : hasFreeSlot;

  function switchTab(next: "hero" | "passive" | "companion") {
    close();
    setBoardTab(next);
    boardRef.current?.scrollTo({ top: 0 });
  }

  return (
    <section class="skill-board" data-testid="skill-board" ref={boardRef}>
      <div class="skill-board-head">
      <p class="skill-live" aria-live="polite">
        {live}
      </p>
      <div class="skill-board-bar">
        <button type="button" data-testid="skill-back" onClick={props.onBack}>
          Zurück
        </button>
        <div class="skill-board-switch" role="tablist" aria-label="Fähigkeitsansicht">
          <button
            type="button"
            role="tab"
            aria-selected={boardTab === "hero"}
            class={boardTab === "hero" ? "skill-switch-tab is-on" : "skill-switch-tab"}
            data-testid="skills-tab-hero"
            onClick={() => switchTab("hero")}
          >
            Aktiv
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={boardTab === "passive"}
            class={boardTab === "passive" ? "skill-switch-tab is-on" : "skill-switch-tab"}
            data-testid="skills-tab-passive"
            onClick={() => switchTab("passive")}
          >
            Passiv
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={boardTab === "companion"}
            class={boardTab === "companion" ? "skill-switch-tab is-on" : "skill-switch-tab"}
            data-testid="skills-tab-companion"
            onClick={() => switchTab("companion")}
          >
            Begleiter
          </button>
        </div>
        <span class="skill-bar-spacer" aria-hidden="true" />
      </div>
      {boardTab === "hero" ? (
      <div class="skill-board-slots" ref={tray}>
        {loadout.map((id, index) => {
          const slotLv = id === null ? 0 : baseLevels[id] || 1;
          const slotUpgradeCost = id === null ? null : skillUpgradeCost(id, slotLv);
          const slotUpgradeable = id !== null && slotUpgradeCost !== null && gold >= slotUpgradeCost;
          return (
            <button
              key={index}
              type="button"
              class={`skill-place${id === null ? " is-empty" : ""}${id === null && (canPlaceAny || canBuyAny) ? " is-inviting" : ""}${slotUpgradeable ? " is-upgrade" : ""}${drag?.from === index ? " is-drag" : ""}${drag !== null && drag.target === index && drag.target !== drag.from ? " is-aim" : ""}${drag !== null && drag.target === index && drag.target !== drag.from && id !== null ? " is-preview" : ""}`}
              data-testid={`skill-slot-${index}`}
              data-skill={id ?? ""}
              data-upgradeable={slotUpgradeable ? "1" : "0"}
              aria-label={
                id === null
                  ? `Freier Fähigkeitsplatz ${index + 1} von 4`
                  : `${skillName(id)}, Platz ${index + 1} von 4${slotUpgradeable ? ", aufwertbar" : ""}`
              }
              style={
                drag?.from === index
                  ? { transform: `translate(${drag.dx}px, ${drag.dy}px)${drag.reduced ? "" : " scale(1.06)"}` }
                  : drag !== null && drag.target === index && drag.target !== drag.from && id !== null
                    ? { transform: `translate(${drag.shiftX}px, ${drag.shiftY}px)` }
                    : undefined
              }
              onPointerDown={(event) => {
                if (id !== null) {
                  startDrag(event, index);
                }
              }}
              onKeyDown={(event) => onSlotKey(event, index)}
              onClick={(event) => {
                if (suppressClick.current) {
                  suppressClick.current = false;
                  event.preventDefault();
                  return;
                }
                if (id !== null) {
                  openCard(id, event.currentTarget, false);
                  return;
                }
                const targetSkill =
                  offers.find((offerId) => owned.has(offerId) && !loadout.includes(offerId)) ??
                  offers.find((offerId) => canUnlockSkill(offerId, heroLevel, owned) && gold >= (skillById(offerId)?.gold ?? Number.POSITIVE_INFINITY)) ??
                  offers.find((offerId) => !owned.has(offerId));
                if (targetSkill !== undefined) {
                  const node = document.querySelector<HTMLElement>(`[data-testid="skill-card-${targetSkill}"]`);
                  if (node !== null) {
                    node.scrollIntoView({ behavior: "smooth", block: "center" });
                    node.focus();
                  }
                }
              }}
            >
              <span class="skill-face-wrap">
                <span class="skill-face">
                  {id === null ? <span class="skill-empty-plus" aria-hidden="true">+</span> : <span dangerouslySetInnerHTML={{ __html: skillSvg(id) }} />}
                </span>
                {slotUpgradeable ? (
                  <span class="skill-slot-up" data-testid={`skill-slot-up-${index}`} aria-hidden="true">
                    ↑
                  </span>
                ) : null}
              </span>
              <b>{id === null ? "Frei" : slotName(SKILLS.find((item) => item.id === id)?.name ?? "")}</b>
            </button>
          );
        })}
      </div>
      ) : null}
      {boardTab === "passive" ? (
        <div class="skill-board-slots is-passive" data-testid="passive-slots-tray">
          {passiveLoadout.map((id, index) => {
            const slotLocked = index >= passiveMaxSlots;
            const slotLv = id === null ? 0 : baseLevels[id] || 1;
            const slotUpgradeCost = id === null ? null : skillUpgradeCost(id, slotLv);
            const slotUpgradeable = !slotLocked && id !== null && slotUpgradeCost !== null && gold >= slotUpgradeCost;
            return (
              <button
                key={index}
                type="button"
                class={`skill-place is-passive${slotLocked ? " is-slot-locked" : id === null ? " is-empty" : ""}${!slotLocked && id === null && (canPlaceAnyPassive || canBuyAnyPassive) ? " is-inviting" : ""}${slotUpgradeable ? " is-upgrade" : ""}`}
                data-testid={`passive-slot-${index}`}
                data-skill={slotLocked ? "" : (id ?? "")}
                data-locked={slotLocked ? "1" : "0"}
                data-upgradeable={slotUpgradeable ? "1" : "0"}
                disabled={slotLocked}
                aria-label={
                  slotLocked
                    ? `Passiv-Platz ${index + 1} von 2, gesperrt bis Stufe ${PASSIVE_SLOT2_LEVEL}`
                    : id === null
                      ? `Freier Passiv-Platz ${index + 1} von 2`
                      : `${skillName(id)}, Passiv-Platz ${index + 1} von 2${slotUpgradeable ? ", aufwertbar" : ""}`
                }
                onClick={(event) => {
                  if (slotLocked) {
                    return;
                  }
                  if (id !== null) {
                    openCard(id, event.currentTarget, false);
                    return;
                  }
                  const targetSkill =
                    passiveOffers.find((offerId) => owned.has(offerId) && !passiveLoadout.includes(offerId)) ??
                    passiveOffers.find((offerId) => canUnlockSkill(offerId, heroLevel, owned) && gold >= (skillById(offerId)?.gold ?? Number.POSITIVE_INFINITY)) ??
                    passiveOffers.find((offerId) => !owned.has(offerId));
                  if (targetSkill !== undefined) {
                    const node = document.querySelector<HTMLElement>(`[data-testid="skill-card-${targetSkill}"]`);
                    if (node !== null) {
                      node.scrollIntoView({ behavior: "smooth", block: "center" });
                      node.focus();
                    }
                  }
                }}
              >
                <span class="skill-face-wrap">
                  <span class="skill-face">
                    {slotLocked ? (
                      <SkillIcon name="lock" size={22} />
                    ) : id === null ? (
                      <span class="skill-empty-plus" aria-hidden="true">+</span>
                    ) : (
                      <span dangerouslySetInnerHTML={{ __html: skillSvg(id) }} />
                    )}
                  </span>
                  {slotUpgradeable ? (
                    <span class="skill-slot-up" data-testid={`passive-slot-up-${index}`} aria-hidden="true">
                      ↑
                    </span>
                  ) : null}
                </span>
                <b>{slotLocked ? `Ab St. ${PASSIVE_SLOT2_LEVEL}` : id === null ? "Frei" : slotName(SKILLS.find((item) => item.id === id)?.name ?? "")}</b>
              </button>
            );
          })}
        </div>
      ) : null}
      </div>
      {boardTab === "companion" ? (
        <CompanionBoard
          events={props.events}
          person={props.person}
          day={props.day ?? today()}
          heroLevel={heroLevel}
          onChooseCompanion={props.onChooseCompanion ?? (() => {})}
          onUpgradeSkill={props.onUpgradeCompanionSkill ?? (() => {})}
          onSelectSkill={props.onSelectCompanionSkill ?? (() => {})}
        />
      ) : (
      <>
      <div class="skill-board-tiers">
        {([1, 2, 3, 4, 5] as const satisfies readonly SkillTier[]).map((tier) => {
          const isPassiveTab = boardTab === "passive";
          const meta = SKILL_TIERS[tier];
          const tStat = skillTierStatus(tier, heroLevel, owned, isPassiveTab ? "passive" : "active");
          const tierSkills = (isPassiveTab ? PASSIVE_SKILLS : ACTIVE_SKILLS).filter((item) => item.tier === tier);
          return (
            <div
              class={`skill-tier-section${tStat.unlocked ? "" : " is-tier-locked"}${tier === 5 ? " is-tier-legend" : ""}`}
              key={tier}
              data-testid={isPassiveTab ? `passive-tier-${tier}` : `skill-tier-${tier}`}
            >
              <div class="skill-tier-head">
                <b class="skill-tier-title">Stufe {tier} · {meta.name}</b>
                <span class={tStat.unlocked ? "skill-tier-level" : "skill-tier-req"}>
                  Ab St. {meta.minLevel}{!tStat.unlocked && tStat.needPrev > 0 ? ` · ${tStat.havePrev}/${tStat.needPrev}` : ""}
                </span>
              </div>
              <div class={`skill-board-grid${isPassiveTab ? " is-passive" : ""}`}>
                {tierSkills.map((item) => {
                  const mine = owned.has(item.id);
                  const inLoadout = isPassiveTab ? passiveLoadout.includes(item.id) : loadout.includes(item.id);
                  const unlockable = canUnlockSkill(item.id, heroLevel, owned);
                  const buyable = !mine && unlockable && gold >= item.gold;
                  const readyToSlot = mine && !inLoadout && (isPassiveTab ? hasFreePassiveSlot : hasFreeSlot);
                  const lv = baseLevels[item.id] || 1;
                  const upgradeCost = mine ? skillUpgradeCost(item.id, lv) : null;
                  const upgradeable = mine && upgradeCost !== null && gold >= upgradeCost;
                  const gearPlus = Math.max(0, Math.floor(props.gearSkillBonus?.[item.id] ?? 0));
                  return (
                    <button
                      key={item.id}
                      type="button"
                      class={`skill-offer${mine ? " is-owned" : " is-locked"}${inLoadout ? " is-in" : ""}${!mine && !unlockable ? " is-tier-locked" : ""}${buyable ? " is-buy" : ""}${readyToSlot ? " is-ready" : ""}${upgradeable ? " is-upgrade" : ""}`}
                      data-testid={`skill-card-${item.id}`}
                      data-buyable={buyable ? "1" : "0"}
                      data-upgradeable={upgradeable ? "1" : "0"}
                      onPointerEnter={(event) => {
                        if (!canHover) {
                          return;
                        }
                        const node = event.currentTarget;
                        window.clearTimeout(hover.current);
                        hover.current = window.setTimeout(() => openCard(item.id, node, true), 150);
                      }}
                      onPointerLeave={() => {
                        if (!canHover || !openedByHover.current) {
                          return;
                        }
                        window.clearTimeout(hover.current);
                        hover.current = window.setTimeout(() => {
                          if (openRef.current === item.id && openedByHover.current) {
                            close();
                          }
                        }, 150);
                      }}
                      onClick={(event) => {
                        window.clearTimeout(hover.current);
                        openCard(item.id, event.currentTarget, false);
                      }}
                    >
                      <span class="skill-face-wrap">
                        <span class="skill-face">
                          <span dangerouslySetInnerHTML={{ __html: skillSvg(item.id) }} />
                        </span>
                        {upgradeable ? (
                          <span class="skill-slot-up" data-testid={`skill-offer-up-${item.id}`} aria-hidden="true">
                            ↑
                          </span>
                        ) : null}
                        {mine && (lv > 1 || gearPlus > 0) ? (
                          <span class="skill-offer-lv" data-testid={`skill-lv-${item.id}`}>
                            {lv}{gearPlus > 0 ? `+${gearPlus}` : ""}
                          </span>
                        ) : null}
                      </span>
                      <b>{slotName(item.name)}</b>
                      {!mine ? (
                        <span class={!unlockable ? "skill-tag is-tier" : buyable ? "skill-tag is-buy" : "skill-tag is-poor"}>
                          {unlockable ? <i aria-hidden="true" /> : <SkillIcon name="lock" size={11} />}
                          {formatCompact(item.gold)}
                        </span>
                      ) : readyToSlot ? (
                        <span class="skill-tag is-ready">Einlegen</span>
                      ) : upgradeable && upgradeCost !== null ? (
                        <span
                          class="skill-tag is-upgrade"
                          data-testid={`skill-upgrade-tag-${item.id}`}
                          aria-label={`Aufwerten für ${upgradeCost} Gold`}
                        >
                          ↑ {formatCompact(upgradeCost)}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
      {openId !== null && skill !== undefined && state !== null ? (
        <DetailCard
          anchor={anchor.current}
          label={skill.name}
          onClose={close}
          onEnter={() => window.clearTimeout(hover.current)}
          onLeave={() => {
            if (!canHover || !openedByHover.current) {
              return;
            }
            hover.current = window.setTimeout(close, 150);
          }}
          footer={
            <>
              {skill.gold > 0 && (state.kind === "buy" || state.kind === "poor" || state.kind === "tier") ? (
                <span class={`skill-cost${state.kind !== "buy" ? " is-poor" : ""}`}>
                  <SkillIcon name="coin" size={28} />
                  <b>{formatCompact(skill.gold)}</b>
                  {state.kind !== "buy" ? (
                    <>
                      <SkillIcon name="lock" size={24} />
                      {state.kind === "poor" ? <span class="detail-missing">{formatMissingGold(skill.gold, gold)}</span> : null}
                    </>
                  ) : null}
                </span>
              ) : null}
              {state.kind === "buy" && hasFreeForOpen ? (
                <button
                  type="button"
                  class="skill-buy-slot"
                  data-testid={`skill-buy-slot-${openId}`}
                  aria-label="Kaufen und einlegen"
                  onClick={() => {
                    props.onUnlock(openId, true);
                    close();
                  }}
                >
                  + Platz
                </button>
              ) : null}
              {state.kind === "placed" || state.kind === "poor" || state.kind === "tier" ? null : (
                <button
                  type="button"
                  class="detail-check"
                  data-testid={`skill-act-${openId}`}
                  aria-label={checkLabel}
                  onClick={act}
                >
                  ✓
                </button>
              )}
            </>
          }
        >
          <SkillDetailBody
            id={openId}
            kind={state.kind}
            aim={aim}
            slots={openSlots}
            lockedSlots={lockedPassiveSlots}
            attrs={props.attrs}
            baseLevel={baseLevels[openId] || 1}
            gearBonus={props.gearSkillBonus?.[openId] ?? 0}
            effLevel={effLevels[openId] || 1}
            tierLockText={tierLockText}
            upgradeCost={skillUpgradeCost(openId, baseLevels[openId] || 1)}
            gold={gold}
            onUpgrade={
              props.onUpgradeSkill
                ? (expectedToLevel: number) => props.onUpgradeSkill?.(openId, expectedToLevel)
                : undefined
            }
            onUpgradeBatch={
              props.onUpgradeSkillBatch
                ? (targetLevel: number) => props.onUpgradeSkillBatch?.(openId, baseLevels[openId] || 1, targetLevel)
                : undefined
            }
            onChip={(index) => {
              if (lockedPassiveSlots?.has(index)) {
                return;
              }
              if (state.kind === "placed" && index === state.aim) {
                if (isOpenPassive) {
                  props.onPassiveLoadout?.(placePassiveSkill(passiveLoadout, openId, index === 1 && passiveMaxSlots >= 2 ? 1 : 0));
                } else {
                  props.onLoadout(placeSkill(loadout, openId, index));
                }
                close();
                return;
              }
              setReplace(index);
            }}
          />
        </DetailCard>
      ) : null}
      </>
      )}
    </section>
  );
}
