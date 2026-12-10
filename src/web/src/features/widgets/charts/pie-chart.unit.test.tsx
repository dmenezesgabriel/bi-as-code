import { act, cleanup, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { FakeDuckDb } from "../../data/fake-duckdb";
import { FakeFilterUrlPort } from "../../filters/fake-url-port";
import { renderWithRegistry } from "../value/registry-harness";
import {
  CHANNEL_MIX,
  CHANNEL_ROWS,
  ChannelRows,
  dbChannels,
} from "./category-share-chart.fixture";
import { PieChart } from "./pie-chart";
import {
  OPTS,
  appliedOption,
  dbWith,
  expectPendingPulse,
  legendToggle,
  readyHost,
} from "./series-chart.fixture";
import type { EChartHostElement } from "./types";

interface PieSeries {
  readonly type?: string;
  readonly name?: string;
  readonly radius?: readonly unknown[];
  readonly label?: { readonly show?: boolean; readonly position?: string };
  readonly data?: readonly {
    readonly name?: string;
    readonly value?: number;
  }[];
}

interface PieOptionProbe {
  readonly series?: readonly PieSeries[];
  readonly legend?: readonly {
    readonly selected?: Readonly<Record<string, boolean>>;
  }[];
  readonly tooltip?: readonly { readonly trigger?: string }[];
}

/** The channel-mix fence's rows, drawn as named slices. */
const SLICES: readonly (readonly [string | undefined, number | undefined])[] = [
  ["Direct", 163],
  ["Marketplace", 113],
  ["Partner", 79],
];

function noChart(): void {
  expect(document.querySelector("[data-echarts-theme]")).toBeNull();
}

/** The mounted host, awaited on the first finished paint. */
async function chartHost(): Promise<EChartHostElement> {
  return readyHost(document, 15000);
}

describe("<PieChart>", () => {
  it("draws the named query's rows as one pie series", async () => {
    renderWithRegistry(
      <PieChart
        data="channel_mix"
        category="channel"
        value="orders"
        renderer="svg"
      />,
      { db: dbWith(CHANNEL_ROWS), blocks: [CHANNEL_MIX] },
    );

    const host = await chartHost();
    await waitFor(() =>
      expect(host).toHaveAttribute(
        "aria-label",
        "pie chart of orders by channel",
      ),
    );
    const option = await appliedOption<PieOptionProbe>(document, 15000);
    expect(option.series?.[0]?.type).toBe("pie");
    expect(option.series?.[0]?.radius).toEqual([0, "70%"]);
    expect(
      option.series?.[0]?.data?.map((slice) => [slice.name, slice.value]),
    ).toEqual(SLICES);
    // The names live in the legend by default, so a toggle is discoverable.
    expect(option.legend).toHaveLength(1);
    expect(option.tooltip?.[0]?.trigger).toBe("item");
  });

  it("draws a donut when innerRadius is set", async () => {
    renderWithRegistry(
      <PieChart
        data="channel_mix"
        category="channel"
        value="orders"
        innerRadius={55}
        renderer="svg"
      />,
      { db: dbWith(CHANNEL_ROWS), blocks: [CHANNEL_MIX] },
    );

    const host = await chartHost();
    await waitFor(() =>
      expect(host).toHaveAttribute(
        "aria-label",
        "donut chart of orders by channel",
      ),
    );
    const option = await appliedOption<PieOptionProbe>(document, 15000);
    expect(option.series?.[0]?.radius).toEqual([55, "70%"]);
  });

  it("labels the ring outside when legend={false}", async () => {
    renderWithRegistry(
      <PieChart
        data="channel_mix"
        category="channel"
        value="orders"
        legend={false}
        renderer="svg"
      />,
      { db: dbWith(CHANNEL_ROWS), blocks: [CHANNEL_MIX] },
    );

    const option = await appliedOption<PieOptionProbe>(document, 15000);
    expect(option.legend ?? []).toEqual([]);
    expect(option.series?.[0]?.label).toMatchObject({
      show: true,
      position: "outside",
    });
  });

  it("publishes the enabled categories on a legend toggle, hiding natively", async () => {
    renderWithRegistry(
      <>
        <PieChart
          data="channel_mix"
          category="channel"
          value="orders"
          filters="channel"
          select="crossfilter"
          renderer="svg"
        />
        <ChannelRows />
      </>,
      {
        db: dbChannels(),
        blocks: [CHANNEL_MIX, OPTS],
        port: new FakeFilterUrlPort(""),
      },
    );
    const host = await chartHost();
    const consumer = screen.getByTestId("channel-rows");
    await waitFor(() => expect(consumer).toHaveTextContent("3"));

    act(() => legendToggle(host, "Marketplace"));

    // `channel IN ('Direct', 'Partner')` narrows the consumer; the
    // publisher's own clause skips it — every slice and the disabled
    // legend entry hold.
    await waitFor(() => expect(consumer).toHaveTextContent("2"));
    const option = await appliedOption<PieOptionProbe>(document, 15000);
    expect(option.series?.[0]?.data).toHaveLength(3);
    expect(option.legend?.[0]?.selected?.Marketplace).toBe(false);

    act(() => legendToggle(host, "Marketplace"));
    await waitFor(() => expect(consumer).toHaveTextContent("3"));
    expect(
      (await appliedOption<PieOptionProbe>(document, 15000)).legend?.[0]
        ?.selected?.Marketplace,
    ).toBe(true);
  });

  it("shows the empty face when the query returns no rows", async () => {
    renderWithRegistry(
      <PieChart data="channel_mix" category="channel" value="orders" />,
      { db: dbWith([]), blocks: [CHANNEL_MIX] },
    );
    expect(await screen.findByText("0 rows")).toBeInTheDocument();
    noChart();
  });

  it("shows the empty face when every measure is dropped", async () => {
    renderWithRegistry(
      <PieChart data="channel_mix" category="channel" value="orders" />,
      {
        db: dbWith([
          { channel: "Direct", orders: "x" },
          { channel: "Marketplace", orders: -113 },
        ]),
        blocks: [CHANNEL_MIX],
      },
    );
    expect(await screen.findByText("0 rows")).toBeInTheDocument();
    noChart();
  });

  it("alerts on each bound-column miss — category or value", async () => {
    const binds = { category: "channel", value: "orders" };
    for (const prop of Object.keys(binds)) {
      renderWithRegistry(
        <PieChart data="channel_mix" {...binds} {...{ [prop]: "nope" }} />,
        { db: dbWith(CHANNEL_ROWS), blocks: [CHANNEL_MIX] },
      );
      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent('"nope"');
      expect(alert).toHaveTextContent("channel");
      cleanup();
    }
  });

  it("alerts when data names no registered fence", async () => {
    renderWithRegistry(
      <PieChart data="ghost" category="channel" value="orders" />,
      { db: dbWith(CHANNEL_ROWS), blocks: [CHANNEL_MIX] },
    );
    expect(await screen.findByRole("alert")).toHaveTextContent("ghost");
  });

  it("alerts on an unknown fmt code", async () => {
    renderWithRegistry(
      <PieChart
        data="channel_mix"
        category="channel"
        value="orders"
        valueFmt="bogus"
      />,
      { db: dbWith(CHANNEL_ROWS), blocks: [CHANNEL_MIX] },
    );
    expect(await screen.findByRole("alert")).toHaveTextContent('fmt="bogus"');
  });

  it("surfaces a query failure as a named alert", async () => {
    renderWithRegistry(
      <PieChart data="channel_mix" category="channel" value="orders" />,
      {
        db: FakeDuckDb.failing("Catalog Error: Table channels does not exist"),
        blocks: [CHANNEL_MIX],
      },
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Table channels does not exist",
    );
    noChart();
  });

  it("shows the loading pulse at chart height while the query is in flight", async () => {
    await expectPendingPulse(
      <PieChart data="orders" category="region" value="revenue" height={180} />,
      180,
    );
  });
});
