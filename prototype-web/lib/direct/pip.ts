export interface DocumentPiPWindow extends Window {
  document: Document;
}

interface DocumentPictureInPicture {
  requestWindow(options?: {
    width?: number;
    height?: number;
    disallowReturnToOpener?: boolean;
    preferInitialWindowPlacement?: boolean;
  }): Promise<DocumentPiPWindow>;
  window: DocumentPiPWindow | null;
}

interface WindowWithDocumentPiP extends Window {
  documentPictureInPicture?: DocumentPictureInPicture;
}

function documentPip(): DocumentPictureInPicture | undefined {
  if (typeof window === "undefined") return undefined;
  return (window as WindowWithDocumentPiP).documentPictureInPicture;
}

/** Chrome/Edge expose a Document Picture-in-Picture window; Safari/Firefox do not. */
export function isDocumentPiPSupported(): boolean {
  return typeof documentPip()?.requestWindow === "function";
}

/**
 * Must be called synchronously inside the "Démarrer" click: the API requires
 * transient user activation. Returns null when unsupported or refused.
 */
export function requestDocumentPiPWindow(
  width = 360,
  height = 202
): Promise<DocumentPiPWindow> | null {
  const api = documentPip();
  if (!api || typeof api.requestWindow !== "function") return null;
  if (api.window) return Promise.resolve(api.window);
  try {
    return api.requestWindow({ width, height, disallowReturnToOpener: false });
  } catch {
    return null;
  }
}

export function closeDocumentPiPWindow(win: DocumentPiPWindow | null): void {
  if (!win) return;
  try {
    win.close();
  } catch {
    // The user may already have closed the PiP window.
  }
}

/**
 * Copy the main document's styles and fonts into the PiP document so the
 * React card renders with Manrope/JetBrains Mono. Stylesheets are loaded from
 * the same local origin; nothing external is fetched.
 */
export function copyDocumentStyles(source: Document, target: Document): void {
  try {
    const base = target.createElement("base");
    base.href = source.baseURI;
    target.head.appendChild(base);
  } catch {
    // about:blank without a usable base: the card still uses inline styles.
  }

  for (const node of Array.from(source.querySelectorAll('style, link[rel="stylesheet"]'))) {
    try {
      if (node.tagName === "STYLE") {
        const style = target.createElement("style");
        style.textContent = node.textContent ?? "";
        target.head.appendChild(style);
      } else if (node.tagName === "LINK") {
        const href = node.getAttribute("href");
        if (!href) continue;
        const link = target.createElement("link");
        link.rel = "stylesheet";
        link.href = new URL(href, source.baseURI).href;
        target.head.appendChild(link);
      }
    } catch {
      // A stylesheet that cannot be copied is not fatal: the card mirrors
      // its critical layout with inline styles.
    }
  }

  const baseStyle = target.createElement("style");
  baseStyle.textContent =
    "html,body{width:100%;height:100%;margin:0;overflow:hidden;background:#080c0f;}" +
    "#direct-pip-root{width:100%;height:100%;}";
  target.head.appendChild(baseStyle);
}
