import { cleanup, screen } from "@testing-library/react";
import { createElement, type ComponentType } from "react";
import { expect } from "vitest";
import type { Row } from "../../data/types";
import { renderWithRegistry } from "../value/registry-harness";
import { dbWith } from "./series-chart.fixture";
import {
  SESSION_FLOW,
  SESSION_FLOW_ROWS,
} from "./treemap-sankey-chart.fixture";

/**
 * Proves every bound column reaches the chart's error face when the fence
 * does not return it: each column in turn is named `nope` and the alert must
 * carry that value and the columns the query does return. The treemap's
 * category/value/group and the sankey's source/target/value share the
 * projection's assertion, so they share its proof.
 *
 * @example
 * await expectColumnsMissed(Treemap, base, ["category", "value", "group"]);
 */
export async function expectColumnsMissed<P extends object>(
  Chart: ComponentType<P>,
  base: P,
  columns: readonly (keyof P)[],
): Promise<void> {
  for (const column of columns) {
    renderWithRegistry(
      createElement(Chart, { ...base, [column]: "nope" } as P),
      { db: dbWith(SESSION_FLOW_ROWS), blocks: [SESSION_FLOW] },
    );
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent('"nope"');
    expect(alert).toHaveTextContent("channel");
    cleanup();
  }
}

/**
 * Proves a chart shows the empty face for a result that carries nothing to
 * draw — no rows at all, or rows whose every measure is dropped — and paints
 * no chart behind it.
 *
 * @example
 * await expectEmptyResult(SankeyChart, FLOW_PROPS, DROPPED_FLOW_ROWS);
 */
export async function expectEmptyResult<P extends object>(
  Chart: ComponentType<P>,
  props: P,
  rows: readonly Row[],
): Promise<void> {
  renderWithRegistry(createElement(Chart, props), {
    db: dbWith([...rows]),
    blocks: [SESSION_FLOW],
  });
  expect(await screen.findByText("0 rows")).toBeInTheDocument();
  expect(document.querySelector("[data-echarts-theme]")).toBeNull();
}
