// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import SourcePanel from "../components/SourcePanel";
import { START_FEN } from "../lib/chess";
import { EMPTY_LIVE } from "../lib/live/types";
import { EMPTY_DIRECT, type DirectUiState } from "../lib/direct/types";

vi.mock("../lib/vision/fenshot", () => ({
  recognizePositionAdvanced: vi.fn(),
  warmUpVisionModel: vi.fn(),
}));

afterEach(cleanup);

function renderPanel(
  activeTab: "photo" | "live" | "direct" = "direct",
  direct: DirectUiState = EMPTY_DIRECT
) {
  const setActiveTab = vi.fn();
  const onStartDirect = vi.fn();
  const onStopDirect = vi.fn();
  const onReopenDirectPiP = vi.fn();
  const onReclaimDirectPiP = vi.fn();
  render(
    <SourcePanel
      activeTab={activeTab}
      setActiveTab={setActiveTab}
      currentFen={START_FEN}
      orientation="w"
      recognitionOrientation="auto"
      onSetRecognitionOrientation={() => undefined}
      recognitionTurn="w"
      onSetRecognitionTurn={() => undefined}
      onApplyPosition={() => undefined}
      live={EMPTY_LIVE}
      direct={direct}
      onStartLive={() => undefined}
      onStopLive={() => undefined}
      onStartDirect={onStartDirect}
      onStopDirect={onStopDirect}
      onReopenDirectPiP={onReopenDirectPiP}
      onReclaimDirectPiP={onReclaimDirectPiP}
      onNotify={() => undefined}
    />
  );
  return { setActiveTab, onStartDirect, onStopDirect, onReopenDirectPiP, onReclaimDirectPiP };
}

describe("SourcePanel Direct tab", () => {
  it("adds the Direct tab to the right of the Live tab", () => {
    const { setActiveTab } = renderPanel("photo");
    const tabs = screen.getAllByRole("tab");
    expect(tabs).toHaveLength(3);
    expect(tabs[0].textContent).toContain("Photo / capture");
    expect(tabs[1].textContent).toContain("Live écran");
    expect(tabs[2].textContent).toContain("Direct");
    fireEvent.click(tabs[2]);
    expect(setActiveTab).toHaveBeenCalledWith("direct");
  });

  it("offers Démarrer, Arrêter, l'état et la permission", () => {
    const { onStartDirect, onStopDirect } = renderPanel("direct", {
      ...EMPTY_DIRECT,
      active: true,
      phase: "searching",
      pip: "floating",
    });
    expect(screen.getByText("Direct · recherche")).toBeTruthy();
    expect(screen.getByText("Recherche")).toBeTruthy();
    expect(screen.getByText(/Permission :/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Arrêter" }));
    expect(onStopDirect).toHaveBeenCalledTimes(1);
    expect(
      (screen.getByRole("button", { name: "Démarrer" }) as HTMLButtonElement).disabled
    ).toBe(true);
    expect(onStartDirect).not.toHaveBeenCalled();
  });

  it("offers Reprendre la PiP when another app suspends the system PiP", () => {
    const iosWindow = window as Window & { __CHESSCOACH_IOS__?: boolean };
    iosWindow.__CHESSCOACH_IOS__ = true;
    try {
      const { onReclaimDirectPiP } = renderPanel("direct", {
        ...EMPTY_DIRECT,
        active: true,
        phase: "live",
        fen: START_FEN,
        pip: "suspended",
      });
      expect(screen.getByText(/PiP en pause/)).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: "Reprendre la PiP" }));
      expect(onReclaimDirectPiP).toHaveBeenCalledTimes(1);
    } finally {
      delete iosWindow.__CHESSCOACH_IOS__;
    }
  });
});
