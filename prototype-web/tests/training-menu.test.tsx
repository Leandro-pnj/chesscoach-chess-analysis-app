// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import TrainingMenu from "../components/training/TrainingMenu";

afterEach(cleanup);

const NAMES = [
  "Entraînement Elo",
  "Tactiques",
  "Finales",
  "Ouvertures",
  "Erreurs de mes parties",
  "Mat en N coups",
  "Jouer librement",
  "Erreurs courantes de mon Elo",
  "Jouer avec l'entraîneur",
];

const IDS = [
  "elo",
  "tactics",
  "endgames",
  "openings",
  "my-errors",
  "mate-n",
  "free-play",
  "error-bands",
  "coach",
];

describe("TrainingMenu", () => {
  it("lists the nine training exercises", () => {
    render(<TrainingMenu onOpen={() => undefined} />);

    for (const name of NAMES) {
      expect(screen.getByRole("heading", { name })).toBeTruthy();
    }
    // All nine are live cards; availability is proven by the clickable
    // buttons asserted in the next test. No "coming soon" or status tag
    // should remain on an always-available menu.
    expect(screen.queryByText("Disponible")).toBeNull();
    expect(screen.queryByText("Bientôt")).toBeNull();
    expect(screen.queryByText("Trouve le meilleur coup")).toBeNull();
    expect(screen.queryByText("Vision de l'échiquier")).toBeNull();
  });

  it("opens each exercise with its identifier", () => {
    const onOpen = vi.fn();
    render(<TrainingMenu onOpen={onOpen} />);

    const buttons = screen.getAllByRole("button");
    expect(buttons).toHaveLength(9);

    buttons.forEach((button, index) => {
      fireEvent.click(button);
      expect(onOpen).toHaveBeenLastCalledWith(IDS[index]);
    });
    expect(onOpen).toHaveBeenCalledTimes(9);
  });
});
