import { useState } from "preact/hooks";
import { Portrait } from "../bilderbuch/figure";
import { itemArt } from "../bilderbuch/gear/art";
import type { Sex } from "../bilderbuch/colors";
import { NORDSTERN_ITEM, WINTER_RAIN_KEY_THRESHOLD, WINTER_WIN_STARS, type WinterTreeProgress } from "../game/events";
import { NORDSTERN_OFFSEASON_SHIELD_FRAC, NORDSTERN_SHIELD_FRAC } from "../game/fight";
import { formatCompact } from "./format";
import { portraitLook } from "./hero-screen-model";
import { Modal } from "./stil/modal";

function WinterTreeSvg(props: { stage: 0 | 1 | 2 | 3 | 4; openable: boolean; claimed: boolean }) {
  const { stage, openable, claimed } = props;
  return (
    <svg
      class="winter-tree-svg"
      viewBox="0 0 220 214"
      role="img"
      aria-label={`Familien-Weihnachtsbaum Stufe ${stage} von 4`}
      data-stage={String(stage)}
    >
      <ellipse cx="110" cy="196" rx="82" ry="12" fill="#e6f4ff" stroke="#3a2416" stroke-width="3" />
      <rect x="97" y="160" width="26" height="34" rx="4" fill="#784e2f" stroke="#3a2416" stroke-width="3.5" />
      <polygon points="110,84 38,166 182,166" fill="#23573b" stroke="#3a2416" stroke-width="4" stroke-linejoin="round" />
      <polygon points="110,54 50,126 170,126" fill="#296745" stroke="#3a2416" stroke-width="4" stroke-linejoin="round" />
      <polygon points="110,28 66,86 154,86" fill="#307850" stroke="#3a2416" stroke-width="4" stroke-linejoin="round" />
      <path d="M90 50 Q110 58 130 50 L110 28 Z" fill="#f5fbff" opacity="0.92" />
      <path d="M72 103 Q92 109 106 103 M116 103 Q132 109 148 103" fill="none" stroke="#f5fbff" stroke-width="3.5" stroke-linecap="round" />

      {stage >= 1 ? (
        <g data-tree-layer="lights">
          <path
            d="M80 68 Q110 83 140 68 M64 108 Q110 126 156 108 M50 148 Q110 166 170 148"
            fill="none"
            stroke="#e0a938"
            stroke-width="2.6"
            stroke-linecap="round"
          />
          <g fill="#ffe066" opacity="0.34">
            <circle cx="86" cy="72" r="8.5" />
            <circle cx="110" cy="77" r="9" />
            <circle cx="134" cy="72" r="8.5" />
            <circle cx="72" cy="112" r="9" />
            <circle cx="96" cy="117" r="8.5" />
            <circle cx="124" cy="117" r="8.5" />
            <circle cx="148" cy="112" r="9" />
            <circle cx="58" cy="151" r="9.5" />
            <circle cx="84" cy="157" r="9" />
            <circle cx="110" cy="159" r="9.5" />
            <circle cx="136" cy="157" r="9" />
            <circle cx="162" cy="151" r="9.5" />
          </g>
          <g stroke="#3a2416" stroke-width="1.8">
            <circle cx="86" cy="72" r="4.2" fill="#ffe066" />
            <circle cx="110" cy="77" r="4.5" fill="#fff5ad" />
            <circle cx="134" cy="72" r="4.2" fill="#ffe066" />
            <circle cx="72" cy="112" r="4.4" fill="#fff5ad" />
            <circle cx="96" cy="117" r="4.2" fill="#ffe066" />
            <circle cx="124" cy="117" r="4.2" fill="#fff5ad" />
            <circle cx="148" cy="112" r="4.4" fill="#ffe066" />
            <circle cx="58" cy="151" r="4.6" fill="#ffe066" />
            <circle cx="84" cy="157" r="4.5" fill="#fff5ad" />
            <circle cx="110" cy="159" r="4.6" fill="#ffe066" />
            <circle cx="136" cy="157" r="4.5" fill="#fff5ad" />
            <circle cx="162" cy="151" r="4.6" fill="#ffe066" />
          </g>
        </g>
      ) : null}

      {stage >= 2 ? (
        <g data-tree-layer="ornaments">
          <path
            d="M84 56 Q110 68 136 56 M66 96 Q110 112 154 96 M50 136 Q110 156 170 136"
            fill="none"
            stroke="#fff7dc"
            stroke-width="2.2"
            stroke-dasharray="2 5"
            stroke-linecap="round"
            opacity="0.9"
          />
          <g stroke="#3a2416" stroke-width="2">
            <circle cx="98" cy="60" r="6.5" fill="#e64545" />
            <circle cx="122" cy="61" r="6" fill="#ffd859" />
            <circle cx="82" cy="96" r="7" fill="#4a9ee0" />
            <circle cx="112" cy="98" r="6.8" fill="#e64545" />
            <circle cx="138" cy="96" r="7" fill="#ffd859" />
            <circle cx="68" cy="134" r="7.8" fill="#ffd859" />
            <circle cx="96" cy="138" r="8" fill="#4a9ee0" />
            <circle cx="125" cy="138" r="8" fill="#e64545" />
            <circle cx="152" cy="134" r="7.8" fill="#4a9ee0" />
          </g>
          <g fill="#fffaf0" opacity="0.85">
            <circle cx="96" cy="58" r="2" />
            <circle cx="80" cy="94" r="2.1" />
            <circle cx="110" cy="96" r="2" />
            <circle cx="136" cy="94" r="2.1" />
            <circle cx="66" cy="131" r="2.3" />
            <circle cx="94" cy="135" r="2.3" />
            <circle cx="123" cy="135" r="2.3" />
            <circle cx="150" cy="131" r="2.3" />
          </g>
          <g stroke="#3a2416" stroke-width="1.6" stroke-linejoin="round" fill="#e64545">
            <path d="M110 72 L102 67 L104 75 Z M110 72 L118 67 L116 75 Z" />
            <path d="M90 118 L82 113 L84 121 Z M90 118 L98 113 L96 121 Z" />
            <path d="M134 118 L126 113 L128 121 Z M134 118 L142 113 L140 121 Z" />
          </g>
        </g>
      ) : null}

      {stage >= 3 ? (
        <g data-tree-layer="star">
          <circle cx="110" cy="20" r="20" fill="#ffe066" opacity="0.38" />
          <path
            d="M110 1 L110 7 M92 10 L97 14 M128 10 L123 14 M90 25 L96 23 M130 25 L124 23"
            stroke="#fff6b8"
            stroke-width="2.2"
            stroke-linecap="round"
          />
          <path
            d="M110 4 L114 14 L125 14 L116 21 L120 31 L110 25 L100 31 L104 21 L95 14 L106 14 Z"
            fill="#ffd859"
            stroke="#3a2416"
            stroke-width="2.5"
            stroke-linejoin="round"
          />
          <g fill="#fff9c4">
            <path d="M46 84 L48 90 L54 92 L48 94 L46 100 L44 94 L38 92 L44 90 Z" />
            <path d="M174 78 L176 84 L182 86 L176 88 L174 94 L172 88 L166 86 L172 84 Z" />
            <path d="M32 132 L34 137 L39 139 L34 141 L32 146 L30 141 L25 139 L30 137 Z" />
            <path d="M188 128 L190 133 L195 135 L190 137 L188 142 L186 137 L181 135 L186 133 Z" />
          </g>
        </g>
      ) : null}

      {stage >= 4 ? (
        <g data-tree-layer="presents" stroke="#3a2416" stroke-width="2.5" stroke-linejoin="round">
          <rect x="40" y="170" width="28" height="24" rx="4" fill="#e64545" />
          <rect x="51" y="170" width="6" height="24" fill="#ffd859" stroke-width="1.5" />
          <rect x="150" y="168" width="30" height="26" rx="4" fill="#4a9ee0" />
          <rect x="162" y="168" width="6" height="26" fill="#fffaf0" stroke-width="1.5" />
          <rect x="64" y="177" width="22" height="19" rx="3" fill="#2b8a57" />
          <rect x="73" y="177" width="4" height="19" fill="#ffd859" stroke-width="1.5" />
          <rect x="132" y="177" width="22" height="19" rx="3" fill="#ffd859" />
          <rect x="141" y="177" width="4" height="19" fill="#e64545" stroke-width="1.5" />
          <g class={openable ? "winter-tree-main-gift is-openable" : "winter-tree-main-gift"} opacity={claimed ? 0.55 : 1}>
            <rect x="90" y="169" width="40" height="30" rx="5" fill="#ffd859" />
            <rect x="87" y="165" width="46" height="8" rx="3" fill="#ffe47a" />
            <rect x="106" y="165" width="8" height="34" fill="#e64545" stroke-width="1.8" />
            <path d="M110 165 C98 153 91 159 101 165 Z M110 165 C122 153 129 159 119 165 Z" fill="#e64545" stroke-width="1.8" />
          </g>
        </g>
      ) : null}
    </svg>
  );
}

const STAGE_LABELS: readonly string[] = [
  "Verschneite Tanne",
  "Lichterglanz",
  "Kugeln & Schleifen",
  "Goldener Stern",
  "Pakete unterm Baum!",
];

const TREE_STEPS: readonly { readonly stage: 1 | 2 | 3 | 4; readonly label: string }[] = [
  { stage: 1, label: "1 Licht" },
  { stage: 2, label: "2 Kugeln" },
  { stage: 3, label: "3 Stern" },
  { stage: 4, label: "4 Pakete" },
];

export function WinterEventModal(props: {
  tree: WinterTreeProgress;
  eventStage: number;
  sex: Sex;
  onStartFight: () => void;
  onClaimTree: () => void;
  onClose: () => void;
}) {
  const { tree } = props;
  const [justOpened, setJustOpened] = useState(false);
  const pct = Math.min(100, Math.round((tree.stars / Math.max(1, tree.target)) * 100));
  const nordsternHtml = itemArt(
    { id: NORDSTERN_ITEM.uniqueId, slot: NORDSTERN_ITEM.slot, ilvl: NORDSTERN_ITEM.ilvl, quality: 5, uniqueId: NORDSTERN_ITEM.uniqueId },
    props.sex,
  ).kachel;

  const rewardCopy = tree.ownsNordstern
    ? "In deiner Ausrüstung ✓"
    : tree.canClaim
      ? "Im goldenen Paket!"
      : tree.stage >= 4 && !tree.giftWindowOpen
        ? "Öffnet am 24.–26.12."
        : "Paket ab Stufe 4 · 24.–26.12.";

  return (
    <div class="winter-layer">
      <Modal banner="Winterwacht" title="Winterwacht im Tannental" framed onClose={props.onClose}>
        <div class="winter-modal" data-testid="winter-event-modal">
          <div class="stil-modal-title">Winterwacht im Tannental</div>
          <div class="winter-tree-stage">
            <WinterTreeSvg stage={tree.stage} openable={tree.canClaim} claimed={tree.claimed} />
            <b class="winter-stage-caption">{STAGE_LABELS[tree.stage]}</b>
          </div>

          <div class="winter-step-chips" aria-label="Baum-Stufen">
            {TREE_STEPS.map((step) => (
              <span key={step.stage} class={tree.stage >= step.stage ? "winter-step-chip is-done" : "winter-step-chip"}>
                {step.label}
              </span>
            ))}
          </div>

          <div class="winter-progress-box" title={`1 ★ je Trainingssatz · ${WINTER_WIN_STARS} ★ je Geschenkejagd`}>
            <div class="winter-progress-head">
              <span>Familien-Sterne</span>
              <b data-testid="winter-tree-stars">
                {tree.stars} / {tree.target} ★
              </b>
            </div>
            <div class="winter-progress-bar" role="progressbar" aria-valuenow={tree.stars} aria-valuemin={0} aria-valuemax={tree.target}>
              <span style={{ width: `${pct}%` }} />
            </div>
          </div>

          {tree.contributors.length > 0 ? (
            <div class="winter-contrib-box" data-testid="winter-contributors">
              <div class="winter-contrib-head">
                <b>Sterne-Beiträge</b>
                <span class="winter-contrib-hint">1★ Sport · {WINTER_WIN_STARS}★ Event</span>
              </div>
              <div class="winter-contrib-list">
                {tree.contributors.map((member) => (
                  <div key={member.personId} class="winter-contrib-row" data-testid={`winter-contrib-${member.personId}`}>
                    <div class="winter-contrib-face">
                      <Portrait person={member.personId} level={member.level} look={portraitLook(member.look)} frame="who" />
                    </div>
                    <div class="winter-contrib-main">
                      <span class="winter-contrib-name">{member.name}</span>
                      <span class="winter-contrib-meta">
                        {member.sportSets} Sport · {member.winterWins} Event
                      </span>
                    </div>
                    <div class="winter-contrib-stars">
                      <b>{member.stars} ★</b>
                      {tree.stars > 0 ? <small>{member.sharePercent}%</small> : null}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          <div class="winter-reward-row" title={NORDSTERN_ITEM.legendaryPower.summary}>
            <span class="winter-nordstern-tile" dangerouslySetInnerHTML={{ __html: nordsternHtml }} />
            <div class="winter-reward-copy">
              <b>{NORDSTERN_ITEM.name}</b>
              <span>{rewardCopy}</span>
              <small class="winter-reward-power">
                {NORDSTERN_ITEM.legendaryPower.icon} {NORDSTERN_ITEM.legendaryPower.title}: Kälteschild ({Math.round(NORDSTERN_SHIELD_FRAC * 100)} % LP im Winter, {Math.round(NORDSTERN_OFFSEASON_SHIELD_FRAC * 100)} % sonst)
              </small>
            </div>
          </div>

          <div class="winter-modal-actions">
            {tree.canClaim ? (
              <button
                type="button"
                class="winter-claim-btn"
                data-testid="winter-tree-claim"
                onClick={() => {
                  setJustOpened(true);
                  props.onClaimTree();
                }}
              >
                {tree.ownsNordstern
                  ? `Weihnachtspaket öffnen! (+${tree.keyReward} Schlüssel · +${formatCompact(tree.goldReward)} Gold)`
                  : `Weihnachtspaket öffnen! (Umhang · +${tree.keyReward} Schlüssel · +${formatCompact(tree.goldReward)} Gold)`}
              </button>
            ) : tree.claimed ? (
              <div class="winter-claimed-pill" data-testid="winter-tree-claimed">
                {justOpened
                  ? tree.ownsNordstern
                    ? `Ausgepackt! +${tree.keyReward} Schlüssel & +${formatCompact(tree.goldReward)} Gold erhalten ✓`
                    : `Ausgepackt! Nordstern-Umhang, +${tree.keyReward} Schlüssel & +${formatCompact(tree.goldReward)} Gold erhalten ✓`
                  : "Weihnachtspaket geöffnet ✓"}
              </div>
            ) : tree.stage >= 4 && !tree.giftWindowOpen ? (
              <div class="winter-countdown-pill" data-testid="winter-tree-countdown">
                {tree.daysUntilGift > 0
                  ? `Baum fertig! Pakete öffnen am 24.–26.12. (noch ${tree.daysUntilGift} ${tree.daysUntilGift === 1 ? "Tag" : "Tage"})`
                  : "Baum fertig! Pakete öffnen am 24.–26.12."}
              </div>
            ) : null}

            <button
              type="button"
              class="winter-go-btn"
              data-testid="winter-event-go"
              disabled={tree.runsLeft <= 0}
              title={
                tree.rainKeyClaimedToday
                  ? `Ohne Schlüssel · Geschenkeregen ab ${WINTER_RAIN_KEY_THRESHOLD} Päckchen = Gold-Jackpot!`
                  : `Ohne Schlüssel · Nach Welle 3: 5s Geschenkeregen (ab ${WINTER_RAIN_KEY_THRESHOLD} = +1 Schlüssel)`
              }
              onClick={props.onStartFight}
            >
              {tree.runsLeft > 0
                ? `Geschenkejagd starten (${tree.runsLeft}/${tree.runLimit} frei · St. ${props.eventStage})`
                : `Heute 0/${tree.runLimit} frei`}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
