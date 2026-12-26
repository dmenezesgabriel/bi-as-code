import { act, render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { EChartsType } from "echarts/core";
import { ThemeModeProvider } from "../../chrome/theme-mode";
import { LIGHT_CHART_TOKENS } from "./chart-tokens.fixture";
import { PRINT_LAYOUT_EVENT } from "../../chrome/print-mode";
import { EChart } from "./echart";
import { toCategoryShares } from "./to-category-shares";
import { toCandlestick } from "./to-candlestick";
import { toCandlestickOption } from "./to-candlestick-option";
import { toChartOption } from "./to-option";
import { toFunnelOption } from "./to-funnel-option";
import { toPieOption } from "./to-pie-option";
import { toPolarOption } from "./to-polar-option";
import { toRadial } from "./to-radial";
import { toSankey } from "./to-sankey";
import { toSankeyOption } from "./to-sankey-option";
import { toTreemap } from "./to-treemap";
import { toTreemapOption } from "./to-treemap-option";
import type { SeriesModel } from "./types";

afterEach(() => {
  delete (window.HTMLElement.prototype as { checkVisibility?: unknown })
    .checkVisibility;
  delete (document as { fonts?: unknown }).fonts;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** jsdom has no canvas — the svg renderer is the unit-test render path. */
const OPTION = {
  // `finished` (which sets data-echarts-ready) fires only after the entry
  // animation — 1000 ms by default, the same as waitFor's timeout, so an
  // animated chart raced the assertion.
  animation: false,
  xAxis: { type: "category", data: ["North", "South", "West"] },
  yAxis: {},
  series: [{ type: "bar", data: [4800, 3700, 6100] }],
};

/** Twelve monthly bars, every month a pinned tick labelled `m/d/yyyy`. */
const MONTHLY_OPTION = (() => {
  const months = Array.from(
    { length: 12 },
    (_, month) => new Date(Date.UTC(2015, month, 1)),
  );
  const model: SeriesModel = {
    xDomain: months,
    xType: "time",
    series: [{ name: "mm", data: months.map((d, i) => [d, i]) }],
  };
  const props = { data: "rain", x: "month", y: "mm", xFmt: "mdy" };
  return {
    ...toChartOption(model, "bar", props, LIGHT_CHART_TOKENS),
    animation: false,
  };
})();

/**
 * jsdom has no ResizeObserver reports: stub it, returning the callbacks so
 * a test can announce a box the way a real layout would.
 */
function stubResizeObserver(): ResizeObserverCallback[] {
  const roCallbacks: ResizeObserverCallback[] = [];
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(cb: ResizeObserverCallback) {
        roCallbacks.push(cb);
      }
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    },
  );
  return roCallbacks;
}

/**
 * jsdom reports no layout: stub the observer and have `checkVisibility`
 * answer false at mount — the state of an inactive `keepMounted` tab panel —
 * so a test can reveal the host by reporting a real box.
 */
function hideLayoutUntilRevealed(): ResizeObserverCallback[] {
  const roCallbacks = stubResizeObserver();
  (
    window.HTMLElement.prototype as { checkVisibility?: () => boolean }
  ).checkVisibility = () => false;
  return roCallbacks;
}

/** Gives `el` a `width` × 260 box (jsdom has no layout) and reports it. */ function reportBox(
  el: HTMLElement,
  roCallbacks: readonly ResizeObserverCallback[],
  width: number,
): void {
  Object.defineProperty(el, "clientWidth", {
    value: width,
    configurable: true,
  });
  Object.defineProperty(el, "clientHeight", { value: 260, configurable: true });
  roCallbacks.forEach((cb) => cb([], {} as ResizeObserver));
}

function shownXLabels(chart: EChartsType): readonly number[] {
  const option = chart.getOption() as {
    xAxis?: { axisLabel?: { customValues?: readonly number[] } }[];
  };
  return option.xAxis?.[0]?.axisLabel?.customValues ?? [];
}

/**
 * A `document.fonts` whose `ready` promise a test settles by hand: jsdom has
 * no font loading API, and the chart's repaint hangs off that promise.
 */
function stubFontsReady(): { resolve: () => void; resolved: Promise<void> } {
  let resolve!: () => void;
  const resolved = new Promise<void>((done) => {
    resolve = done;
  });
  Object.defineProperty(document, "fonts", {
    configurable: true,
    value: { ready: resolved },
  });
  return { resolve, resolved };
}

function host(container: HTMLElement): HTMLElement {
  const el = container.querySelector<HTMLElement>("[data-echarts-theme]");
  if (!el) throw new Error("chart host not rendered");
  return el;
}

function instanceOf(el: HTMLElement): EChartsType {
  const chart = (el as { echartsInstance?: EChartsType }).echartsInstance;
  if (!chart) throw new Error("echartsInstance not exposed on host");
  return chart;
}

/** Waits until the applied option's first series is `type` — a chart module
 * the engine registers paints only if `echarts.use` installed it. */
async function expectSeriesType(el: HTMLElement, type: string): Promise<void> {
  await waitFor(() => {
    const applied = instanceOf(el).getOption() as {
      series?: { type?: string }[];
    };
    expect(applied.series?.[0]?.type).toBe(type);
  });
}

describe("<EChart>", () => {
  it("renders an svg chart in a sized container and marks itself ready", async () => {
    const { container } = render(
      <EChart option={OPTION} renderer="svg" height={260} />,
    );
    const el = host(container);
    expect(el).toHaveStyle({ height: "260px" });
    await waitFor(() => expect(el).toHaveAttribute("data-echarts-ready", ""));
    expect(el.querySelector("svg")).not.toBeNull();
  });

  it("paints the pie, funnel, treemap and sankey series this module registers", async () => {
    // jsdom reports no layout; the sankey's view coordinate system needs a
    // box to build its transform, so this probe gives every host one.
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(800);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(300);
    const model = toCategoryShares(
      [
        { channel: "Direct", orders: 163 },
        { channel: "Marketplace", orders: 120 },
      ],
      { category: "channel", value: "orders" },
    );
    const props = {
      data: "channel_mix",
      category: "channel",
      value: "orders",
    };
    const { container, rerender } = render(
      <EChart
        option={toPieOption(model, props, LIGHT_CHART_TOKENS)}
        renderer="svg"
      />,
    );
    const el = host(container);
    await expectSeriesType(el, "pie");

    rerender(
      <EChart
        option={toFunnelOption(model, props, LIGHT_CHART_TOKENS)}
        renderer="svg"
      />,
    );
    await expectSeriesType(el, "funnel");

    const flowRows = [
      { channel: "Direct", stage: "Visit", sessions: 12 },
      { channel: "Direct", stage: "Purchase", sessions: 3 },
    ];
    const treemapProps = {
      data: "session_flow",
      category: "stage",
      value: "sessions",
      group: "channel",
    };
    rerender(
      <EChart
        option={toTreemapOption(
          toTreemap(flowRows, {
            category: "stage",
            value: "sessions",
            group: "channel",
          }),
          treemapProps,
          LIGHT_CHART_TOKENS,
        )}
        renderer="svg"
      />,
    );
    await expectSeriesType(el, "treemap");

    rerender(
      <EChart
        option={toSankeyOption(
          toSankey(flowRows, {
            source: "channel",
            target: "stage",
            value: "sessions",
          }),
          {
            data: "session_flow",
            source: "channel",
            target: "stage",
            value: "sessions",
          },
          LIGHT_CHART_TOKENS,
        )}
        renderer="svg"
      />,
    );
    await expectSeriesType(el, "sankey");
  });

  it("paints the candlestick series this module registers", async () => {
    const model = toCandlestick(
      [
        {
          day: new Date(Date.UTC(2026, 0, 5)),
          open: 10,
          high: 14,
          low: 9,
          close: 13,
          shares: 9_000,
        },
      ],
      {
        x: "day",
        open: "open",
        high: "high",
        low: "low",
        close: "close",
        volume: "shares",
      },
    );
    const { container } = render(
      <EChart
        option={toCandlestickOption(
          model,
          {
            data: "share_price",
            x: "day",
            open: "open",
            high: "high",
            low: "low",
            close: "close",
            volume: "shares",
          },
          LIGHT_CHART_TOKENS,
        )}
        renderer="svg"
      />,
    );
    const el = host(container);
    await expectSeriesType(el, "candlestick");
    // An unregistered series type leaves the engine without a series model,
    // so the built model is the proof of registration, not the option's type.
    const chart = instanceOf(el) as unknown as {
      getModel(): { getSeriesByIndex(index: number): unknown };
    };
    expect(chart.getModel().getSeriesByIndex(0)).toBeTruthy();
  });

  it("registers the polar component its bars coordinate on", async () => {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(800);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(300);
    const rows = [
      { stage: "Visit", channel: "Direct", sessions: 12 },
      { stage: "Cart", channel: "Direct", sessions: 4 },
      { stage: "Visit", channel: "Email", sessions: 6 },
      { stage: "Cart", channel: "Email", sessions: 2 },
    ];
    const spec = { category: "stage", value: "sessions", series: "channel" };
    const { container } = render(
      <EChart
        option={{
          ...toPolarOption(
            toRadial(rows, spec),
            { data: "radial_stages", ...spec },
            LIGHT_CHART_TOKENS,
          ),
          animation: false,
        }}
        renderer="svg"
      />,
    );
    const el = host(container);
    await expectSeriesType(el, "bar");
    // An unregistered `polar` component leaves the bars without their
    // coordinate system, so the engine's model is the proof of registration.
    const chart = instanceOf(el) as unknown as {
      getModel(): { getComponent(name: string): unknown };
    };
    expect(chart.getModel().getComponent("polar")).toBeTruthy();
  });

  it("reads time axes on the UTC clock, as the date formats do", async () => {
    const { container } = render(<EChart option={OPTION} renderer="svg" />);
    const el = host(container);
    await waitFor(() => instanceOf(el));

    const applied = instanceOf(el).getOption() as { useUTC?: boolean };

    expect(applied.useUTC).toBe(true);
  });

  it("applies option updates to the live instance", async () => {
    const { container, rerender } = render(
      <EChart option={OPTION} renderer="svg" />,
    );
    const el = host(container);
    await waitFor(() => instanceOf(el));

    const next = {
      ...OPTION,
      series: [{ type: "bar", data: [9, 9, 9] }],
    };
    rerender(<EChart option={next} renderer="svg" />);

    await waitFor(() => {
      const applied = instanceOf(el).getOption() as {
        series: { data: number[] }[];
      };
      expect(applied.series[0]?.data).toEqual([9, 9, 9]);
    });
  });

  it("re-lays the chart out for paper when the print layout is announced", async () => {
    const { container } = render(<EChart option={OPTION} renderer="svg" />);
    const el = host(container);
    await waitFor(() => instanceOf(el));
    const resized = vi.spyOn(instanceOf(el), "resize");

    act(() => {
      document.documentElement.dataset.printing = "";
      window.dispatchEvent(new Event(PRINT_LAYOUT_EVENT));
    });

    // Synchronous: the browser copies the sheet as soon as the listener
    // returns, so the resize cannot wait for the ResizeObserver.
    expect(resized).toHaveBeenCalled();
    const applied = instanceOf(el).getOption() as { animation?: boolean };
    expect(applied.animation).toBe(false);
    delete document.documentElement.dataset.printing;
  });

  it("re-fits once the webfont arrives, so canvas labels leave the fallback face", async () => {
    const fonts = stubFontsReady();
    const { container, unmount } = render(
      <EChart option={OPTION} renderer="svg" />,
    );
    const el = host(container);
    const chart = await waitFor(() => instanceOf(el));
    const resize = vi.spyOn(chart, "resize");

    fonts.resolve();
    await fonts.resolved;

    await waitFor(() => expect(resize).toHaveBeenCalledTimes(1));
    unmount();
  });

  it("leaves a disposed chart alone when the webfont arrives late", async () => {
    const fonts = stubFontsReady();
    const { container, unmount } = render(
      <EChart option={OPTION} renderer="svg" />,
    );
    const el = host(container);
    const chart = await waitFor(() => instanceOf(el));
    const resize = vi.spyOn(chart, "resize");

    unmount();
    fonts.resolve();
    await fonts.resolved;
    await new Promise((done) => setTimeout(done, 0));

    expect(resize).not.toHaveBeenCalled();
  });

  it("exposes the instance on the host and disposes it on unmount", async () => {
    const { container, unmount } = render(
      <EChart option={OPTION} renderer="svg" />,
    );
    const el = host(container);
    const chart = await waitFor(() => instanceOf(el));
    unmount();
    expect(chart.isDisposed()).toBe(true);
    expect(
      (el as { echartsInstance?: EChartsType }).echartsInstance,
    ).toBeUndefined();
  });

  it("re-inits with the dark theme when the mode flips", async () => {
    const { container, rerender } = render(
      <ThemeModeProvider mode="light">
        <EChart option={OPTION} renderer="svg" />
      </ThemeModeProvider>,
    );
    const el = host(container);
    const light = await waitFor(() => instanceOf(el));
    expect(el).toHaveAttribute("data-echarts-theme", "light");

    rerender(
      <ThemeModeProvider mode="dark">
        <EChart option={OPTION} renderer="svg" />
      </ThemeModeProvider>,
    );

    await waitFor(() => {
      expect(el).toHaveAttribute("data-echarts-theme", "dark");
      expect(instanceOf(el)).not.toBe(light);
      expect(light.isDisposed()).toBe(true);
    });
  });

  it("defers init until a hidden host reports a real box", async () => {
    const roCallbacks = hideLayoutUntilRevealed();

    const { container } = render(<EChart option={OPTION} renderer="svg" />);
    const el = host(container);
    expect(el.querySelector("svg")).toBeNull();

    reportBox(el, roCallbacks, 640);

    await waitFor(() => instanceOf(el));
    expect(el.querySelector("svg")).not.toBeNull();
  });

  it("skips a same-size ResizeObserver report after mount and refits a real resize", async () => {
    const roCallbacks = stubResizeObserver();
    let width = 640;
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(
      () => width,
    );
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(260);
    const { container } = render(<EChart option={OPTION} renderer="svg" />);
    const el = host(container);
    const chart = await waitFor(() => instanceOf(el));
    const resize = vi.spyOn(chart, "resize");

    roCallbacks.forEach((cb) => cb([], {} as ResizeObserver));
    expect(resize).not.toHaveBeenCalled();

    width = 800;
    roCallbacks.forEach((cb) => cb([], {} as ResizeObserver));
    expect(resize).toHaveBeenCalledTimes(1);
  });

  it("fits pinned time-axis labels to the host's width on init and resize", async () => {
    const roCallbacks = hideLayoutUntilRevealed();
    const { container } = render(
      <EChart option={MONTHLY_OPTION} renderer="svg" />,
    );
    const el = host(container);

    reportBox(el, roCallbacks, 375);
    const chart = await waitFor(() => instanceOf(el));
    const narrow = shownXLabels(chart);
    reportBox(el, roCallbacks, 1280);

    expect(narrow.length).toBeLessThan(12);
    expect(shownXLabels(chart)).toHaveLength(12);
  });

  it("forwards echarts aria label config onto the host", async () => {
    const { container } = render(
      <EChart
        option={{
          ...OPTION,
          aria: {
            enabled: true,
            label: { description: "Revenue by region" },
          },
        }}
        renderer="svg"
      />,
    );
    const el = host(container);
    await waitFor(() =>
      expect(el).toHaveAttribute("aria-label", "Revenue by region"),
    );
  });
});
