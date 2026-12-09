import type { ReactNode } from "react";
import { ArrowLeft, type LucideIcon } from "lucide-react";
import { PageHeader } from "../ui";

/**
 * Shared header for the training exercises: same PageHeader as the rest of the
 * app, plus the mandatory « Retour au menu » action.
 */
export default function TrainingShell({
  eyebrow,
  title,
  subtitle,
  icon,
  onBack,
  actions,
  children,
}: {
  eyebrow: string;
  title: string;
  subtitle: string;
  icon: LucideIcon;
  onBack: () => void;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="animate-fade-in">
      <PageHeader
        eyebrow={eyebrow}
        title={title}
        subtitle={subtitle}
        icon={icon}
        actions={
          <>
            <button
              type="button"
              onClick={onBack}
              className="btn-ghost flex h-[34px] items-center gap-1.5 rounded-lg px-3 text-[10.5px] font-semibold"
            >
              <ArrowLeft size={12} aria-hidden="true" /> Retour au menu
            </button>
            {actions}
          </>
        }
      />
      {children}
    </div>
  );
}
