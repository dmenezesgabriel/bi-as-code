import { render, screen } from "@testing-library/react";
import type { ComponentType } from "react";
import { describe, expect, it } from "vitest";
import { lazyChart, sharedLoader } from "./lazy-chart";

describe("sharedLoader", () => {
  it("calls the underlying import once and shares its promise", async () => {
    let calls = 0;
    const load = sharedLoader(async () => {
      calls++;
      return { ready: true };
    });

    const first = load();
    const second = load();

    expect(second).toBe(first);
    expect(calls).toBe(1);
    expect(await first).toEqual({ ready: true });
  });
});

describe("lazyChart", () => {
  it("reserves the chart height with a loading fallback until the module resolves", async () => {
    let resolve!: (
      component: ComponentType<{ readonly height?: number }>,
    ) => void;
    const loaded = new Promise<ComponentType<{ readonly height?: number }>>(
      (done) => {
        resolve = done;
      },
    );
    const Widget = lazyChart(() => loaded);

    render(<Widget height={180} />);

    expect(screen.getByRole("status")).toHaveStyle({ height: "180px" });
    resolve(() => <p>chart module ready</p>);
    expect(await screen.findByText("chart module ready")).toBeInTheDocument();
  });
});
