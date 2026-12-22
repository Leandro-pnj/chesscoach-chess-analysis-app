import { ClassificationGlyph } from "./ClassificationBadge";
import type { DirectCardModel } from "../lib/direct/card";

function assetUrl(path: string): string {
  if (typeof document === "undefined") return path;
  try {
    return new URL(path, document.baseURI).href;
  } catch {
    return path;
  }
}

/**
 * The always-on "Meilleur coup" card. Big `E2→E4` text, piece SVG from
 * `public/pieces`, white circular classification badge in the classification
 * colour and the label « Meilleur coup », on the classification background.
 * Used both by the Document PiP window and by the internal floating fallback.
 */
export default function DirectCard({ model }: { model: DirectCardModel }) {
  if (model.kind === "ready") {
    const pieceSrc = model.piece ? assetUrl(model.piece.src) : null;
    return (
      <div
        role="img"
        aria-label={`Meilleur coup : ${model.text}, ${model.classification.label}`}
        title={`${model.classification.label} · ${model.classification.detail}`}
        style={{
          width: "100%",
          height: "100%",
          boxSizing: "border-box",
          padding: "clamp(10px, 5.4%, 22px)",
          background: model.classification.iconBg,
          color: "#ffffff",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          gap: "clamp(6px, 3%, 12px)",
          fontFamily: '"Manrope Variable", Manrope, system-ui, sans-serif',
          overflow: "hidden",
          userSelect: "none",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "clamp(6px, 2.6%, 10px)",
            minWidth: 0,
          }}
        >
          <span
            title={model.classification.label}
            style={{
              width: "clamp(24px, 9%, 36px)",
              height: "clamp(24px, 9%, 36px)",
              aspectRatio: "1",
              borderRadius: "999px",
              background: "#ffffff",
              color: model.classification.color,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
              boxShadow: "0 1px 4px rgba(0,0,0,0.22)",
            }}
          >
            <ClassificationGlyph classification={model.classification} size={16} />
          </span>
          <span
            style={{
              fontSize: "clamp(11px, 4.1vw, 15px)",
              fontWeight: 800,
              letterSpacing: "0.01em",
              lineHeight: 1.1,
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
              textShadow: "0 1px 2px rgba(0,0,0,0.22)",
            }}
          >
            {model.title}
          </span>
        </div>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "clamp(8px, 3.6%, 16px)",
            minWidth: 0,
          }}
        >
          {pieceSrc && (
            <img
              src={pieceSrc}
              alt=""
              draggable={false}
              style={{
                width: "clamp(36px, 30%, 64px)",
                height: "auto",
                maxHeight: "58%",
                flexShrink: 0,
                filter: "drop-shadow(0 2px 3px rgba(0,0,0,0.35))",
              }}
            />
          )}
          <span
            style={{
              fontFamily: '"JetBrains Mono Variable", "JetBrains Mono", ui-monospace, monospace',
              fontWeight: 800,
              fontSize: "clamp(20px, 9.6vw, 44px)",
              lineHeight: 1,
              letterSpacing: "-0.02em",
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
              textShadow: "0 2px 4px rgba(0,0,0,0.28)",
            }}
          >
            {model.text}
          </span>
        </div>
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        width: "100%",
        height: "100%",
        boxSizing: "border-box",
        padding: "clamp(10px, 5%, 18px)",
        background: "#0b1114",
        color: "#edf2ef",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: "clamp(6px, 3%, 10px)",
        fontFamily: '"Manrope Variable", Manrope, system-ui, sans-serif',
        textAlign: "center",
        overflow: "hidden",
      }}
    >
      <span
        className="spin-slow"
        aria-hidden="true"
        style={{
          width: 18,
          height: 18,
          borderRadius: "50%",
          border: "2px solid rgba(101,230,164,0.25)",
          borderTopColor: "#65e6a4",
          flexShrink: 0,
        }}
      />
      <span
        style={{
          fontSize: "clamp(12px, 4.5vw, 18px)",
          fontWeight: 800,
          lineHeight: 1.15,
        }}
      >
        {model.title}
      </span>
      {model.kind === "searching" && model.hint && (
        <span
          style={{
            fontSize: "clamp(9px, 3.1vw, 12px)",
            color: "#91a09a",
            lineHeight: 1.3,
            maxWidth: "92%",
          }}
        >
          {model.hint}
        </span>
      )}
    </div>
  );
}
