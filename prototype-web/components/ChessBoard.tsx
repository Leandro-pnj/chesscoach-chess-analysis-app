import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { Chess } from "chess.js";
import {
  FILES,
  isSameMove,
  legalTargets,
  moveFromFen,
  moveTransition,
  pieceAsset,
  pieceSlideDuration,
  squareAtPoint,
  type Analysis,
  type Color,
  type MoveTransition,
  type PieceType,
  undoTransition,
} from "../lib/chess";
import type { Classification } from "../lib/engine/classify";
import { ClassificationGlyphSvg } from "./ClassificationBadge";

interface ChessBoardProps {
  fen: string;
  orientation?: Color;
  onSquareClick?: (square: string) => void;
  selectedSquare?: string | null;
  targets?: string[];
  bestMove?: Analysis["best"] | { from: string; to: string } | null;
  adaptedMove?: Analysis["adapted"] | { from: string; to: string } | null;
  lastMove?: { from?: string; to?: string } | null;
  /** Gold arrow for the move actually played in the reviewed game. */
  playedMove?: { from?: string; to?: string } | null;
  /** Green arrow for the engine's best alternative, shown on demand. */
  bestAlternativeMove?: { from?: string; to?: string } | null;
  playedClassification?: Classification | null;
  /** CSS colour used to tint the from/to squares of the last move. */
  lastMoveAccent?: string | null;
  bestClassification?: Classification | null;
  adaptedClassification?: Classification | null;
  showArrows?: boolean;
  showCoordinates?: boolean;
  interactive?: boolean;
  lowConfidence?: string[];
  className?: string;
  coordinateSize?: "normal" | "small";
  /** Disable the slide overlay while keeping the board fully interactive. */
  animationsEnabled?: boolean;
  /** Called when a piece is dropped on a legal destination. */
  onPieceDrop?: (from: string, to: string) => void;
  /** Red arrow of the coach's threat annotation (move that punishes a hanging piece). */
  threatMove?: { from?: string; to?: string } | null;
  /** One square marked with a translucent red veil (key-square hint). */
  threatSquare?: string | null;
  /** Custom colours for the legal-move dots and capture rings. */
  targetAccent?: { light: string; dark: string } | null;
  /** Extra layers rendered above the arrows (end-of-game badges). */
  overlays?: ReactNode;
}

interface Point {
  x: number;
  y: number;
}

interface DraggedPiece {
  color: Color;
  type: PieceType;
}

interface DragState {
  from: string;
  piece: DraggedPiece;
  /** Pointer position in board percentages. */
  x: number;
  y: number;
  over: string | null;
  targets: string[];
}

interface DragCandidate {
  from: string;
  piece: DraggedPiece;
  pointerId: number;
  startX: number;
  startY: number;
  targets: Set<string>;
}

const pieceName: Record<string, string> = {
  p: "pion",
  n: "cavalier",
  b: "fou",
  r: "tour",
  q: "dame",
  k: "roi",
};

/** A one-square move stays snappy; long queen moves get a little more time. */
function slideDuration(transition: MoveTransition): number {
  return pieceSlideDuration(transition.distance);
}

export default function ChessBoard({
  fen,
  orientation = "w",
  onSquareClick,
  selectedSquare,
  targets = [],
  bestMove,
  adaptedMove,
  lastMove,
  playedMove,
  bestAlternativeMove,
  playedClassification,
  lastMoveAccent,
  bestClassification,
  adaptedClassification,
  showArrows = true,
  showCoordinates = true,
  interactive = true,
  lowConfidence = [],
  className = "",
  coordinateSize = "normal",
  animationsEnabled = true,
  onPieceDrop,
  threatMove = null,
  threatSquare = null,
  targetAccent = null,
  overlays = null,
}: ChessBoardProps) {
  const uid = useId().replace(/[:]/g, "");
  const game = useMemo(() => {
    try {
      return new Chess(fen);
    } catch {
      return null;
    }
  }, [fen]);

  const board = game?.board() ?? [];
  const turn = game?.turn() ?? "w";
  const targetSet = useMemo(() => new Set(targets), [targets]);
  const lowSet = useMemo(() => new Set(lowConfidence), [lowConfidence]);
  const movableFrom = useMemo(() => {
    if (!game || !interactive || !onPieceDrop) return new Set<string>();
    try {
      return new Set(game.moves({ verbose: true }).map((move) => move.from));
    } catch {
      return new Set<string>();
    }
  }, [game, interactive, onPieceDrop]);
  const [slide, setSlide] = useState<(MoveTransition & { key: number }) | null>(null);
  const previousFenRef = useRef(fen);
  const previousOrientationRef = useRef(orientation);
  const slideKeyRef = useRef(0);
  const boardRef = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<DragState | null>(null);
  const dragCandidateRef = useRef<DragCandidate | null>(null);
  const dragActiveRef = useRef(false);
  const dragListenersRef = useRef<{
    move: (event: PointerEvent) => void;
    up: (event: PointerEvent) => void;
    cancel: (event: PointerEvent) => void;
  } | null>(null);
  const suppressClickUntilRef = useRef(0);
  const droppedFenRef = useRef<string | null>(null);
  const dragTargetSet = useMemo(() => new Set(drag?.targets ?? []), [drag]);
  // When both analyses point to the same move, draw a single violet arrow
  // instead of stacking the green and blue ones.
  const sameMove = isSameMove(bestMove, adaptedMove);

  const detachDragListeners = () => {
    const listeners = dragListenersRef.current;
    if (!listeners) return;
    window.removeEventListener("pointermove", listeners.move);
    window.removeEventListener("pointerup", listeners.up);
    window.removeEventListener("pointercancel", listeners.cancel);
    dragListenersRef.current = null;
  };

  useEffect(() => {
    return () => {
      const listeners = dragListenersRef.current;
      if (!listeners) return;
      window.removeEventListener("pointermove", listeners.move);
      window.removeEventListener("pointerup", listeners.up);
      window.removeEventListener("pointercancel", listeners.cancel);
      dragListenersRef.current = null;
    };
  }, []);

  useLayoutEffect(() => {
    const previousFen = previousFenRef.current;
    const previousOrientation = previousOrientationRef.current;
    previousFenRef.current = fen;
    previousOrientationRef.current = orientation;

    if (previousFen !== fen && dragActiveRef.current) {
      // The position changed underneath the drag (Live capture, keyboard move):
      // abandon it rather than dropping a stale move on the new position.
      dragCandidateRef.current = null;
      dragActiveRef.current = false;
      detachDragListeners();
      setDrag(null);
    }

    if (!animationsEnabled) {
      setSlide(null);
      return;
    }

    if (previousFen === fen) {
      // Flipping the board is not a move; drop any overlay using old coordinates.
      if (previousOrientation !== orientation) setSlide(null);
      return;
    }

    // The dragged piece is already under the pointer: do not replay the move.
    if (droppedFenRef.current === fen) {
      droppedFenRef.current = null;
      setSlide(null);
      return;
    }

    const transition = moveTransition(previousFen, fen, lastMove) ?? undoTransition(previousFen, fen, lastMove);
    if (!transition) {
      setSlide(null);
      return;
    }
    slideKeyRef.current += 1;
    setSlide({ ...transition, key: slideKeyRef.current });
  }, [fen, lastMove, orientation, animationsEnabled]);

  // Safety net: clear the overlay even if animationend is missed (hidden tab,
  // reduced-motion CSS, or a browser that skips the animation).
  useEffect(() => {
    if (!slide) return;
    const timeout = window.setTimeout(
      () => setSlide((current) => (current?.key === slide.key ? null : current)),
      slideDuration(slide) + 220
    );
    return () => window.clearTimeout(timeout);
  }, [slide]);

  const slidingTargets = useMemo(
    () => new Set((slide?.pieces ?? []).map((piece) => piece.to)),
    [slide]
  );

  const gridForSquare = (square: string) => {
    const file = square.charCodeAt(0) - 97;
    const rank = Number(square[1]) - 1;
    return {
      col: orientation === "w" ? file : 7 - file,
      row: orientation === "w" ? 7 - rank : rank,
    };
  };

  const pointForSquare = (square: string): Point => {
    const { col, row } = gridForSquare(square);
    return { x: (col + 0.5) * 100, y: (row + 0.5) * 100 };
  };

  const pieceAt = (square: string): DraggedPiece | null => {
    const file = square.charCodeAt(0) - 97;
    const rank = Number(square[1]);
    const piece = board[8 - rank]?.[file];
    if (!piece) return null;
    return { color: piece.color as Color, type: piece.type as PieceType };
  };

  const squareFromPoint = (clientX: number, clientY: number): string | null => {
    // Prefer the real element under the pointer: it stays correct even if the
    // page is still settling (fonts, analysis panel, toast) during the drag.
    const element = document.elementFromPoint(clientX, clientY);
    const direct = element?.closest<HTMLElement>("[data-square]")?.dataset.square;
    if (direct) return direct;
    const rect = boardRef.current?.getBoundingClientRect();
    if (!rect) return null;
    return squareAtPoint(clientX - rect.left, clientY - rect.top, rect.width, rect.height, orientation);
  };

  const percentFromPoint = (clientX: number, clientY: number): Point | null => {
    const rect = boardRef.current?.getBoundingClientRect();
    if (!rect || !rect.width || !rect.height) return null;
    return {
      x: ((clientX - rect.left) / rect.width) * 100,
      y: ((clientY - rect.top) / rect.height) * 100,
    };
  };

  const drawArrow = (
    move: { from?: string; to?: string } | null | undefined,
    color: string,
    outline: string,
    key: string,
    tone: "green" | "blue" | "violet" | "gold" | "red"
  ) => {
    if (!move?.from || !move?.to) return null;
    const start = pointForSquare(move.from);
    const end = pointForSquare(move.to);
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const length = Math.hypot(dx, dy);
    if (length < 2) return null;
    const ux = dx / length;
    const uy = dy / length;
    const startPad = Math.min(21, length * 0.18);
    const headLength = Math.min(27, length * 0.28);
    const headWidth = Math.min(25, length * 0.26);
    const tip = { x: end.x - ux * 5, y: end.y - uy * 5 };
    const lineEnd = { x: tip.x - ux * headLength * 0.64, y: tip.y - uy * headLength * 0.64 };
    const base = { x: tip.x - ux * headLength, y: tip.y - uy * headLength };
    const px = -uy;
    const py = ux;
    const head = `${tip.x},${tip.y} ${base.x + px * (headWidth / 2)},${base.y + py * (headWidth / 2)} ${
      base.x - px * (headWidth / 2)
    },${base.y - py * (headWidth / 2)}`;
    return (
      <g key={key} className={`arrow-glow-${tone}`}>
        <line
          x1={start.x + ux * startPad}
          y1={start.y + uy * startPad}
          x2={lineEnd.x}
          y2={lineEnd.y}
          stroke={outline}
          strokeWidth={15}
          strokeLinecap="round"
          opacity={0.92}
        />
        <circle cx={start.x + ux * startPad} cy={start.y + uy * startPad} r={7.5} fill={outline} opacity={0.92} />
        <polygon
          points={head}
          fill={outline}
          stroke={outline}
          strokeWidth={10}
          strokeLinejoin="round"
          opacity={0.92}
        />
        <line
          x1={start.x + ux * startPad}
          y1={start.y + uy * startPad}
          x2={lineEnd.x}
          y2={lineEnd.y}
          stroke={color}
          strokeWidth={9}
          strokeLinecap="round"
          opacity={0.96}
        />
        <circle cx={start.x + ux * startPad} cy={start.y + uy * startPad} r={4} fill={color} opacity={0.96} />
        <polygon points={head} fill={color} opacity={0.96} />
      </g>
    );
  };

  const drawClassificationBadge = (
    move: { from?: string; to?: string } | null | undefined,
    classification: Classification | null | undefined,
    placement: "start" | "end",
    key: string
  ) => {
    if (!move?.from || !move?.to || !classification) return null;
    const start = pointForSquare(move.from);
    const end = pointForSquare(move.to);
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const length = Math.hypot(dx, dy) || 1;
    const ux = dx / length;
    const uy = dy / length;
    const px = -uy;
    const py = ux;
    const point =
      placement === "start"
        ? { x: start.x + ux * 24 + px * 25, y: start.y + uy * 24 + py * 25 }
        : { x: end.x - ux * 30 + px * 27, y: end.y - uy * 30 + py * 27 };
    return (
      <g key={key}>
        <circle cx={point.x} cy={point.y} r={30} fill="#08110d" opacity={0.92} />
        <circle
          cx={point.x}
          cy={point.y}
          r={26}
          fill={classification.iconBg}
          stroke={classification.border}
          strokeWidth={3}
        />
        <ClassificationGlyphSvg
          classification={classification}
          x={point.x}
          y={point.y}
          size={30}
        />
      </g>
    );
  };

  const files = orientation === "w" ? FILES : [...FILES].reverse();
  const ranks = orientation === "w" ? [8, 7, 6, 5, 4, 3, 2, 1] : [1, 2, 3, 4, 5, 6, 7, 8];

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!interactive || !onPieceDrop || event.button !== 0) return;
    if (dragCandidateRef.current || dragActiveRef.current) return;

    const target = (event.target as HTMLElement).closest<HTMLElement>("[data-square]");
    const square = target?.dataset.square;
    if (!square || !movableFrom.has(square)) return;

    const piece = pieceAt(square);
    if (!piece) return;
    const dragTargets = new Set(legalTargets(fen, square));
    if (!dragTargets.size) return;

    const candidate: DragCandidate = {
      from: square,
      piece,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      targets: dragTargets,
    };
    dragCandidateRef.current = candidate;

    const finish = () => {
      dragCandidateRef.current = null;
      dragActiveRef.current = false;
      detachDragListeners();
    };

    const move = (moveEvent: PointerEvent) => {
      if (moveEvent.pointerId !== candidate.pointerId) return;
      if (!dragActiveRef.current) {
        const distance = Math.hypot(
          moveEvent.clientX - candidate.startX,
          moveEvent.clientY - candidate.startY
        );
        if (distance < 4) return;
        dragActiveRef.current = true;
        setSlide(null);
      }
      const point = percentFromPoint(moveEvent.clientX, moveEvent.clientY);
      if (!point) return;
      setDrag({
        from: candidate.from,
        piece: candidate.piece,
        x: point.x,
        y: point.y,
        over: squareFromPoint(moveEvent.clientX, moveEvent.clientY),
        targets: [...candidate.targets],
      });
      moveEvent.preventDefault();
    };

    const up = (upEvent: PointerEvent) => {
      if (upEvent.pointerId !== candidate.pointerId) return;
      const wasActive = dragActiveRef.current;
      finish();
      if (!wasActive) return;

      setDrag(null);
      suppressClickUntilRef.current = performance.now() + 350;
      const destination = squareFromPoint(upEvent.clientX, upEvent.clientY);
      if (!destination || !candidate.targets.has(destination)) return;

      const result = moveFromFen(fen, candidate.from, destination);
      if (!result.ok || !result.fen) return;
      // The piece followed the pointer; skip the replay animation for this move.
      droppedFenRef.current = result.fen;
      window.setTimeout(() => {
        if (droppedFenRef.current === result.fen) droppedFenRef.current = null;
      }, 1200);
      onPieceDrop(candidate.from, destination);
    };

    const cancel = () => {
      finish();
      setDrag(null);
      suppressClickUntilRef.current = performance.now() + 350;
    };

    dragListenersRef.current = { move, up, cancel };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
  };

  return (
    <div
      ref={boardRef}
      className={`board-wrap relative aspect-square w-full select-none overflow-hidden rounded-[7px] bg-[#789382] ${
        drag ? "cursor-grabbing" : ""
      } ${className}`}
      style={interactive && onPieceDrop ? { touchAction: "none" } : undefined}
      onPointerDown={handlePointerDown}
    >
      <div className="grid h-full w-full grid-cols-8 grid-rows-8">
        {ranks.map((rank) =>
          files.map((file) => {
            const square = `${file}${rank}`;
            const fileIndex = file.charCodeAt(0) - 97;
            const isLight = (fileIndex + rank) % 2 === 0;
            const piece = board[8 - rank]?.[fileIndex];
            const isSelected = selectedSquare === square && !drag;
            const isTarget = drag ? dragTargetSet.has(square) : targetSet.has(square);
            const isDragOver = drag?.over === square;
            const canDrag = movableFrom.has(square);
            const isLow = lowSet.has(square);
            const isBestFrom = bestMove?.from === square;
            const isBestTo = bestMove?.to === square;
            const isAdaptedFrom = adaptedMove?.from === square;
            const isAdaptedTo = adaptedMove?.to === square;
            const isLastMoveFrom = lastMove?.from === square;
            const isLastMoveTo = lastMove?.to === square;
            const isLastMove = isLastMoveFrom || isLastMoveTo;
            const isThreatSquare = threatSquare === square;
            const isKingInCheck =
              Boolean(game?.inCheck()) && piece?.type === "k" && piece?.color === turn;
            const stateHints: string[] = [];
            if (isSelected) stateHints.push("sélectionnée");
            if (isTarget) stateHints.push("cible légale");
            if (isKingInCheck) stateHints.push("roi en échec");
            const label = `${
              piece
                ? `${pieceName[piece.type]} ${piece.color === "w" ? "blanc" : "noir"} sur ${square}`
                : `Case ${square}`
            }${stateHints.length ? `, ${stateHints.join(", ")}` : ""}`;
            // Keyboard play: only actionable squares enter the tab order, and
            // only when click-to-move is wired. Otherwise the board stays a
            // single visual element instead of 64 useless tab stops.
            const focusable =
              interactive && Boolean(onSquareClick) && (canDrag || isTarget || isSelected);

            return (
              <button
                key={square}
                type="button"
                data-square={square}
                onClick={(event) => {
                  if (!interactive) return;
                  // A completed drag also emits a click; ignore it.
                  if (event.detail > 0 && performance.now() < suppressClickUntilRef.current) return;
                  onSquareClick?.(square);
                }}
                tabIndex={focusable ? 0 : -1}
                aria-label={label}
                aria-pressed={interactive ? isSelected : undefined}
                className={`group relative flex items-center justify-center ${
                  isLight ? "light-square" : "dark-square"
                } ${
                  drag
                    ? "cursor-grabbing"
                    : canDrag
                      ? "cursor-grab"
                      : interactive
                        ? "cursor-pointer"
                        : "cursor-default"
                }`}
              >
                {isLastMove &&
                  (lastMoveAccent ? (
                    <span
                      className="pointer-events-none absolute inset-0"
                      style={{
                        backgroundColor: lastMoveAccent,
                        opacity: isLastMoveTo ? 0.4 : 0.26,
                        boxShadow: isLastMoveTo
                          ? `inset 0 0 0 2px ${lastMoveAccent}`
                          : undefined,
                      }}
                    />
                  ) : (
                    <span className="pointer-events-none absolute inset-0 bg-[#e8cf72]/20" />
                  ))}
                {isThreatSquare && (
                  <span className="pointer-events-none absolute inset-0 z-[1] bg-[#c3555b]/45 shadow-[inset_0_0_0_2px_rgba(213,92,96,0.75)]" />
                )}
                {sameMove && (isBestFrom || isBestTo) && (
                  <span className="pointer-events-none absolute inset-0 bg-[#b98cff]/18 shadow-[inset_0_0_0_2px_rgba(150,92,246,0.78)]" />
                )}
                {!sameMove && (isBestFrom || isBestTo) && (
                  <span className="pointer-events-none absolute inset-0 bg-[#65e6a4]/18 shadow-[inset_0_0_0_2px_rgba(36,171,108,0.72)]" />
                )}
                {!sameMove && (isAdaptedFrom || isAdaptedTo) && (
                  <span className="pointer-events-none absolute inset-0 bg-[#75a8ff]/16 shadow-[inset_0_0_0_2px_rgba(69,126,219,0.72)]" />
                )}
                {isSelected && (
                  <span className="pointer-events-none absolute inset-0 bg-[#f5d97a]/24 shadow-[inset_0_0_0_2px_rgba(245,217,122,0.84)]" />
                )}
                {isLow && (
                  <span className="pointer-events-none absolute inset-[2px] rounded-[2px] shadow-[inset_0_0_0_2px_rgba(245,185,96,0.9)]" />
                )}
                {isKingInCheck && (
                  <span className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle,rgba(255,65,65,0.82)_5%,rgba(255,65,65,0.24)_52%,transparent_74%)]" />
                )}
                {piece && !slidingTargets.has(square) && drag?.from !== square && (
                  <img
                    src={pieceAsset({ color: piece.color as Color, type: piece.type })}
                    alt=""
                    draggable={false}
                    className="piece-img relative z-[2] select-none transition-transform duration-150 group-hover:scale-[1.025]"
                    style={{ width: "86%", height: "86%" }}
                  />
                )}
                {isTarget &&
                  (piece ? (
                    <span
                      className="pointer-events-none absolute inset-[5%] z-[3] rounded-full border-[4px]"
                      style={
                        targetAccent
                          ? {
                              borderColor: isLight ? targetAccent.light : targetAccent.dark,
                              opacity: 0.6,
                            }
                          : { borderColor: "rgba(27,41,33,0.4)" }
                      }
                    />
                  ) : (
                    <span
                      className="pointer-events-none absolute z-[3] h-[24%] w-[24%] rounded-full"
                      style={
                        targetAccent
                          ? {
                              backgroundColor: isLight ? targetAccent.light : targetAccent.dark,
                              opacity: 0.42,
                            }
                          : { backgroundColor: "rgba(24,37,31,0.3)" }
                      }
                    />
                  ))}
                {isDragOver && (
                  <span className="pointer-events-none absolute inset-[3%] z-[3] rounded-[3px] bg-[#f5d97a]/14 shadow-[inset_0_0_0_3px_rgba(245,217,122,0.9)]" />
                )}
                {showCoordinates && rank === (orientation === "w" ? 1 : 8) && (
                  <span
                    className={`pointer-events-none absolute bottom-[1px] right-[2px] z-[4] font-semibold leading-none ${
                      coordinateSize === "small" ? "text-[8.5px]" : "text-[9.5px]"
                    } text-[#1a241e]`}
                  >
                    {file}
                  </span>
                )}
                {showCoordinates && file === (orientation === "w" ? "a" : "h") && (
                  <span
                    className={`pointer-events-none absolute left-[2px] top-[1px] z-[4] font-semibold leading-none ${
                      coordinateSize === "small" ? "text-[8.5px]" : "text-[9.5px]"
                    } text-[#1a241e]`}
                  >
                    {rank}
                  </span>
                )}
              </button>
            );
          })
        )}
      </div>
      {drag && (
        <div
          className="pointer-events-none absolute z-[6] flex items-center justify-center"
          aria-hidden="true"
          style={{
            left: `${drag.x}%`,
            top: `${drag.y}%`,
            width: "12.5%",
            height: "12.5%",
            transform: "translate(-50%, -50%)",
          }}
        >
          <img
            src={pieceAsset(drag.piece)}
            alt=""
            draggable={false}
            className="piece-img piece-drag select-none"
            style={{ width: "86%", height: "86%" }}
          />
        </div>
      )}
      {slide?.pieces.map((piece) => {
        const from = gridForSquare(piece.from);
        const to = gridForSquare(piece.to);
        return (
          <div
            key={`${slide.key}-${piece.from}-${piece.to}`}
            className="piece-slide pointer-events-none absolute z-[4] flex items-center justify-center"
            aria-hidden="true"
            style={
              {
                left: `${to.col * 12.5}%`,
                top: `${to.row * 12.5}%`,
                width: "12.5%",
                height: "12.5%",
                animationDuration: `${slideDuration(slide)}ms`,
                "--slide-from-x": `${(from.col - to.col) * 100}%`,
                "--slide-from-y": `${(from.row - to.row) * 100}%`,
              } as CSSProperties
            }
            onAnimationEnd={(event) => {
              if (event.target !== event.currentTarget) return;
              setSlide((current) => (current?.key === slide.key ? null : current));
            }}
          >
            <img
              src={pieceAsset({ color: piece.color, type: piece.type })}
              alt=""
              draggable={false}
              className="piece-img select-none"
              style={{ width: "86%", height: "86%" }}
            />
          </div>
        );
      })}
      {showArrows && (
        <svg
          viewBox="0 0 800 800"
          className="pointer-events-none absolute inset-0 z-[5] h-full w-full overflow-hidden"
          aria-hidden="true"
        >
          <g id={`${uid}-arrows`}>
            {sameMove
              ? drawArrow(bestMove, "#b98cff", "#241733", "same-move-arrow", "violet")
              : (
                <>
                  {drawArrow(bestMove, "#52e5a0", "#12241c", "best-arrow", "green")}
                  {drawArrow(adaptedMove, "#75a8ff", "#111d2b", "adapted-arrow", "blue")}
                </>
              )}
            {drawArrow(playedMove, "#f0b232", "#3b2a0c", "played-arrow", "gold")}
            {drawArrow(threatMove, "#e1473f", "#2b0f10", "threat-arrow", "red")}
            {drawArrow(bestAlternativeMove, "#52e5a0", "#12241c", "alternative-arrow", "green")}
            {drawClassificationBadge(bestMove, bestClassification, "start", "best-badge")}
            {drawClassificationBadge(adaptedMove, adaptedClassification, "end", "adapted-badge")}
            {drawClassificationBadge(playedMove, playedClassification, "end", "played-badge")}
          </g>
        </svg>
      )}
      {overlays}
    </div>
  );
}
