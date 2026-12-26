import { useEffect, useRef, useState } from "preact/hooks";
import { watchGisMessages } from "../gis-log";
import { GIS_BUTTON, GIS_BUTTON_WAIT_MS, GIS_SRC, gisButtonReady, gisConfig, gisGiveUp, gisNeedsManualButton, gisReady, shouldLoadGis } from "../google-login";

export function GoogleButton(props: {
  clientId: string;
  onCredential: (credential: string) => void;
  onUnavailable?: () => void;
  autoSelect?: boolean;
}) {
  const host = useRef<HTMLDivElement>(null);
  const onCredential = useRef(props.onCredential);
  const onUnavailable = useRef(props.onUnavailable);
  onCredential.current = props.onCredential;
  onUnavailable.current = props.onUnavailable;
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    if (hidden) {
      return;
    }
    const clientId = props.clientId;
    const started = Date.now();
    let cancelled = false;
    let noted: string | null = null;
    const giveUp = () => {
      if (cancelled) {
        return;
      }
      cancelled = true;
      setHidden(true);
      onUnavailable.current?.();
    };
    const consider = () => {
      const el = host.current;
      const ready = el !== null && gisButtonReady(el);
      if (gisGiveUp(ready, Date.now() - started, noted)) {
        giveUp();
      }
    };
    const paint = () => {
      const id = window.google?.accounts?.id;
      const el = host.current;
      if (!id || !el || cancelled) {
        return;
      }
      const draw = (auto: boolean): boolean => {
        el.replaceChildren();
        id.initialize(gisConfig(clientId, (credential) => onCredential.current(credential), auto));
        id.renderButton(el, GIS_BUTTON);
        return gisButtonReady(el);
      };
      const auto = props.autoSelect === true;
      if (gisNeedsManualButton(auto, draw(auto))) {
        draw(false);
      }
      consider();
    };
    const stopLog = watchGisMessages((message) => {
      if (gisGiveUp(false, 0, message)) {
        noted = message;
      }
      consider();
    });
    const timer = window.setTimeout(consider, GIS_BUTTON_WAIT_MS);
    const paintSafe = () => {
      try {
        paint();
      } catch {
        consider();
      }
    };
    let detachScript: (() => void) | null = null;
    if (!shouldLoadGis(clientId, gisReady(window.google))) {
      paintSafe();
    } else {
      const existing = document.querySelector(`script[src="${GIS_SRC}"]`);
      if (existing) {
        existing.addEventListener("load", paintSafe);
        existing.addEventListener("error", consider);
        detachScript = () => {
          existing.removeEventListener("load", paintSafe);
          existing.removeEventListener("error", consider);
        };
      } else {
        const script = document.createElement("script");
        script.src = GIS_SRC;
        script.async = true;
        script.addEventListener("load", paintSafe);
        script.addEventListener("error", consider);
        detachScript = () => {
          script.removeEventListener("load", paintSafe);
          script.removeEventListener("error", consider);
        };
        document.head.appendChild(script);
      }
    }
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      stopLog();
      detachScript?.();
    };
  }, [props.clientId, props.autoSelect, hidden]);
  if (hidden) {
    return null;
  }
  return <div class="google-host" ref={host} data-testid="google-button" />;
}
