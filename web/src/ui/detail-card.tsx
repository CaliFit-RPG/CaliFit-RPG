import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import type { ComponentChildren } from "preact";
import "./detail-card.css";

export type CardBox = { left: number; top: number; width: number; height: number };

/** Karte unter dem Auslöser, sonst darüber, sonst an den Rand geklemmt. */
export function placeCard(anchor: CardBox, card: { width: number; height: number }, bounds: CardBox, margin = 16, cap = 280): { left: number; top: number; width: number } {
  const width = Math.min(cap, Math.max(0, bounds.width - margin * 2), card.width);
  let left = anchor.left;
  const minLeft = bounds.left + margin;
  const maxLeft = bounds.left + bounds.width - margin - width;
  left = Math.max(minLeft, Math.min(left, maxLeft));
  let top = anchor.top + anchor.height + 8;
  const bottomLimit = bounds.top + bounds.height - margin;
  if (top + card.height > bottomLimit) {
    const above = anchor.top - 8 - card.height;
    top = above >= bounds.top + margin ? above : bounds.top + margin;
  }
  if (top + card.height > bottomLimit) {
    top = Math.max(bounds.top + margin, bottomLimit - card.height);
  }
  return { left, top, width };
}

export function DetailCard(props: {
  anchor: HTMLElement | null;
  label: string;
  className?: string;
  onClose: () => void;
  children: ComponentChildren;
  footer?: ComponentChildren;
  onEnter?: () => void;
  onLeave?: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const anchor = useRef(props.anchor);
  anchor.current = props.anchor;
  const [place, setPlace] = useState<{ left: number; top: number; width: number; maxHeight: number } | null>(null);
  useLayoutEffect(() => {
    const measure = () => {
      const node = ref.current;
      if (node === null) {
        return;
      }
      const bounds = cardBounds();
      const cap = window.innerHeight <= 500 ? 440 : 304;
      const width = Math.min(cap, Math.max(0, bounds.width - 32));
      node.style.width = `${width}px`;
      const maxHeight = Math.max(120, bounds.height - 32);
      const height = Math.min(node.scrollHeight, maxHeight);
      const anchorBox = props.anchor?.getBoundingClientRect() ?? {
        left: bounds.left + bounds.width / 2,
        top: bounds.top + 8,
        width: 0,
        height: 0,
      };
      const next = placeCard(anchorBox, { width, height }, bounds, 16, cap);
      setPlace({ ...next, maxHeight });
    };
    measure();
    window.addEventListener("resize", measure);
    return () => {
      window.removeEventListener("resize", measure);
    };
  }, [props.anchor, props.children, props.footer]);
  const close = useRef(props.onClose);
  close.current = props.onClose;
  useEffect(() => {
    const node = ref.current;
    node?.focus();
    let restoreFocus = true;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        close.current();
      }
    };
    const onPointer = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) {
        return;
      }
      if (node?.contains(target)) {
        return;
      }
      if (anchor.current?.contains(target)) {
        return;
      }
      if (
        target instanceof Element &&
        target.closest('button, a, input, select, textarea, [tabindex]:not([tabindex="-1"])') !== null
      ) {
        restoreFocus = false;
      }
      close.current();
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
      const back = anchor.current;
      if (!restoreFocus) {
        return;
      }
      window.setTimeout(() => {
        if (document.querySelector("[data-testid=detail-card]") !== null) {
          return;
        }
        const active = document.activeElement;
        if (active === null || active === document.body) {
          if (back instanceof HTMLElement) {
            back.dataset.detailClosed = "1";
          }
          back?.focus({ preventScroll: true });
          if (back instanceof HTMLElement) {
            window.setTimeout(() => {
              delete back.dataset.detailClosed;
            }, 0);
          }
        }
      }, 0);
    };
  }, []);
  return (
    <div
      ref={ref}
      class={props.className ? `detail-card ${props.className}` : "detail-card"}
      data-testid="detail-card"
      role="dialog"
      aria-label={props.label}
      tabIndex={-1}
      onPointerEnter={props.onEnter}
      onPointerLeave={props.onLeave}
      style={place === null ? { visibility: "hidden" } : { left: `${place.left}px`, top: `${place.top}px`, width: `${place.width}px`, maxHeight: `${place.maxHeight}px` }}
    >
      <div class="detail-body">{props.children}</div>
      <div class="detail-foot">
        {props.footer}
        <button type="button" class="detail-close" aria-label="Schließen" onClick={props.onClose}>
          ×
        </button>
      </div>
    </div>
  );
}

function cardBounds(): CardBox {
  const shell = document.querySelector(".shell")?.getBoundingClientRect();
  const header = document.querySelector("header")?.getBoundingClientRect();
  const band = document.querySelector(".band-wrap")?.getBoundingClientRect();
  const left = Math.max(shell?.left ?? 0, 0);
  const right = Math.min(shell?.right ?? window.innerWidth, window.innerWidth);
  const top = Math.max(header?.bottom ?? 0, 0);
  const bottom = Math.min(band?.top ?? window.innerHeight, window.innerHeight);
  return { left, top, width: Math.max(0, right - left), height: Math.max(0, bottom - top) };
}
