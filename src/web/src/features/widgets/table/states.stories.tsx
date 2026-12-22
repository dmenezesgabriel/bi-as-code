import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import { DataTable } from "./data-table";
import { TableEmpty, TableError, TableLoading } from "./states";
import { expectErrorAlert, expectZeroRows } from "../state-plays.fixture";

const meta: Meta = {
  title: "Widgets/TableStates",
};

export default meta;

type Story = StoryObj<typeof meta>;

/** Skeleton pulse while a query is in flight — the header slot carries the
 * visible status, then one row slot per page. */
export const Loading: Story = {
  render: () => <TableLoading />,
  play: async ({ canvas, canvasElement }) => {
    const status = await canvas.findByRole("status", {
      name: "Loading query result",
    });
    await expect(status).toHaveAttribute("aria-busy", "true");
    await expect(canvas.getByText("Loading…")).toBeVisible();
    await expect(
      canvasElement.querySelectorAll("[data-skeleton-row]"),
    ).toHaveLength(10);
  },
};

/** The skeleton reserves the height the loaded table claims: header slot,
 * ten rows and the footer line, measured side by side. */
export const ReservesLoadedHeight: Story = {
  render: () => {
    const rows = Array.from({ length: 12 }, (_, i) => ({
      k: i,
      n: 100 - i,
    }));
    return (
      <div className="flex items-start gap-6 p-4">
        <div data-testid="loading">
          <TableLoading rows={10} />
        </div>
        <div data-testid="loaded">
          <DataTable rows={rows} downloadName="slow" />
        </div>
      </div>
    );
  },
  play: async ({ canvasElement }) => {
    const loading = canvasElement.querySelector<HTMLElement>(
      "[data-testid=loading]",
    );
    const loaded = canvasElement.querySelector<HTMLElement>(
      "[data-testid=loaded]",
    );
    if (!loading || !loaded) throw new Error("table faces missing");
    const heights = [loading, loaded].map(
      (element) => element.getBoundingClientRect().height,
    );
    await expect(Math.abs((heights[0] ?? 0) - (heights[1] ?? 0))).toBeLessThan(
      1.1,
    );
  },
};

/** An inline failure naming the query — a bad `data` ref or a query error
 * must not take down the page around it. */
export const QueryError: Story = {
  render: () => (
    <TableError
      name="weekly_trend"
      message="Catalog Error: Table orders does not exist"
    />
  ),
  play: expectErrorAlert("weekly_trend", "does not exist"),
};

/** A failure with no query to name: the console's, where the statement that
 * failed is already in the editor above the error. */
export const UnnamedError: Story = {
  render: () => (
    <TableError
      message={
        'Refusing to run SQL: expected a single read-only SELECT or WITH statement, got "delete from orders"'
      }
    />
  ),
  play: async ({ canvas }) => {
    const alert = await canvas.findByRole("alert");
    await expect(alert).toHaveTextContent("Refusing to run SQL");
    await expect(alert.querySelector("code")).toBeNull();
  },
};

/** A successful query that returned no rows. */
export const Empty: Story = {
  render: () => <TableEmpty />,
  play: expectZeroRows,
};
