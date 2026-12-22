import { useEffect, useRef, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import DirectCard from "./DirectCard";
import FloatingDirectCard from "./FloatingDirectCard";
import { directCardKey, type DirectCardModel } from "../lib/direct/card";
import {
  DIRECT_CARD_HEIGHT,
  DIRECT_CARD_WIDTH,
  renderDirectCardPng,
} from "../lib/direct/cardCanvas";
import {
  copyDocumentStyles,
  type DocumentPiPWindow,
} from "../lib/direct/pip";
import type { DirectPipMode } from "../lib/direct/types";
import { isIOSNative, sendDirectCard } from "../lib/platform";

interface DirectPiPProps {
  active: boolean;
  mode: DirectPipMode;
  card: DirectCardModel;
  pipWindow: DocumentPiPWindow | null;
  onDocumentClosed: () => void;
}

/**
 * Keeps the "Meilleur coup" card visible while Direct capture runs:
 * - `document`: React card mounted inside the Document PiP window;
 * - `floating`: draggable/resizable internal card (browser fallback);
 * - `native`: PNG rendered from a canvas and sent to the iOS system PiP.
 * The card never closes when the board disappears: `card` then switches to
 * « Recherche de l'échiquier… ».
 */
export default function DirectPiP({
  active,
  mode,
  card,
  pipWindow,
  onDocumentClosed,
}: DirectPiPProps) {
  const [container, setContainer] = useState<HTMLDivElement | null>(null);
  const rootRef = useRef<Root | null>(null);
  const key = directCardKey(card);

  useEffect(() => {
    if (!pipWindow) return;
    const doc = pipWindow.document;
    doc.documentElement.lang = "fr";
    doc.title = "ChessCoach — Meilleur coup";

    const host = doc.createElement("div");
    host.id = "direct-pip-root";
    doc.body.appendChild(host);
    copyDocumentStyles(document, doc);
    const root = createRoot(host);
    rootRef.current = root;
    setContainer(host);

    let mounted = true;
    const destroy = () => {
      if (!mounted) return;
      mounted = false;
      pipWindow.removeEventListener("pagehide", onPageHide);
      try {
        root.unmount();
      } catch {
        // React may already have unmounted the PiP document.
      }
      host.remove();
      if (rootRef.current === root) rootRef.current = null;
      setContainer(null);
    };
    const onPageHide = () => {
      destroy();
      onDocumentClosed();
    };
    pipWindow.addEventListener("pagehide", onPageHide);
    return destroy;
  }, [pipWindow, onDocumentClosed]);

  useEffect(() => {
    if (!pipWindow || !container || !rootRef.current) return;
    rootRef.current.render(<DirectCard model={card} />);
  }, [pipWindow, container, card]);

  // On iPhone, the native system PiP displays a PNG rendered by this web
  // canvas. Only re-render when the visible content changes (a new best move
  // or the searching/analyzing state), never on every confidence tick.
  useEffect(() => {
    if (!active || mode !== "native" || !isIOSNative()) return;
    let cancelled = false;
    void renderDirectCardPng(card)
      .then((png) => {
        if (cancelled || !png) return;
        sendDirectCard(png, DIRECT_CARD_WIDTH, DIRECT_CARD_HEIGHT);
      })
      .catch(() => {
        // A canvas failure leaves the native PiP on its previous card; the
        // next move retries.
      });
    return () => {
      cancelled = true;
    };
    // `key` captures every visible field of the card; `card` itself is a
    // fresh object on each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, mode, key]);

  if (!active) return null;
  if (mode === "floating" || mode === "suspended") {
    return <FloatingDirectCard model={card} />;
  }
  return null;
}
