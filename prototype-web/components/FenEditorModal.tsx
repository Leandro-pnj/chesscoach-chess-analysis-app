import { useEffect, useRef, useState } from "react";
import { Pencil } from "lucide-react";
import { Modal } from "./ui";
import { FEN_EXAMPLE, validateFen } from "../lib/chess";

/**
 * Edit the position as a FEN string. The field is pre-filled with the current
 * board FEN so the user can tweak one placement or the side to move, then
 * apply it back to the analysis board.
 */
export default function FenEditorModal({
  open,
  onClose,
  currentFen,
  onApplyPosition,
  onNotify,
}: {
  open: boolean;
  onClose: () => void;
  currentFen: string;
  onApplyPosition: (fen: string, label?: string) => void;
  onNotify: (message: string, tone?: "success" | "error" | "info") => void;
}) {
  const [value, setValue] = useState(currentFen);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setValue(currentFen);
    setError(null);
    // Only when the editor opens: live recognition changes currentFen in the
    // background and must not overwrite what the user is typing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const id = window.requestAnimationFrame(() => inputRef.current?.focus());
    return () => window.cancelAnimationFrame(id);
  }, [open]);

  const apply = () => {
    const validation = validateFen(value);
    if (!validation.ok || !validation.fen) {
      setError(validation.error ?? "FEN invalide.");
      onNotify(validation.error ?? "FEN invalide.", "error");
      return;
    }
    setError(null);
    onApplyPosition(validation.fen, "Position personnalisée");
    onNotify("Position appliquée.", "success");
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Éditer la position (FEN)"
      subtitle="Plateau, trait, roques, demi-mouvement et numéro du coup."
      width="max-w-2xl"
      footer={
        <div className="flex items-center justify-end gap-2">
          <button
            onClick={onClose}
            className="btn-secondary flex h-10 items-center justify-center rounded-lg px-4 text-[12px] font-extrabold"
          >
            Annuler
          </button>
          <button
            onClick={apply}
            className="btn-primary flex h-10 items-center justify-center gap-1.5 rounded-lg px-4 text-[12px] font-extrabold"
          >
            <Pencil size={14} />
            Appliquer la position
          </button>
        </div>
      }
    >
      <label className="flex flex-col gap-1.5">
        <span className="text-[10px] font-extrabold text-[#7d9187]">
          FEN
        </span>
        <input
          ref={inputRef}
          value={value}
          onChange={(event) => {
            setValue(event.target.value);
            if (error) setError(null);
          }}
          spellCheck={false}
          autoCorrect="off"
          autoComplete="off"
          className="font-mono w-full rounded-lg border border-[#2c3b41] bg-[#0c1417] px-3 py-2.5 text-[12px] text-[#e7efe9] outline-none transition focus:border-[#319e72] focus:ring-2 focus:ring-[#319e72]/30"
          placeholder="rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"
        />
      </label>
      <p className="mt-1 break-all font-mono text-[10px] text-[#7d9187]">
        Exemple : <span className="text-[#8fb6a2]">{FEN_EXAMPLE}</span>
      </p>
      {error && (
        <p className="mt-2 rounded-lg border border-[#5a2a2a] bg-[#2a1414] px-3 py-2 text-[11px] font-medium text-[#ff9b9b]">
          {error}
        </p>
      )}
    </Modal>
  );
}