import { render, screen } from "@testing-library/react";
import type { ComponentType } from "react";
import { describe, expect, it } from "vitest";
import { lazyChart } from "./lazy-chart";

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
