import type { ComponentType } from "react";
import { act, cleanup, screen, waitFor } from "@testing-library/react";
import { describe, expect, expectTypeOf, it } from "vitest";
import { FakeDuckDb } from "../../data/fake-duckdb";
import { FakeFilterUrlPort } from "../../filters/fake-url-port";
import { renderWithRegistry } from "../value/registry-harness";
import { ChannelRows } from "./category-share-chart.fixture";
import {
  dbRadial,
  RADIAL_STAGE_ROWS,
  RADIAL_STAGES,
} from "./radial-chart.fixture";
import {
  expectAlertNaming,
  expectNoRowsFace,
} from "./series-chart-plays.fixture";
import {
  OPTS,
  appliedOption,
  dbWith,
  legendToggle,
  readyHost,
} from "./series-chart.fixture";
import type { RadialChartProps } from "./types";

/** The applied-option fields the shared faces read from either chart. */
interface RadialOptionFaces {
  readonly legend?: readonly {
    readonly selected?: Readonly<Record<string, boolean>>;
  }[];
}

/** The first legend's selected map, whichever drawing the option holds. */
function legendOf(
  option: object,
): NonNullable<RadialOptionFaces["legend"]>[number] | undefined {
  return (option as RadialOptionFaces).legend?.[0];
}

/**
 * Waits for the chart's first paint and returns its host, asserting the aria
 * description its kind names — the one assertion every radial chart's
 * "draws" test opens with.
 *
 * @example
 * const host = await readyRadialChart(document, "radar chart of sessions by stage");
 */
export async function readyRadialChart(
  root: ParentNode,
  label: string,
): Promise<HTMLElement> {
  const host = await readyHost(root, 15000);
  await waitFor(() => expect(host).toHaveAttribute("aria-label", label));
  return host;
}

/**
 * The behaviour `<RadarChart>` and `<PolarChart>` share through
 * `RadialChartFrame`: the error faces, the empty face, the legend's
 * cross-filter publish and the palette's name ownership. Each chart's own
 * test file keeps the assertion that reads its distinctive drawing — the
 * radar's polygons, the polar's bars — and calls this suite for the rest.
 *
 * @example
 * describeRadialChartFaces({ name: "<PolarChart>", Chart: PolarChart, … });
 */
export function describeRadialChartFaces<
  P extends RadialChartProps,
  O extends object,
>({
  name,
  Chart,
  props,
  splitProps,
  names,
  colour,
}: {
  /** The `describe` label. */
  readonly name: string;
  /** The chart component under test. */
  readonly Chart: ComponentType<P>;
  /** The bindings without `series`. */
  readonly props: P;
  /** The bindings with `series="channel"`. */
  readonly splitProps: P;
  /** Every drawn name, in the order the chart draws them. */
  readonly names: (option: O) => readonly (string | undefined)[];
  /** One name's paint, from the applied option. */
  readonly colour: (option: O, name: string) => string | undefined;
}): void {
  describe(name, () => {
    it("alerts on each bound-column miss — category, value or series", async () => {
      for (const column of ["category", "value", "series"] as const) {
        renderWithRegistry(
          <Chart {...splitProps} {...{ [column]: "nope" }} />,
          { db: dbWith(RADIAL_STAGE_ROWS), blocks: [RADIAL_STAGES] },
        );
        await expectAlertNaming(screen, '"nope"', "channel");
        cleanup();
      }
    });

    it("shows the empty face when the query returns no rows", async () => {
      renderWithRegistry(<Chart {...props} />, {
        db: dbWith([]),
        blocks: [RADIAL_STAGES],
      });
      await expectNoRowsFace(screen);
      expect(document.querySelector("[data-echarts-theme]")).toBeNull();
    });

    it("alerts on an unknown fmt code", async () => {
      renderWithRegistry(<Chart {...props} valueFmt="bogus" />, {
        db: dbWith(RADIAL_STAGE_ROWS),
        blocks: [RADIAL_STAGES],
      });
      await expectAlertNaming(screen, 'fmt="bogus"');
    });

    it("publishes the enabled channels on a legend toggle, hiding natively", async () => {
      renderWithRegistry(
        <>
          <Chart
            {...splitProps}
            filters="channel"
            select="crossfilter"
            renderer="svg"
          />
          <ChannelRows />
        </>,
        {
          db: dbRadial(),
          blocks: [RADIAL_STAGES, OPTS],
          port: new FakeFilterUrlPort(""),
        },
      );
      const host = await readyHost(document, 15000);
      const consumer = screen.getByTestId("channel-rows");
      await waitFor(() => expect(consumer).toHaveTextContent("3"));

      act(() => legendToggle(host, "Marketplace"));

      // `channel IN ('Direct', 'Partner')` narrows the consumer; the
      // publisher's own clause skips it — every drawn name and the disabled
      // legend entry hold.
      await waitFor(() => expect(consumer).toHaveTextContent("2"));
      const option = await appliedOption<O>(document, 15000);
      expect(names(option)).toEqual(["Direct", "Marketplace", "Partner"]);
      expect(legendOf(option)?.selected?.Marketplace).toBe(false);

      act(() => legendToggle(host, "Marketplace"));
      await waitFor(() => expect(consumer).toHaveTextContent("3"));
      expect(
        legendOf(await appliedOption<O>(document, 15000))?.selected
          ?.Marketplace,
      ).toBe(true);
    });

    it("keeps a channel's colour when a filter narrows the rows", async () => {
      renderWithRegistry(<Chart {...splitProps} renderer="svg" />, {
        db: dbWith(RADIAL_STAGE_ROWS),
        blocks: [RADIAL_STAGES],
      });
      const whole = await appliedOption<O>(document, 15000);
      const marketplaceColour = colour(whole, "Marketplace");
      expect(marketplaceColour).toBeDefined();
      cleanup();

      const filtered = FakeDuckDb.withRowsWhen(RADIAL_STAGE_ROWS, (sql) =>
        sql.includes('where "channel" = ?')
          ? RADIAL_STAGE_ROWS.filter((row) => row.channel === "Marketplace")
          : null,
      );
      renderWithRegistry(
        <Chart {...splitProps} filters="channel" renderer="svg" />,
        {
          db: filtered,
          blocks: [RADIAL_STAGES],
          url: "?channel=Marketplace",
        },
      );
      const narrowed = await appliedOption<O>(document, 15000);
      expect(names(narrowed)).toEqual(["Marketplace"]);
      // The domain model — the fence's unfiltered rows — keeps the name on
      // the slot it owns, rather than repainting it as the first series.
      expect(colour(narrowed, "Marketplace")).toBe(marketplaceColour);
    });

    it("takes select for the legend only", () => {
      expectTypeOf<RadialChartProps>().toHaveProperty("select");
    });
  });
}
