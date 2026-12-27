import { act, cleanup, screen, waitFor } from "@testing-library/react";
import type React from "react";
import { describe, expect, it } from "vitest";
import type { Row } from "../../data/types";
import { FakeDuckDb } from "../../data/fake-duckdb";
import { FakeFilterUrlPort } from "../../filters/fake-url-port";
import { renderWithRegistry } from "../value/registry-harness";
import type { ChartOption, EChartHostElement } from "./types";
import { BoundChart } from "./bound-chart";
import { BarChart } from "./bar-chart";
import { Histogram } from "./histogram-chart";
import {
  AMOUNT_ROWS,
  OPTS,
  OPTS_ROWS,
  ORDERS_REGIONAL,
  ORDER_AMOUNTS,
  REGIONAL_ROWS,
  dbSelectable,
  legendToggle,
} from "./series-chart.fixture";

/** The publisher histogram, then the `filters="region"` consumer bar chart. */
function renderPublisherAndConsumer(): ReturnType<typeof dbSelectable> {
  const db = dbSelectable("region", AMOUNT_ROWS);
  renderWithRegistry(
    <>
      <Histogram
        data="order_amounts"
        value="amount"
        series="region"
        select="crossfilter"
        renderer="svg"
      />
      <BarChart
        data="opts"
        x="region"
        y="amount"
        filters="region"
        renderer="svg"
      />
    </>,
    { db, blocks: [ORDER_AMOUNTS, OPTS], port: new FakeFilterUrlPort("") },
  );
  return db;
}

/** Both chart hosts once each has finished its first paint. */
async function readyHosts(): Promise<[EChartHostElement, EChartHostElement]> {
  return waitFor(
    () => {
      const hosts = document.querySelectorAll<EChartHostElement>(
        "[data-echarts-theme]",
      );
      expect(hosts).toHaveLength(2);
      hosts.forEach((host) =>
        expect(host).toHaveAttribute("data-echarts-ready"),
      );
      return [hosts[0], hosts[1]] as [EChartHostElement, EChartHostElement];
    },
    { timeout: 15000 },
  );
}

it("marks crossfilter-bound chart frames for intent warming", async () => {
  renderPublisherAndConsumer();
  const [histogram, bar] = await readyHosts();
  for (const host of [histogram, bar]) {
    expect(host.closest("[data-warm-intent]")).not.toBeNull();
  }
  cleanup();
});

/** A promise the test resolves by hand — the held re-query's result. */
function deferredRows(): {
  promise: Promise<Row[]>;
  resolve: (rows: Row[]) => void;
} {
  let resolve: (rows: Row[]) => void = () => {};
  const promise = new Promise<Row[]>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function consumerCategories(host: EChartHostElement): unknown[] | undefined {
  const option = host.echartsInstance?.getOption() as
    { xAxis?: { data?: unknown[] }[] } | undefined;
  return option?.xAxis?.[0]?.data;
}

/**
 * Toggles a legend entry and holds the consumer's re-query in flight, so the
 * test starts from the busy, still-painted state both pending cases share.
 */
async function beginHeldCrossFilter() {
  const db = renderPublisherAndConsumer();
  const held = deferredRows();
  db.holdWhen = (sql) => (sql.includes('"region" IN (') ? held.promise : null);
  const [publisher, consumer] = await readyHosts();
  const instance = consumer.echartsInstance;
  act(() => legendToggle(publisher, "North"));
  await waitFor(() =>
    expect(consumer.parentElement).toHaveAttribute("aria-busy", "true"),
  );
  return { held, consumer, instance };
}

describe("<BoundChart> while a cross-filter re-query is pending", () => {
  it("keeps the painted chart, marked busy, instead of the loading face", async () => {
    const { consumer, instance } = await beginHeldCrossFilter();

    expect(screen.queryByRole("status")).toBeNull();
    expect(consumer.isConnected).toBe(true);
    expect(consumer.echartsInstance).toBe(instance);
    expect(consumerCategories(consumer)).toEqual(["West", "North", "South"]);
  });

  it("repaints the same instance with the settled rows and clears busy", async () => {
    const { held, consumer, instance } = await beginHeldCrossFilter();

    await act(async () => held.resolve(OPTS_ROWS.slice(2)));

    await waitFor(() =>
      expect(consumerCategories(consumer)).toEqual(["South"]),
    );
    expect(consumer.parentElement).not.toHaveAttribute("aria-busy");
    expect(consumer.echartsInstance).toBe(instance);
  });

  it("swaps the kept chart for the alert when the re-query fails", async () => {
    const db = renderPublisherAndConsumer();
    db.failWhen = (sql) => (sql.includes('"region" IN (') ? "boom" : null);
    const [publisher] = await readyHosts();

    act(() => legendToggle(publisher, "North"));

    expect(await screen.findByRole("alert")).toHaveTextContent(/^opts: .*boom/);
    expect(document.querySelectorAll("[data-echarts-theme]")).toHaveLength(1);
  });
});

/** The first paint's budget — echarts' svg renderer under jsdom is slow. */
const PAINTED = { timeout: 15000 };

/** A titled bar chart over the `orders` fence, answered by `db`. */
function renderTitled(db: FakeDuckDb, data = "orders"): void {
  renderWithRegistry(
    <BarChart
      data={data}
      x="region"
      y="revenue"
      title="Revenue by region"
      subtitle="US dollars"
      renderer="svg"
    />,
    { db, blocks: [ORDERS_REGIONAL] },
  );
}

describe("<BoundChart> title and subtitle", () => {
  it("names the chart's figure with the title, both lines above the plot", async () => {
    renderTitled(FakeDuckDb.withRows(REGIONAL_ROWS));

    const figure = screen.getByRole("figure", { name: "Revenue by region" });
    const host = await waitFor(() => {
      const found = figure.querySelector("[data-echarts-ready]");
      expect(found).not.toBeNull();
      return found as Element;
    }, PAINTED);
    const subtitle = screen.getByText("US dollars");
    expect(figure).toContainElement(subtitle);
    expect(subtitle.compareDocumentPosition(host)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
  });

  it("keeps the title over the loading face", () => {
    renderTitled(FakeDuckDb.pending());

    const figure = screen.getByRole("figure", { name: "Revenue by region" });
    expect(figure).toContainElement(screen.getByRole("status"));
  });

  it("keeps the title over the error face", async () => {
    renderTitled(FakeDuckDb.failing("boom"));

    const figure = screen.getByRole("figure", { name: "Revenue by region" });
    expect(figure).toContainElement(await screen.findByRole("alert"));
  });

  it("keeps the title over an unknown data name", () => {
    renderTitled(new FakeDuckDb(), "missing");

    const figure = screen.getByRole("figure", { name: "Revenue by region" });
    expect(figure).toContainElement(screen.getByRole("alert"));
  });

  it("keeps the title over the empty face", async () => {
    renderTitled(FakeDuckDb.withRows([]));

    const figure = screen.getByRole("figure", { name: "Revenue by region" });
    expect(figure).toContainElement(await screen.findByText("0 rows"));
  });

  it("keeps the title outside the busy region, so a re-query never dims it", async () => {
    renderTitled(FakeDuckDb.withRows(REGIONAL_ROWS));

    const busyRegion = await waitFor(() => {
      const host = document.querySelector("[data-echarts-ready]");
      expect(host).not.toBeNull();
      return host?.parentElement;
    }, PAINTED);
    expect(busyRegion).not.toContainElement(
      screen.getByText("Revenue by region"),
    );
  });

  it("renders no figure for an untitled chart", async () => {
    renderWithRegistry(
      <BarChart data="orders" x="region" y="revenue" renderer="svg" />,
      { db: FakeDuckDb.withRows(REGIONAL_ROWS), blocks: [ORDERS_REGIONAL] },
    );

    await waitFor(
      () =>
        expect(document.querySelector("[data-echarts-ready]")).not.toBeNull(),
      PAINTED,
    );
    expect(screen.queryByRole("figure")).toBeNull();
  });
});

/**
 * A bound chart whose below-plot slot echoes the projected model, so the
 * test reads both halves of the contract: the slot sees the drawn model and
 * only renders while a plot is drawn.
 */
function renderWithBelowPlot(db: FakeDuckDb, data = "orders"): void {
  renderWithRegistry(
    <BoundChart
      data={data}
      renderer="svg"
      model={(rows) => rows.length}
      option={(): ChartOption => ({ series: [] })}
      belowPlot={(count) => <p>Bridged {count} rows</p>}
    />,
    { db, blocks: [ORDERS_REGIONAL] },
  );
}

describe("<BoundChart> below-plot slot", () => {
  it("hangs the slot under the plot, fed the projected model", async () => {
    renderWithBelowPlot(FakeDuckDb.withRows(REGIONAL_ROWS));

    const slot = await screen.findByText(
      `Bridged ${REGIONAL_ROWS.length} rows`,
    );
    const host = await waitFor(() => {
      const found = document.querySelector("[data-echarts-theme]");
      expect(found).not.toBeNull();
      return found as Element;
    }, PAINTED);
    // The host precedes the slot: a key row reads under its plot.
    expect(host.compareDocumentPosition(slot)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
  });

  it("draws no slot while no plot is drawn", async () => {
    const faces: readonly {
      readonly face: string;
      readonly render: () => void;
      readonly awaitFace: () => Promise<unknown>;
    }[] = [
      {
        face: "loading",
        render: () => renderWithBelowPlot(FakeDuckDb.pending()),
        awaitFace: () => screen.findByRole("status"),
      },
      {
        face: "error",
        render: () => renderWithBelowPlot(FakeDuckDb.failing("boom")),
        awaitFace: () => screen.findByRole("alert"),
      },
      {
        face: "unknown name",
        render: () => renderWithBelowPlot(new FakeDuckDb(), "missing"),
        awaitFace: () => screen.findByRole("alert"),
      },
      {
        face: "empty",
        render: () => renderWithBelowPlot(FakeDuckDb.withRows([])),
        awaitFace: () => screen.findByText("0 rows"),
      },
    ];
    for (const { face, render, awaitFace } of faces) {
      render();
      // Await the face itself before judging the slot absent.
      await awaitFace();
      expect(
        screen.queryByText(/^Bridged /),
        `the ${face} face draws no key row`,
      ).toBeNull();
      cleanup();
    }
  });
});

describe("BoundChart reference marks", () => {
  const BLOCK = { name: "q", sql: "select 1 as n" };

  /** The chart over one row, with the reference marks or misuse under test. */
  function renderWithReferences(
    references: React.ComponentProps<typeof BoundChart>["references"],
  ): void {
    renderWithRegistry(
      <BoundChart<string>
        data="q"
        references={references}
        model={() => "model"}
        option={() => ({})}
      />,
      { db: FakeDuckDb.withRows([{ n: 1 }]), blocks: [BLOCK] },
    );
  }

  it("renders an authored carrier mistake in the chart's alert face", async () => {
    renderWithReferences(new Error("only accepts <ReferenceLine> children"));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("only accepts <ReferenceLine> children");
  });

  it("names a source fence that the page does not declare", async () => {
    renderWithReferences([{ kind: "line", source: "nowhere", y: "target" }]);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      'data="nowhere": no sql fence on this page declares this name',
    );
  });

  it("hands the resolved marks to the option builder", async () => {
    const seen: (readonly string[] | undefined)[] = [];
    renderWithRegistry(
      <BoundChart<string>
        data="q"
        references={[{ kind: "line", y: 5 }]}
        model={() => "model"}
        option={(_model, _domain, references) => {
          seen.push(references?.map((spec) => spec.kind));
          return {};
        }}
      />,
      { db: FakeDuckDb.withRows([{ n: 1 }]), blocks: [BLOCK] },
    );

    await screen.findByText("0 rows").catch(() => undefined);
    expect(seen.at(-1)).toEqual(["line"]);
  });
});
