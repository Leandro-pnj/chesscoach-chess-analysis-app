import { useEffect, useRef, type ReactNode } from "react";
import { X, type LucideIcon } from "lucide-react";
import { evalToPercent, formatEval, type Color } from "../lib/chess";

export function ChessMark({ size = 34, subtle = false }: { size?: number; subtle?: boolean }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-[10px] ${
        subtle
          ? "border border-[#263832] bg-[#111b18]"
          : "border border-[#8df2bd]/50 bg-[#69e2a6] "
      }`}
      style={{ width: size, height: size }}
    >
      <img
        src="/pieces/bN.svg"
        alt=""
        className="object-contain"
        style={{
          width: size * 0.78,
          height: size * 0.78,
          filter: subtle ? "invert(92%) sepia(8%) saturate(220%) hue-rotate(95deg)" : "brightness(0) saturate(100%)",
          opacity: subtle ? 0.82 : 0.9,
        }}
        draggable={false}
      />
    </span>
  );
}

export function Eyebrow({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={`flex items-center gap-2 text-[10px] font-bold text-[#7d9187] ${className}`}
    >
      {children}
    </div>
  );
}

export function Tag({
  children,
  tone = "neutral",
  dot = false,
  className = "",
}: {
  children: ReactNode;
  tone?: "neutral" | "green" | "blue" | "amber" | "red";
  dot?: boolean;
  className?: string;
}) {
  const tones: Record<string, string> = {
    neutral: "border-[#2a373e] bg-white/[0.025] text-[#a7b4ae]",
    green: "border-[#2b5c47] bg-[#14251e] text-[#8be8b6]",
    blue: "border-[#2d4668] bg-[#131e2c] text-[#93b8fb]",
    amber: "border-[#5a4628] bg-[#241d12] text-[#f0c27e]",
    red: "border-[#5a302f] bg-[#251514] text-[#ff9a96]",
  };
  const dots: Record<string, string> = {
    neutral: "bg-[#81908a]",
    green: "bg-[#65e6a4]",
    blue: "bg-[#75a8ff]",
    amber: "bg-[#f5b960]",
    red: "bg-[#ff7a76]",
  };
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-[3px] text-[10px] font-semibold leading-none ${tones[tone]} ${className}`}
    >
      {dot && <span className={`h-[5px] w-[5px] rounded-full ${dots[tone]}`} />}
      {children}
    </span>
  );
}

export function PageHeader({
  eyebrow,
  title,
  subtitle,
  actions,
  icon: Icon,
}: {
  eyebrow: string;
  title: string;
  subtitle: string;
  actions?: ReactNode;
  icon: LucideIcon;
}) {
  return (
    <div className="mb-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
      <div>
        <div className="flex items-center gap-2 text-[10.5px] font-semibold text-[#8a9c92]">
          <span className="flex h-5 w-5 items-center justify-center rounded-md border border-[#293a32] bg-[#111d18]">
            <Icon size={11} className="text-[#70b493]" />
          </span>
          {eyebrow}
        </div>
        <h1 className="mt-1 text-[23px] font-semibold tracking-[-0.03em] text-[#eff5f1] sm:text-[25px]">{title}</h1>
        <p className="mt-1 max-w-[620px] text-[11px] leading-relaxed text-[#8a9c92]">{subtitle}</p>
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Avatar({
  initials,
  dark = false,
  size = 30,
  image,
  ring = false,
}: {
  initials: string;
  dark?: boolean;
  size?: number;
  image?: string;
  ring?: boolean;
}) {
  return (
    <span
      className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-[8px] border text-[11px] font-extrabold ${
        dark
          ? "border-[#394247] bg-[#2a3236] text-[#d5dfda]"
          : "border-[#4d816a] bg-[#244a3a] text-[#d9f7e7]"
      } ${ring ? "ring-2 ring-[#65e6a4]/20 ring-offset-1 ring-offset-[#10171b]" : ""}`}
      style={{ width: size, height: size }}
    >
      {image ? (
        <img src={image} alt="" className="h-full w-full object-cover opacity-90" />
      ) : (
        initials
      )}
    </span>
  );
}

/**
 * Vertical evaluation bar shared by every board of the app.
 *
 * The number is always White's point of view, while the white fill grows from
 * the side of the board where White sits: pass `bottomColor` so a flipped
 * board flips the bar too. `cp = null` means "nothing was computed for this
 * position", which is drawn as an empty track instead of a lying 0.00.
 */
export function EvalBar({
  cp,
  mate,
  bottomColor = "w",
  turn,
  className = "",
}: {
  cp: number | null;
  mate?: number;
  bottomColor?: Color;
  turn?: Color;
  className?: string;
}) {
  const percent = cp === null ? null : evalToPercent(cp);
  const label = cp === null ? "—" : formatEval(cp, true, mate);
  return (
    <div className={`flex select-none flex-col items-center ${className}`} role="img" aria-label={`Évaluation ${label}`}>
      <div className="mb-1.5 rounded border border-[#314039] bg-[#111a18] px-1 py-0.5 font-mono text-[9px] font-medium text-[#b9d6c8]">
        {label}
      </div>
      <div className="relative w-[13px] flex-1 overflow-hidden rounded-[5px] border border-[#2b3439] bg-[#171d21] shadow-inner">
        {percent === null ? (
          <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 border-t border-dashed border-[#4a5b53]" />
        ) : (
          <div
            className={`eval-white absolute inset-x-0 ${
              bottomColor === "w" ? "bottom-0" : "top-0"
            } transition-[height] duration-700 ease-out`}
            style={{ height: `${percent}%` }}
          />
        )}
        <div className="absolute inset-x-0 top-1/2 h-px bg-[#8c978f]/40" />
        <div className="absolute inset-0 rounded-[5px] shadow-[inset_0_0_5px_rgba(0,0,0,0.28)]" />
      </div>
      <div
        className={`mt-1.5 h-[7px] w-[7px] rounded-full border border-[#4a565c] ${
          turn === "w" ? "bg-[#dfe8e3]" : turn === "b" ? "bg-[#0f1518]" : "bg-[#202b2f]"
        }`}
        title={turn ? (turn === "w" ? "Trait aux blancs" : "Trait aux noirs") : "Trait inconnu"}
      />
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  width = "max-w-2xl",
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  subtitle?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  width?: string;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const previousActiveElementRef = useRef<HTMLElement | null>(null);
  const titleIdRef = useRef(`modal-title-${Math.random().toString(36).slice(2)}`);
  const subtitleIdRef = useRef(`modal-subtitle-${Math.random().toString(36).slice(2)}`);
  // Keep the latest handler without re-running the focus effect on every parent render.
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    previousActiveElementRef.current = document.activeElement as HTMLElement;
    const focusable = () =>
      Array.from(
        dialogRef.current?.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        ) ?? []
      ).filter((element) => element.offsetParent !== null || element === document.activeElement);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onCloseRef.current();
        return;
      }
      if (event.key !== "Tab" || !dialogRef.current) return;
      const nodes = focusable();
      if (!nodes.length) {
        event.preventDefault();
        dialogRef.current.focus();
        return;
      }
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      if (event.shiftKey && (document.activeElement === first || document.activeElement === dialogRef.current)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    const frame = window.requestAnimationFrame(() => dialogRef.current?.focus());
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("keydown", onKey);
      if (previousActiveElementRef.current) {
        previousActiveElementRef.current.focus();
      }
    };
  }, [open]);

  if (!open) return null;
  return (
    <div className="modal-overlay fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6">
      <button
        className="absolute inset-0 cursor-default bg-[#030607]/85"
        onClick={onClose}
        aria-label="Fermer"
      />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleIdRef.current}
        aria-describedby={subtitle ? subtitleIdRef.current : undefined}
        tabIndex={-1}
        className={`modal-panel animate-scale-in panel relative flex max-h-[90vh] w-full flex-col overflow-hidden rounded-2xl outline-none ${width}`}
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#212b31] px-4 py-3.5 sm:gap-6 sm:px-5 sm:py-4">
          <div className="min-w-0 flex-1">
            <h2 id={titleIdRef.current} className="text-[17px] font-semibold tracking-[-0.01em] text-[#edf3ef]">{title}</h2>
            {subtitle && <p id={subtitleIdRef.current} className="mt-1 text-[11.5px] leading-relaxed text-[#8a9c92]">{subtitle}</p>}
          </div>
          <button
            onClick={onClose}
            className="focus-ring flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#29343a] bg-white/[0.025] p-0 text-[#89968f] transition hover:bg-white/[0.06] hover:text-white"
            aria-label="Fermer"
          >
            <X size={15} />
          </button>
        </div>
        <div className="scroll-thin min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-5 sm:py-5">{children}</div>
        {footer && <div className="border-t border-[#212b31] bg-[#0c1216] px-4 py-3 sm:px-5 sm:py-3.5">{footer}</div>}
      </div>
    </div>
  );
}

export function Keycap({ children }: { children: ReactNode }) {
  return (
    <kbd className="inline-flex min-w-[20px] items-center justify-center rounded border border-[#334148] bg-[#171f24] px-1.5 py-0.5 font-mono text-[10px] text-[#adbbb5] shadow-[0_1px_0_#0a0d0f]">
      {children}
    </kbd>
  );
}

export function Progress({
  value,
  tone = "green",
  label,
}: {
  value: number;
  tone?: "green" | "blue";
  label: string;
}) {
  const safeValue = Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : 0;
  return (
    <div
      className="h-1 overflow-hidden rounded-full bg-[#1c252a]"
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(safeValue)}
      aria-label={label}
    >
      <div
        className={`h-full rounded-full transition-[width] duration-500 ${
          tone === "green" ? "bg-[#58d795]" : "bg-[#75a8ff]"
        }`}
        style={{ width: `${safeValue}%` }}
      />
    </div>
  );
}

export function KbdShortcut({ keys }: { keys: string[] }) {
  return (
    <span className="inline-flex items-center gap-1">
      {keys.map((key) => (
        <Keycap key={key}>{key}</Keycap>
      ))}
    </span>
  );
}
