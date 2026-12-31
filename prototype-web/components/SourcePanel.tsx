import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Camera,
  Cast,
  CheckCircle2,
  Crop,
  FileImage,
  FolderOpen,
  Image as ImageIcon,
  Keyboard,
  LoaderCircle,
  MonitorPlay,
  Radio,
  ScanLine,
  Sparkles,
  Upload,
} from "lucide-react";
import type { OrientationMode, SourceTab } from "../types";
import { START_FEN, validateFen, type Color } from "../lib/chess";
import { imageFromFile } from "../lib/vision/browser";
import {
  recognizePositionAdvanced,
  warmUpVisionModel,
} from "../lib/vision/fenshot";
import type { RecognitionResult, RgbaImage } from "../lib/vision/types";
import type { LiveUiState } from "../lib/live/types";
import type { DirectUiState } from "../lib/direct/types";
import { isDocumentPiPSupported } from "../lib/direct/pip";
import { isIOSNative } from "../lib/platform";
import ChessBoard from "./ChessBoard";
import { Eyebrow, Modal, Tag } from "./ui";

interface SourcePanelProps {
  activeTab: SourceTab;
  setActiveTab: (tab: SourceTab) => void;
  currentFen: string;
  /** Display orientation of the analysis board. */
  orientation: Color;
  recognitionOrientation: OrientationMode;
  onSetRecognitionOrientation: (mode: OrientationMode) => void;
  recognitionTurn: Color;
  onSetRecognitionTurn: (turn: Color) => void;
  onApplyPosition: (fen: string, label?: string) => void;
  live: LiveUiState;
  liveStream?: MediaStream | null;
  direct: DirectUiState;
  onStartLive: () => void;
  onStopLive: () => void;
  onStartDirect: () => void;
  onStopDirect: () => void;
  onReopenDirectPiP: () => void;
  onReclaimDirectPiP: () => void;
  onNotify: (message: string, tone?: "success" | "error" | "info") => void;
}

export default function SourcePanel({
  activeTab,
  setActiveTab,
  currentFen,
  orientation,
  recognitionOrientation,
  onSetRecognitionOrientation,
  recognitionTurn,
  onSetRecognitionTurn,
  onApplyPosition,
  live,
  liveStream,
  direct,
  onStartLive,
  onStopLive,
  onStartDirect,
  onStopDirect,
  onReopenDirectPiP,
  onReclaimDirectPiP,
  onNotify,
}: SourcePanelProps) {
  const ios = isIOSNative();
  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(null);
  const [photoName, setPhotoName] = useState("");
  const [photoImage, setPhotoImage] = useState<RgbaImage | null>(null);
  const [visionOpen, setVisionOpen] = useState(false);
  const [visionRunning, setVisionRunning] = useState(false);
  const [visionResult, setVisionResult] = useState<RecognitionResult | null>(null);
  const [visionError, setVisionError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const previewRef = useRef<HTMLVideoElement>(null);
  /** Ignore a slow recognition result when a newer image or mapping was requested. */
  const visionRequestRef = useRef(0);

  // The iOS shell falls back to the rear camera because WKWebView cannot
  // capture another app's screen. Show what the recognizer sees.
  useEffect(() => {
    const video = previewRef.current;
    if (!video) return;
    video.srcObject = liveStream ?? null;
    if (liveStream) void video.play().catch(() => undefined);
    return () => {
      if (video.srcObject === liveStream) video.srcObject = null;
    };
  }, [liveStream]);

  // The CNN model and WASM runtime are loaded lazily on first scan. Warming
  // them up while the user picks a capture keeps the first recognition fast.
  useEffect(() => {
    warmUpVisionModel();
  }, []);

  const runRecognition = async (image: RgbaImage, name: string) => {
    const request = ++visionRequestRef.current;
    setVisionRunning(true);
    setVisionError(null);
    try {
      // CNN-first recognition with a template fallback. Everything runs in
      // the browser: no fetch, no model download beyond the local assets.
      const result = await recognizePositionAdvanced(image, {
        orientation: recognitionOrientation === "auto" ? undefined : recognitionOrientation,
        autoOrientation: recognitionOrientation === "auto",
        turn: recognitionTurn,
        referenceFen: currentFen,
      });
      if (request !== visionRequestRef.current) return null;
      setVisionResult(result);
      if (!result.ok) setVisionError(result.error ?? "Position non reconnue.");
      return result;
    } catch (error) {
      if (request !== visionRequestRef.current) return null;
      const message = error instanceof Error ? error.message : "Reconnaissance impossible.";
      setVisionResult(null);
      setVisionError(message);
      return null;
    } finally {
      if (request === visionRequestRef.current) {
        setVisionRunning(false);
        setPhotoName(name);
      }
    }
  };

  const loadPhoto = async (file?: File) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      onNotify("Format non pris en charge. Utilisez une image PNG, JPG ou WebP.", "error");
      return;
    }
    try {
      const loaded = await imageFromFile(file);
      setPhotoDataUrl(loaded.dataUrl);
      setPhotoImage(loaded.image);
      setPhotoName(file.name || "capture.png");
      setVisionResult(null);
      setVisionError(null);
      setVisionOpen(true);
      await runRecognition(loaded.image, file.name || "capture.png");
    } catch (error) {
      onNotify(error instanceof Error ? error.message : "Image illisible.", "error");
    }
  };

  // Changing the reading orientation or the side to move must re-run the
  // recognizer, otherwise the toggle only flipped the preview and the FEN
  // stayed inverted (the classic "I play Black" bug).
  useEffect(() => {
    if (!visionOpen || !photoImage) return;
    void runRecognition(photoImage, photoName || "capture.png");
    // Only the recognition controls should trigger a new pass; the image and
    // filename are read from the current render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recognitionOrientation, recognitionTurn]);

  useEffect(() => {
    if (activeTab !== "photo") return;
    const onPaste = (event: ClipboardEvent) => {
      const file = Array.from(event.clipboardData?.files ?? []).find((item) => item.type.startsWith("image/"));
      if (file) void loadPhoto(file);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
    // loadPhoto reads the current recognition settings from this render.
  }, [activeTab, recognitionOrientation, recognitionTurn]);

  const tabs: { id: SourceTab; label: string; icon: typeof ScanLine; hint?: string }[] = [
    { id: "photo", label: "Photo / capture", icon: ScanLine },
    {
      id: "live",
      label: ios ? "Live caméra" : "Live écran",
      icon: ios ? Camera : Radio,
      hint: "2 Hz",
    },
    { id: "direct", label: "Direct", icon: Cast },
  ];

  const directTitle =
    direct.phase === "error"
      ? "Direct · erreur"
      : !direct.active
      ? "Direct arrêté"
      : direct.phase === "preparing"
      ? "Direct · préparation"
      : direct.phase === "searching"
      ? "Direct · recherche"
      : "Direct · échiquier détecté";
  const directTag =
    direct.phase === "error"
      ? "Erreur"
      : !direct.active
      ? "PiP"
      : direct.phase === "preparing"
      ? "Démarrage"
      : direct.phase === "searching"
      ? "Recherche"
      : `Direct · ${direct.fps.toFixed(1)} img/s`;
  const directSubtitle =
    direct.phase === "error"
      ? "La diffusion directe n'a pas pu démarrer."
      : !direct.active
      ? ios
        ? "Diffusez l'écran d'une autre app ou d'un onglet d'échiquier. Le meilleur coup reste au premier plan en PiP. Rien n'est envoyé."
        : "Partagez un onglet ou un écran avec un échiquier. Le meilleur coup reste au premier plan en PiP. Rien n'est envoyé."
      : direct.phase === "preparing"
      ? ios
        ? "Touchez l'icône de diffusion, choisissez ChessCoach, puis ouvrez l'échiquier."
        : "Choisissez l'onglet ou l'écran à partager."
      : direct.phase === "searching"
      ? `Recherche de l'échiquier…${direct.frames > 0 ? ` · ${direct.frames} images traitées` : ""}`
      : `${direct.frames} images traitées · confiance ${(direct.confidence * 100).toFixed(1)} %`;
  const pipLabel =
    direct.pip === "pending"
      ? "Ouverture de la fenêtre PiP…"
      : direct.pip === "document"
      ? "Fenêtre PiP du navigateur · reste au premier plan"
      : direct.pip === "suspended"
      ? "PiP en pause (une autre app l'utilise) · Reprendre pour la récupérer"
      : direct.pip === "native"
      ? "PiP système · reste au-dessus des autres apps · reprise automatique"
      : direct.pip === "floating"
      ? ios
        ? "Fenêtre flottante interne · PiP système arrêtée ou indisponible"
        : isDocumentPiPSupported()
        ? "Fenêtre flottante interne · PiP fermée"
        : "Fenêtre flottante interne · déplaçable et redimensionnable"
      : "Carte masquée";

  return (
    <section className="panel overflow-hidden rounded-xl">
      <div className="flex items-stretch justify-between border-b border-[#202b31] bg-[#0d1418] px-1.5">
        <div className="no-native-scroll flex min-w-0 overflow-x-auto" role="tablist" aria-label="Source d'analyse">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                role="tab"
                aria-selected={active}
                aria-controls={`sourcepanel-tabpanel-${tab.id}`}
                id={`sourcepanel-tab-${tab.id}`}
                tabIndex={active ? 0 : -1}
                className={`focus-ring relative flex shrink-0 items-center gap-2 px-3 py-[11px] text-[11px] font-semibold transition ${
                  active ? "text-[#9ce9c0]" : "text-[#788981] hover:text-[#c2cec8]"
                }`}
              >
                <Icon size={13} strokeWidth={active ? 2.1 : 1.7} aria-hidden="true" />
                {tab.label}
                {tab.hint && (
                  <span
                    className="hidden rounded border border-[#334a3e] bg-[#14211b] px-1 py-[1px] text-[9px] font-bold text-[#78ad93] sm:inline"
                  >
                    {tab.hint}
                  </span>
                )}
                {active && <span className="absolute inset-x-2 bottom-0 h-[2px] rounded-t bg-[#64e5a4]" />}
              </button>
            );
          })}
        </div>
      </div>

      <div className="p-2.5">
        {activeTab === "photo" && (
          <div role="tabpanel" id="sourcepanel-tabpanel-photo" aria-labelledby="sourcepanel-tab-photo" className="flex flex-col gap-2 sm:flex-row">
            <button
              onClick={() => fileRef.current?.click()}
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => {
                event.preventDefault();
                void loadPhoto(event.dataTransfer.files[0]);
              }}
              className="group relative flex min-w-0 flex-1 items-center gap-2.5 rounded-lg border border-dashed border-[#33453d] bg-[#0c1514]/60 p-1.5 text-left transition hover:border-[#4b7561] hover:bg-[#101d19]"
            >
              <div className="relative h-[42px] w-[64px] shrink-0 overflow-hidden rounded-md border border-[#38433e] bg-[#18201d]">
                {photoDataUrl ? (
                  <img src={photoDataUrl} alt="Capture d'échiquier" className="h-full w-full object-cover opacity-85" />
                ) : (
                  <span className="flex h-full w-full items-center justify-center text-[#4f6a5d]">
                    <ImageIcon size={17} aria-hidden="true" />
                  </span>
                )}
                <span className="absolute inset-0 ring-1 ring-inset ring-white/10" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 text-[10.5px] font-semibold text-[#c8d7d0]">
                  <FileImage size={12} className="text-[#6ca88c]" aria-hidden="true" />
                  <span className="truncate">{photoName || "Choisir une capture d'échiquier"}</span>
                </div>
                <div className="mt-1 flex items-center gap-1.5 text-[9px] text-[#7d9187]">
                  <span>Glisser-déposer</span>
                  <span className="h-2 w-px bg-[#31423a]" />
                  <span className="flex items-center gap-1">
                    <Keyboard size={9} aria-hidden="true" /> Ctrl+V
                  </span>
                  <span className="h-2 w-px bg-[#31423a]" />
                  <span>PNG, JPG, WebP</span>
                </div>
              </div>
              <span className="hidden rounded-md border border-[#2d3d36] bg-[#131e1a] p-1.5 text-[#738a7f] group-hover:text-[#9cc7b3] sm:block">
                <FolderOpen size={13} aria-hidden="true" />
              </span>
            </button>
            <button
              onClick={() => {
                if (!photoImage || !photoDataUrl) {
                  fileRef.current?.click();
                  return;
                }
                setVisionOpen(true);
                void runRecognition(photoImage, photoName || "capture.png");
              }}
              className="btn-primary flex h-[46px] shrink-0 items-center justify-center gap-1.5 rounded-lg px-3 text-[11px] font-extrabold sm:h-auto"
            >
              <ScanLine size={14} aria-hidden="true" /> Reconnaître
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0];
                // Allow selecting the same file again after editing it.
                event.target.value = "";
                void loadPhoto(file);
              }}
            />
          </div>
        )}

        {activeTab === "live" && (
          <div role="tabpanel" id="sourcepanel-tabpanel-live" aria-labelledby="sourcepanel-tab-live">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <div className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg border border-[#2b3a34] bg-[#0c1514]/70 px-2.5 py-2">
                <span className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#315244] bg-[#14251d]">
                  {ios ? (
                    <Camera size={15} className={live.active ? "text-[#78e0a8]" : "text-[#6d8a7b]"} />
                  ) : (
                    <MonitorPlay size={15} className={live.active ? "text-[#78e0a8]" : "text-[#6d8a7b]"} />
                  )}
                  {live.active && <span className="pulse-dot absolute -right-0.5 -top-0.5 h-1.5 w-1.5 rounded-full bg-[#65e6a4]" />}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 text-[10.5px] font-semibold text-[#d4e2db]">
                    {live.active ? (ios ? "Caméra active" : "Capture active") : ios ? "Caméra arrêtée" : "Capture arrêtée"}
                    <Tag tone={live.active ? "green" : "neutral"} dot className="!text-[9.5px]">
                      {live.active ? `${live.fps.toFixed(1)} img/s` : "2 Hz"}
                    </Tag>
                  </div>
                  <div className="mt-0.5 text-[10px] text-[#687d71]">
                    {live.active
                      ? `${live.frames} images traitées · reconnaissance`
                      : ios
                      ? "Pointez la caméra arrière vers l'échiquier. Aucune image ne quitte l'iPhone."
                      : "Partagez l'onglet ou la fenêtre du site d'échecs. Aucune image ne quitte l'appareil."}
                  </div>
                </div>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={onStopLive}
                  disabled={!live.active}
                  className="btn-ghost flex h-[36px] items-center justify-center gap-1.5 rounded-lg px-3 text-[10.5px] font-semibold disabled:opacity-40"
                >
                  Arrêter
                </button>
                <button
                  onClick={onStartLive}
                  disabled={live.active}
                  className="btn-primary flex h-[36px] items-center justify-center gap-1.5 rounded-lg px-3 text-[11px] font-extrabold disabled:opacity-60"
                >
                  {live.active ? <LoaderCircle size={13} className="spin-slow" /> : <Radio size={13} />}
                  Démarrer
                </button>
              </div>
            </div>

            {ios && (
              <div className="mt-2 overflow-hidden rounded-lg border border-[#26343a] bg-black">
                {liveStream ? (
                  <video
                    ref={previewRef}
                    muted
                    playsInline
                    autoPlay
                    className="max-h-[190px] w-full bg-black object-contain"
                    aria-label="Aperçu de la caméra"
                  />
                ) : (
                  <div className="flex h-[96px] items-center justify-center px-3 text-center text-[9px] text-[#6f8378]">
                    L'aperçu caméra apparaît au démarrage. Autorisez l'accès à la caméra quand iOS le demande.
                  </div>
                )}
                <div className="border-t border-[#1d282d] bg-[#0a1114] px-2.5 py-1.5 text-[9.5px] text-[#7d9187]">
                  Caméra arrière · les images sont analysées sur l'iPhone et ne sont jamais envoyées.
                </div>
              </div>
            )}

            <RecognitionControls
              recognitionOrientation={recognitionOrientation}
              onSetRecognitionOrientation={onSetRecognitionOrientation}
              recognitionTurn={recognitionTurn}
              onSetRecognitionTurn={onSetRecognitionTurn}
              fps={live.fps}
            />

            {live.error && (
              <div className="mt-2 flex items-center gap-2 rounded-md border border-[#5b3432] bg-[#211615] px-2 py-1.5 text-[9.5px] text-[#e1a19d]">
                <AlertCircle size={12} className="shrink-0" /> {live.error}
              </div>
            )}

            {live.fen && (
              <div className="mt-2 rounded-lg border border-[#26343a] bg-[#0b1316] px-2.5 py-2">
                <div className="flex flex-wrap items-center gap-2 text-[10px] text-[#7d9187]">
                  <span className="font-semibold text-[#7d9187]">Dernière position reconnue</span>
                  <span className="font-mono text-[#a5bdae]">confiance {(live.confidence * 100).toFixed(1)} %</span>
                  <span className="rounded border border-[#2c3b41] px-1.5 py-0.5 text-[9.5px] text-[#9cc7b3]">
                    {live.orientation === "b" ? "Noirs en bas" : "Blancs en bas"} · trait aux{" "}
                    {live.fen.split(" ")[1] === "b" ? "Noirs" : "Blancs"}
                  </span>
                  {live.lowConfidence.length > 0 && (
                    <span className="text-[#e7b775]">{live.lowConfidence.length} case(s) à vérifier</span>
                  )}
                </div>
                <div className="mt-1 break-all font-mono text-[9px] leading-relaxed text-[#8fa79a]">{live.fen}</div>
              </div>
            )}
          </div>
        )}

        {activeTab === "direct" && (
          <div role="tabpanel" id="sourcepanel-tabpanel-direct" aria-labelledby="sourcepanel-tab-direct">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <div className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg border border-[#2b3a34] bg-[#0c1514]/70 px-2.5 py-2">
                <span className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#315244] bg-[#14251d]">
                  <Cast
                    size={15}
                    className={direct.active && direct.phase !== "error" ? "text-[#78e0a8]" : "text-[#6d8a7b]"}
                    aria-hidden="true"
                  />
                  {direct.active && direct.phase !== "error" && (
                    <span className="pulse-dot absolute -right-0.5 -top-0.5 h-1.5 w-1.5 rounded-full bg-[#65e6a4]" />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] font-semibold text-[#d4e2db]">
                    {directTitle}
                    <Tag
                      tone={direct.phase === "error" ? "red" : direct.active ? "green" : "neutral"}
                      dot={direct.active && direct.phase !== "error"}
                      className="!text-[9.5px]"
                    >
                      {directTag}
                    </Tag>
                  </div>
                  <div className="mt-0.5 text-[10px] text-[#687d71]">{directSubtitle}</div>
                </div>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={onStopDirect}
                  disabled={!direct.active}
                  className="btn-ghost flex h-[36px] items-center justify-center gap-1.5 rounded-lg px-3 text-[10.5px] font-semibold disabled:opacity-40"
                >
                  Arrêter
                </button>
                <button
                  onClick={onStartDirect}
                  disabled={direct.active}
                  className="btn-primary flex h-[36px] items-center justify-center gap-1.5 rounded-lg px-3 text-[11px] font-extrabold disabled:opacity-60"
                >
                  {direct.active ? (
                    <LoaderCircle size={13} className="spin-slow" aria-hidden="true" />
                  ) : (
                    <Cast size={13} aria-hidden="true" />
                  )}
                  Démarrer
                </button>
              </div>
            </div>

            <RecognitionControls
              recognitionOrientation={recognitionOrientation}
              onSetRecognitionOrientation={onSetRecognitionOrientation}
              recognitionTurn={recognitionTurn}
              onSetRecognitionTurn={onSetRecognitionTurn}
              fps={direct.fps}
            />

            <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-[#26343a] bg-[#0c1417] px-2.5 py-2 text-[9px] text-[#70857a]">
              <span className="flex items-center gap-1 font-semibold text-[#8fb6a2]">
                <Cast size={10} aria-hidden="true" /> PiP
              </span>
              <span>{pipLabel}</span>
              {!ios && direct.active && direct.pip === "floating" && isDocumentPiPSupported() && (
                <button
                  onClick={onReopenDirectPiP}
                  className="ml-auto rounded-md border border-[#2d4a3e] bg-[#13221b] px-2 py-1 text-[9.5px] font-semibold text-[#9be3bd] transition hover:border-[#3d6b56]"
                >
                  Rouvrir la PiP
                </button>
              )}
              {ios && direct.active && (direct.pip === "suspended" || direct.pip === "floating") && (
                <button
                  onClick={onReclaimDirectPiP}
                  className="ml-auto rounded-md border border-[#2d4a3e] bg-[#13221b] px-2 py-1 text-[9.5px] font-semibold text-[#9be3bd] transition hover:border-[#3d6b56]"
                >
                  Reprendre la PiP
                </button>
              )}
            </div>
            <div className="mt-1 px-0.5 text-[9.5px] leading-relaxed text-[#7d9187]">
              PiP : meilleur coup absolu Stockfish (pleine force), jamais le coup adapté à l'Elo · classification du
              meilleur coup · rien n'est envoyé. La PiP système reprend automatiquement le dessus si une autre app
              l'utilise.
            </div>
            <div className="mt-0.5 px-0.5 text-[9px] text-[#6f8378]">
              Permission :{" "}
              {ios
                ? "feuille de diffusion ReplayKit au démarrage, puis accès à l'écran des autres apps."
                : "choix de l'onglet ou de l'écran par le navigateur au démarrage."}{" "}
              Les images sont analysées localement.
            </div>

            {direct.error && (
              <div
                role="alert"
                className="mt-2 flex items-start gap-2 rounded-md border border-[#5b3432] bg-[#211615] px-2 py-1.5 text-[9.5px] leading-relaxed text-[#e1a19d]"
              >
                <AlertCircle size={12} className="mt-0.5 shrink-0" aria-hidden="true" /> {direct.error}
              </div>
            )}

            {direct.fen && direct.phase === "live" && (
              <div className="mt-2 rounded-lg border border-[#26343a] bg-[#0b1316] px-2.5 py-2">
                <div className="flex flex-wrap items-center gap-2 text-[10px] text-[#7d9187]">
                  <span className="font-semibold text-[#7d9187]">Dernière position reconnue</span>
                  <span className="font-mono text-[#a5bdae]">confiance {(direct.confidence * 100).toFixed(1)} %</span>
                  <span className="rounded border border-[#2c3b41] px-1.5 py-0.5 text-[9.5px] text-[#9cc7b3]">
                    {direct.orientation === "b" ? "Noirs en bas" : "Blancs en bas"} · trait aux{" "}
                    {direct.fen.split(" ")[1] === "b" ? "Noirs" : "Blancs"}
                  </span>
                  {direct.lowConfidence.length > 0 && (
                    <span className="text-[#e7b775]">{direct.lowConfidence.length} case(s) à vérifier</span>
                  )}
                </div>
                <div className="mt-1 break-all font-mono text-[9px] leading-relaxed text-[#8fa79a]">{direct.fen}</div>
              </div>
            )}
          </div>
        )}
      </div>

      <VisionModal
        open={visionOpen}
        source={photoDataUrl}
        filename={photoName}
        imageSize={photoImage ? { width: photoImage.width, height: photoImage.height } : null}
        result={visionResult}
        running={visionRunning}
        error={visionError}
        orientation={orientation}
        recognitionOrientation={recognitionOrientation}
        onSetRecognitionOrientation={onSetRecognitionOrientation}
        recognitionTurn={recognitionTurn}
        onSetRecognitionTurn={onSetRecognitionTurn}
        onClose={() => setVisionOpen(false)}
        onChooseFile={() => fileRef.current?.click()}
        onRetry={() => {
          if (photoImage) void runRecognition(photoImage, photoName || "capture.png");
        }}
        onApply={(fen) => {
          onApplyPosition(fen, "Position reconnue");
          setVisionOpen(false);
          onNotify("Position issue de l'image chargée dans l'analyseur");
        }}
      />
    </section>
  );
}

function RecognitionControls({
  recognitionOrientation,
  onSetRecognitionOrientation,
  recognitionTurn,
  onSetRecognitionTurn,
  fps,
}: {
  recognitionOrientation: OrientationMode;
  onSetRecognitionOrientation: (mode: OrientationMode) => void;
  recognitionTurn: Color;
  onSetRecognitionTurn: (turn: Color) => void;
  fps: number;
}) {
  return (
    <>
      <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-[#26343a] bg-[#0c1417] px-2.5 py-2 text-[9px] text-[#70857a]">
        <span className="flex items-center gap-1 font-semibold text-[#8fb6a2]">Lecture</span>
        <div className="flex overflow-hidden rounded-md border border-[#2c3b41]">
          {[
            { id: "auto" as const, label: "Auto" },
            { id: "w" as const, label: "Blancs en bas" },
            { id: "b" as const, label: "Noirs en bas" },
          ].map((option) => (
            <button
              key={option.id}
              onClick={() => onSetRecognitionOrientation(option.id)}
              className={`px-2 py-1 text-[10px] font-semibold transition ${
                recognitionOrientation === option.id
                  ? "bg-[#1b2d24] text-[#a9e6c6]"
                  : "text-[#6f8278] hover:text-[#c2d2ca]"
              }`}
              title={option.id === "auto" ? "Détecte automatiquement le sens de l'échiquier" : undefined}
            >
              {option.label}
            </button>
          ))}
        </div>
        <span className="h-2 w-px bg-[#2b3835]" />
        <span className="flex items-center gap-1 font-semibold text-[#8fb6a2]">Trait</span>
        <div className="flex overflow-hidden rounded-md border border-[#2c3b41]">
          {[
            { id: "w" as const, label: "Blancs" },
            { id: "b" as const, label: "Noirs" },
          ].map((option) => (
            <button
              key={option.id}
              onClick={() => onSetRecognitionTurn(option.id)}
              className={`px-2 py-1 text-[10px] font-semibold transition ${
                recognitionTurn === option.id
                  ? "bg-[#1b2d24] text-[#a9e6c6]"
                  : "text-[#6f8278] hover:text-[#c2d2ca]"
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>
        <span className="h-2 w-px bg-[#2b3835]" />
        <span className="font-mono">{fps > 0 ? Math.round(1000 / fps) : 500} ms</span>
      </div>
      <div className="mt-1 px-0.5 text-[9.5px] text-[#7d9187]">
        Si vous jouez les Noirs, choisissez « Noirs en bas » ou laissez « Auto », puis réglez le trait une fois :
        il suit ensuite les coups détectés.
      </div>
    </>
  );
}

function VisionModal({
  open,
  source,
  filename,
  imageSize,
  result,
  running,
  error,
  orientation,
  recognitionOrientation,
  onSetRecognitionOrientation,
  recognitionTurn,
  onSetRecognitionTurn,
  onClose,
  onChooseFile,
  onRetry,
  onApply,
}: {
  open: boolean;
  source: string | null;
  filename: string;
  imageSize: { width: number; height: number } | null;
  result: RecognitionResult | null;
  running: boolean;
  error: string | null;
  /** Display orientation, used when auto detection has no result yet. */
  orientation: Color;
  recognitionOrientation: OrientationMode;
  onSetRecognitionOrientation: (mode: OrientationMode) => void;
  recognitionTurn: Color;
  onSetRecognitionTurn: (turn: Color) => void;
  onClose: () => void;
  onChooseFile: () => void;
  onRetry: () => void;
  onApply: (fen: string) => void;
}) {
  const [fen, setFen] = useState(START_FEN);
  const [localError, setLocalError] = useState("");
  const previewOrientation: Color =
    recognitionOrientation === "auto" ? result?.orientation ?? orientation : recognitionOrientation;

  useEffect(() => {
    if (!open) return;
    setFen(result?.fen ?? START_FEN);
    setLocalError("");
  }, [open, result]);

  const apply = () => {
    const validation = validateFen(fen);
    if (!validation.ok || !validation.fen) {
      setLocalError(validation.error ?? "FEN invalide.");
      return;
    }
    onApply(validation.fen);
  };

  const board = result?.board;
  const overlay = board && imageSize
    ? {
        left: `${(board.x / imageSize.width) * 100}%`,
        top: `${(board.y / imageSize.height) * 100}%`,
        width: `${(board.size / imageSize.width) * 100}%`,
        height: `${(board.size / imageSize.height) * 100}%`,
      }
    : null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Reconnaissance d'échiquier"
      subtitle="Détection de grille, découpage en 64 cases et gabarits embarqués."
      width="max-w-4xl"
      footer={
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="ml-auto flex w-full flex-wrap items-center justify-end gap-2 sm:w-auto">
            <button onClick={onChooseFile} className="btn-ghost flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-2 text-[10.5px] font-semibold">
              <Upload size={12} aria-hidden="true" /> Changer d'image
            </button>
            <button onClick={onRetry} disabled={running} className="btn-ghost flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-2 text-[10.5px] font-semibold disabled:opacity-40">
              {running ? <LoaderCircle size={12} className="spin-slow" aria-hidden="true" /> : <ScanLine size={12} aria-hidden="true" />} Relancer
            </button>
            <button
              disabled={!result?.ok || running}
              onClick={apply}
              className="btn-primary flex w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-4 py-2 text-[11px] font-bold disabled:cursor-not-allowed disabled:opacity-40 sm:w-auto"
            >
              <Sparkles size={13} aria-hidden="true" /> Ouvrir dans l'analyseur
            </button>
          </div>
        </div>
      }
    >
      <div className="grid gap-4 sm:grid-cols-[1.05fr_1fr]">
        <div>
          <Eyebrow>Image source</Eyebrow>
          <div className="relative mt-2 overflow-hidden rounded-xl border border-[#2a373d] bg-[#0a1014]">
            {source ? (
              <img src={source} alt="Image source à analyser" className="aspect-[4/3] w-full object-contain opacity-90" />
            ) : (
              <div className="flex aspect-[4/3] w-full items-center justify-center text-[#4f6a5d]">
                <ImageIcon size={28} aria-hidden="true" />
              </div>
            )}
            {overlay && (
              <span
                className="pointer-events-none absolute border-2 border-[#65e6a4]/80 shadow-[0_0_0_999px_rgba(3,8,6,0.32)]"
                style={overlay}
              />
            )}
            <div className="absolute bottom-2 left-2 flex max-w-[80%] items-center gap-1.5 rounded-md border border-white/15 bg-black/70 px-2 py-1 text-[9px] text-white/85">
              <ImageIcon size={10} aria-hidden="true" /> <span className="truncate">{filename || "capture"}</span>
            </div>
            {result?.ok && (
              <div className="absolute right-2 top-2">
                <Tag tone="green" dot>Grille détectée</Tag>
              </div>
            )}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <span className="text-[10px] font-semibold text-[#8fb6a2]">Lecture</span>
            <div className="flex overflow-hidden rounded-md border border-[#2c3b41]">
              {[
                { id: "auto" as const, label: "Auto" },
                { id: "w" as const, label: "Blancs en bas" },
                { id: "b" as const, label: "Noirs en bas" },
              ].map((option) => (
                <button
                  key={option.id}
                  onClick={() => onSetRecognitionOrientation(option.id)}
                  className={`px-2 py-1 text-[9px] font-semibold transition ${
                    recognitionOrientation === option.id
                      ? "bg-[#1b2d24] text-[#a9e6c6]"
                      : "text-[#6f8278] hover:text-[#c2d2ca]"
                  }`}
                  title={option.id === "auto" ? "Détecte automatiquement le sens de l'échiquier" : undefined}
                >
                  {option.label}
                </button>
              ))}
            </div>
            <span className="text-[10px] font-semibold text-[#8fb6a2]">Trait</span>
            <div className="flex overflow-hidden rounded-md border border-[#2c3b41]">
              {[
                { id: "w" as const, label: "Blancs" },
                { id: "b" as const, label: "Noirs" },
              ].map((option) => (
                <button
                  key={option.id}
                  onClick={() => onSetRecognitionTurn(option.id)}
                  className={`px-2 py-1 text-[9px] font-semibold transition ${
                    recognitionTurn === option.id
                      ? "bg-[#1b2d24] text-[#a9e6c6]"
                      : "text-[#6f8278] hover:text-[#c2d2ca]"
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>
            <span className="flex items-center gap-1.5 rounded-md border border-[#2b383d] bg-[#11191d] px-2 py-1 text-[9px] text-[#74867d]">
              <Crop size={10} /> CNN 32 × 32 · seuil confiance 0,70
            </span>
          </div>
          <div className="mt-1 text-[10px] leading-relaxed text-[#7d9187]">
            Le trait n'est pas visible sur une capture : précisez-le si l'analyse propose les coups de l'autre camp.
          </div>
          {running && (
            <div className="mt-2 flex items-center gap-2 rounded-lg border border-[#28363b] bg-[#0c1417] px-3 py-2.5 text-[10px] text-[#9cafa5]">
              <LoaderCircle size={12} className="spin-slow text-[#65e6a4]" />
              Analyse de l'image…
            </div>
          )}
          {error && (
            <div className="mt-2 flex items-start gap-2 rounded-lg border border-[#5b3432] bg-[#211615] px-3 py-2 text-[10px] leading-relaxed text-[#e1a19d]">
              <AlertCircle size={13} className="mt-0.5 shrink-0" /> {error}
            </div>
          )}
        </div>

        <div>
          <div className="flex items-center justify-between">
            <Eyebrow>Position reconnue</Eyebrow>
            {result && (
              <span className={`flex items-center gap-1 text-[9.5px] font-semibold ${result.ok ? "text-[#88d7ae]" : "text-[#e7b775]"}`}>
                <CheckCircle2 size={11} /> Confiance {(result.confidence * 100).toFixed(1).replace(".", ",")} %
                {result.engine ? (
                  <span className="ml-1 rounded border border-[#2c3b41] px-1.5 py-0.5 text-[9.5px] text-[#9cc7b3]">
                    {result.engine === "cnn" ? "CNN" : "Gabarits"}
                  </span>
                ) : null}
              </span>
            )}
          </div>
          <div className="mt-2 rounded-xl border border-[#2a373d] bg-[#0b1215] p-2">
            <div className="mx-auto max-w-[292px]">
              <ChessBoard
                fen={fen}
                orientation={previewOrientation}
                interactive={false}
                showArrows={false}
                lowConfidence={result?.lowConfidence ?? []}
                coordinateSize="small"
              />
            </div>
            {result && result.lowConfidence.length > 0 && (
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 px-1 text-[9px] text-[#e7b775]">
                <span className="flex items-center gap-1.5">
                  <AlertCircle size={10} /> {result.lowConfidence.length} case(s) à vérifier
                </span>
                <span className="font-mono text-[9.5px] text-[#8a9b90]">{result.lowConfidence.slice(0, 6).join(", ")}</span>
              </div>
            )}
          </div>

          <label className="mt-2 block text-[9px] font-bold text-[#7d9187]">FEN détectée</label>
          <input
            value={fen}
            onChange={(event) => {
              setFen(event.target.value);
              setLocalError("");
            }}
            className="mt-1 w-full rounded-md border border-[#2b383d] bg-[#0a1014] px-2 py-1.5 font-mono text-[9px] text-[#bfcfc7] outline-none focus:border-[#4b7561]"
          />
          {localError && <div className="mt-1.5 text-[9px] text-[#e79b97]">{localError}</div>}

          {result && (
            <div className="mt-2 grid grid-cols-3 gap-1.5 text-center">
              {[
                { label: "Cases", value: String(result.squares.length) },
                { label: "Pièces", value: String(result.squares.filter((square) => square.piece).length) },
                { label: "Doutes", value: String(result.lowConfidence.length) },
              ].map((stat) => (
                <div key={stat.label} className="rounded-md border border-[#28363b] bg-[#0c1417] px-1 py-1.5">
                  <div className="font-mono text-[11px] font-semibold text-[#c4d7cc]">{stat.value}</div>
                  <div className="text-[9px] text-[#7d9187]">{stat.label}</div>
                </div>
              ))}
            </div>
          )}

          {result?.ok && result.fen && (
            <div className="mt-2 flex flex-wrap items-center gap-2 rounded-md border border-[#28363b] bg-[#0c1417] px-2.5 py-1.5 text-[9px] text-[#9fb6aa]">
              <span className="font-semibold text-[#8fb6a2]">Sens</span>
              <span>{result.orientation === "b" ? "Noirs en bas" : "Blancs en bas"}</span>
              <span className="h-2 w-px bg-[#2b3835]" />
              <span className="font-semibold text-[#8fb6a2]">Trait</span>
              <span>{result.fen.split(" ")[1] === "b" ? "Noirs" : "Blancs"}</span>
            </div>
          )}

          {result?.ok && result.fen && recognitionTurn !== result.fen.split(" ")[1] && (
            <div className="mt-1.5 rounded-md border border-[#3d3925] bg-[#201d12] px-2.5 py-1.5 text-[10px] leading-relaxed text-[#d3bd8b]">
              Trait aux {result.fen.split(" ")[1] === "b" ? "Noirs" : "Blancs"} conservé : avec les{" "}
              {recognitionTurn === "w" ? "Blancs" : "Noirs"} au trait, le roi adverse serait en échec.
            </div>
          )}

          {result?.repaired && (
            <div className="mt-2 rounded-md border border-[#3d3925] bg-[#201d12] px-2.5 py-2 text-[9px] leading-relaxed text-[#d3bd8b]">
              Droits de roque incohérents retirés pour rendre la position légale.
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
