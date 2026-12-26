import { useEffect, useRef } from "preact/hooks";
import type { ComponentChildren } from "preact";

const FOCUSABLE = "button, input, select, textarea, a[href], [tabindex]:not([tabindex='-1'])";

/** Pergamentkarte mit Holzrand, Banner, Titelleiste und rundem Schließen. */
export function Modal(props: {
  banner?: string;
  title: string;
  label?: string;
  dimClass?: string;
  /** Erfassen: Banner und Schließen stehen außerhalb der scrollenden Karte. */
  framed?: boolean;
  /** Wenn false, gibt es keinen Schließen-Button und Escape schließt nicht (z. B. Pflicht-Info-Pop-up). */
  dismissible?: boolean;
  children: ComponentChildren;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDivElement>(null);
  const restore = useRef<HTMLElement | null>(null);
  const close = useRef(props.onClose);
  close.current = props.onClose;
  const dismissibleRef = useRef(props.dismissible !== false);
  dismissibleRef.current = props.dismissible !== false;
  useEffect(() => {
    restore.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const node = dialog.current;
    node?.focus();
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        if (!dismissibleRef.current) {
          event.preventDefault();
          return;
        }
        event.preventDefault();
        close.current();
        return;
      }
      if (event.key !== "Tab" || !node) {
        return;
      }
      const items = [...node.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((item) => !item.hasAttribute("disabled"));
      if (items.length === 0) {
        event.preventDefault();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (event.shiftKey && (active === first || active === node || !node.contains(active))) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && (active === last || !node.contains(active))) {
        event.preventDefault();
        first?.focus();
      }
    }
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      restore.current?.focus();
    };
  }, []);
  const name = props.label ?? props.title;
  const banner = props.banner ? <p class="stil-banner">{props.banner}</p> : null;
  const closeButton =
    props.dismissible === false ? null : (
      <button type="button" class="stil-close" aria-label="Schließen" onClick={props.onClose}>
        ×
      </button>
    );
  return (
    <div class={props.dimClass ? `stil-dim ${props.dimClass}` : "stil-dim"}>
      <div
        class="stil-modal"
        data-testid="stil-modal"
        role="dialog"
        aria-modal="true"
        aria-label={name}
        tabIndex={-1}
        ref={dialog}
      >
        {props.framed ? (
          <>
            {banner}
            <div class="stil-modal-card">
              <div class="stil-modal-body">{props.children}</div>
            </div>
            {closeButton}
          </>
        ) : (
          <>
            {banner}
            <div class="stil-modal-title">{props.title}</div>
            <div class="stil-modal-body">{props.children}</div>
            {closeButton}
          </>
        )}
      </div>
    </div>
  );
}
