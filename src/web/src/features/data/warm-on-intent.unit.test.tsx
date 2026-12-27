import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useWarmOnIntent } from "./warm-on-intent";

function IntentHarness({
  enabled = true,
  onIntent,
}: {
  enabled?: boolean;
  onIntent: () => void;
}) {
  useWarmOnIntent(enabled, onIntent);
  return (
    <main>
      <p>prose</p>
      <button>Warm</button>
      <div
        role="combobox"
        aria-label="Pick"
        aria-expanded={false}
        aria-controls="warm-list"
      />
      <div data-warm-intent="" data-testid="chart" />
    </main>
  );
}

afterEach(cleanup);

describe("useWarmOnIntent", () => {
  it("starts once on the first pointer intent and ignores repeats", () => {
    const onIntent = vi.fn();
    const { getByRole, getByTestId } = render(
      <IntentHarness onIntent={onIntent} />,
    );

    expect(onIntent).not.toHaveBeenCalled();
    fireEvent.pointerOver(getByRole("button", { name: "Warm" }));
    fireEvent.focusIn(getByRole("combobox", { name: "Pick" }));
    fireEvent.pointerDown(getByTestId("chart"));
    fireEvent.touchStart(getByTestId("chart"));

    expect(onIntent).toHaveBeenCalledTimes(1);
  });

  it("warms on keyboard focus and touchstart without a pointer", () => {
    const keyboard = vi.fn();
    const first = render(<IntentHarness onIntent={keyboard} />);
    fireEvent.focusIn(first.getByRole("combobox", { name: "Pick" }));
    expect(keyboard).toHaveBeenCalledTimes(1);
    first.unmount();

    const touch = vi.fn();
    const second = render(<IntentHarness onIntent={touch} />);
    fireEvent.touchStart(second.getByTestId("chart"));
    expect(touch).toHaveBeenCalledTimes(1);
  });

  it("does not warm without intent, or over prose and chrome", () => {
    const onIntent = vi.fn();
    const { getByText, container } = render(
      <div>
        <aside>
          <button>Sidebar</button>
        </aside>
        <IntentHarness onIntent={onIntent} />
      </div>,
    );
    fireEvent.pointerOver(getByText("prose"));
    fireEvent.pointerOver(container.querySelector("aside button")!);
    expect(onIntent).not.toHaveBeenCalled();
  });

  it("does nothing while disabled and warms once enabled", () => {
    const onIntent = vi.fn();
    const { getByRole, rerender } = render(
      <IntentHarness enabled={false} onIntent={onIntent} />,
    );
    fireEvent.pointerOver(getByRole("button", { name: "Warm" }));
    expect(onIntent).not.toHaveBeenCalled();

    rerender(<IntentHarness enabled onIntent={onIntent} />);
    fireEvent.pointerOver(getByRole("button", { name: "Warm" }));
    expect(onIntent).toHaveBeenCalledTimes(1);
  });
});
