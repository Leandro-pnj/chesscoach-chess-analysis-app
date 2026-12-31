// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import EvalGraph from "../components/chesscom/EvalGraph";

let originalClientWidth: PropertyDescriptor | undefined;

beforeEach(() => {
  originalClientWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "clientWidth");
  Object.defineProperty(HTMLElement.prototype, "clientWidth", {
    configurable: true,
    get: () => 320,
  });
});

afterEach(() => {
  cleanup();
  if (originalClientWidth) {
    Object.defineProperty(HTMLElement.prototype, "clientWidth", originalClientWidth);
  } else {
    Reflect.deleteProperty(HTMLElement.prototype, "clientWidth");
  }
});

describe("EvalGraph", () => {
  it("measures the container even when it starts as a placeholder", () => {
    const { container, rerender } = render(<EvalGraph series={[]} placeholder />);
    rerender(
      <EvalGraph
        series={[
          { ply: 0, cp: 20 },
          { ply: 1, cp: -40 },
        ]}
      />
    );
    const svg = container.querySelector("svg");
    expect(svg).not.toBeNull();
    expect(svg?.getAttribute("width")).toBe("320");
  });
});
