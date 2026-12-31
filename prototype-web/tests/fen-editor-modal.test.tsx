// @vitest-environment jsdom
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import FenEditorModal from "../components/FenEditorModal";
import { START_FEN } from "../lib/chess";

if (typeof window.requestAnimationFrame !== "function") {
  window.requestAnimationFrame = ((callback: FrameRequestCallback) =>
    window.setTimeout(() => callback(performance.now()), 0) as unknown as number) as typeof window.requestAnimationFrame;
  window.cancelAnimationFrame = ((handle: number) => window.clearTimeout(handle)) as typeof window.cancelAnimationFrame;
}

afterEach(cleanup);

describe("FenEditorModal", () => {
  it("keeps typed text while the live position changes, then reloads on reopen", () => {
    const props = {
      onClose: vi.fn(),
      onApplyPosition: vi.fn(),
      onNotify: vi.fn(),
    };
    const typed = "8/8/8/8/8/8/8/4K2k w - - 0 1";
    const nextPosition = "4k3/8/8/8/8/8/8/4K3 w - - 0 1";
    const { container, rerender } = render(
      <FenEditorModal open currentFen={START_FEN} {...props} />
    );
    const input = container.querySelector("input") as HTMLInputElement;
    expect(input.value).toBe(START_FEN);
    fireEvent.change(input, { target: { value: typed } });
    expect(input.value).toBe(typed);

    rerender(<FenEditorModal open currentFen={nextPosition} {...props} />);
    expect(input.value).toBe(typed);

    rerender(<FenEditorModal open={false} currentFen={nextPosition} {...props} />);
    rerender(<FenEditorModal open currentFen={nextPosition} {...props} />);
    const reopened = container.querySelector("input") as HTMLInputElement;
    expect(reopened.value).toBe(nextPosition);
  });
});
