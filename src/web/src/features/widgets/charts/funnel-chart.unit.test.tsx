import { act, cleanup, screen, waitFor } from "@testing-library/react";
import { describe, expect, expectTypeOf, it } from "vitest";
import { FakeFilterUrlPort } from "../../filters/fake-url-port";
import { renderWithRegistry } from "../value/registry-harness";
import {
  CHANNEL_MIX,
  CHECKOUT_STAGES,
  ChannelRows,
  STAGE_ROWS,
  dbChannels,
} from "./category-share-chart.fixture";
import { FunnelChart } from "./funnel-chart";
import {
  OPTS,
  appliedOption,
  dbWith,
  legendToggle,
  readyHost,
} from "./series-chart.fixture";
import type { FunnelChartProps } from "./types";

interface FunnelSeries {
  readonly type?: string;
  readonly name?: string;
  readonly sort?: string;
  readonly data?: readonly {
    readonly name?: string;
    readonly value?: number;
  }[];
}

interface FunnelOptionProbe {
  readonly series?: readonly FunnelSeries[];
  readonly legend?: readonly {
    readonly selected?: Readonly<Record<string, boolean>>;
  }[];
}

/** The checkout fence's stages, in the query's order. */
const STAGES: readonly (readonly [string | undefined, number | undefined])[] = [
  ["Visited", 1000],
  ["Added to cart", 420],
  ["Paid", 180],
];

function noChart(): void {
  expect(document.querySelector("[data-echarts-theme]")).toBeNull();
}

describe("<FunnelChart>", () => {
  it("draws the named query's rows as one funnel in their own order", async () => {
    renderWithRegistry(
      <FunnelChart
        data="checkout_stages"
        category="stage"
        value="sessions"
        renderer="svg"
      />,
      { db: dbWith(STAGE_ROWS), blocks: [CHECKOUT_STAGES] },
    );

    const host = await readyHost(document, 15000);
    await waitFor(() =>
      expect(host).toHaveAttribute(
        "aria-label",
        "funnel chart of sessions by stage",
      ),
    );
    const option = await appliedOption<FunnelOptionProbe>(document, 15000);
    expect(option.series?.[0]?.type).toBe("funnel");
    // `sort: "none"` keeps the fence's `order by` as the stage sequence.
    expect(option.series?.[0]?.sort).toBe("none");
    expect(
      option.series?.[0]?.data?.map((stage) => [stage.name, stage.value]),
    ).toEqual(STAGES);
    // The names sit inside the stages, so a funnel ships no legend by default.
    expect(option.legend ?? []).toEqual([]);
  });

  it("shows the opt-in legend and publishes its categories", async () => {
    renderWithRegistry(
      <>
        <FunnelChart
          data="channel_mix"
          category="channel"
          value="orders"
          legend={true}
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
    const host = await readyHost(document, 15000);
    const consumer = screen.getByTestId("channel-rows");
    await waitFor(() => expect(consumer).toHaveTextContent("3"));
    expect(
      (await appliedOption<FunnelOptionProbe>(document, 15000)).legend,
    ).toHaveLength(1);

    act(() => legendToggle(host, "Partner"));

    await waitFor(() => expect(consumer).toHaveTextContent("2"));
    act(() => legendToggle(host, "Partner"));
    await waitFor(() => expect(consumer).toHaveTextContent("3"));
  });

  it("shows the empty face when the query returns no rows", async () => {
    renderWithRegistry(
      <FunnelChart data="checkout_stages" category="stage" value="sessions" />,
      { db: dbWith([]), blocks: [CHECKOUT_STAGES] },
    );
    expect(await screen.findByText("0 rows")).toBeInTheDocument();
    noChart();
  });

  it("shows the empty face when every measure is dropped", async () => {
    renderWithRegistry(
      <FunnelChart data="checkout_stages" category="stage" value="sessions" />,
      {
        db: dbWith([
          { stage: null, sessions: 1000 },
          { stage: "Added to cart", sessions: "x" },
        ]),
        blocks: [CHECKOUT_STAGES],
      },
    );
    expect(await screen.findByText("0 rows")).toBeInTheDocument();
    noChart();
  });

  it("alerts on each bound-column miss — category or value", async () => {
    const binds = { category: "stage", value: "sessions" };
    for (const prop of Object.keys(binds)) {
      renderWithRegistry(
        <FunnelChart
          data="checkout_stages"
          {...binds}
          {...{ [prop]: "nope" }}
        />,
        { db: dbWith(STAGE_ROWS), blocks: [CHECKOUT_STAGES] },
      );
      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent('"nope"');
      expect(alert).toHaveTextContent("stage");
      cleanup();
    }
  });

  it("takes no innerRadius — a funnel has no hole", () => {
    expectTypeOf<FunnelChartProps>().not.toHaveProperty("innerRadius");
  });
});
