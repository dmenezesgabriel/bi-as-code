import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";
import type { Row } from "../../data/types";
import { PrintModeProvider } from "../../chrome/print-mode";
import { DataTable } from "./data-table";
import { saveCsv } from "./save-csv";
import { resolveTableColumns } from "./table-columns";
import { toCsv } from "./table-csv";

vi.mock("./save-csv", () => ({ saveCsv: vi.fn() }));

const ROWS: Row[] = Array.from({ length: 39 }, (_, i) => ({
  week: `w${i + 1}`,
  orders: 100 - i,
}));

const visibleWeeks = () =>
  screen
    .getAllByRole("row")
    .slice(1)
    .map((tr) => (tr as HTMLTableRowElement).cells[0]?.textContent);

const header = (name: string) => screen.getByRole("columnheader", { name });

describe("DataTable", () => {
  it("renders one columnheader per key of the first row", () => {
    render(
      <DataTable
        downloadName="orders"
        rows={[{ region: "West", orders: 140 }]}
      />,
    );

    expect(
      screen.getAllByRole("columnheader").map((th) => th.textContent),
    ).toEqual(["Region", "Orders"]);
  });

  it("renders the empty state when there are no rows", () => {
    render(<DataTable downloadName="orders" rows={[]} />);

    expect(screen.getByText("0 rows")).toBeInTheDocument();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("shows pageSize rows and a pager when the result overflows", () => {
    render(<DataTable downloadName="orders" rows={ROWS} pageSize={10} />);

    expect(screen.getAllByRole("row")).toHaveLength(11);
    expect(screen.getByText("Page 1 of 4 · 39 rows")).toBeInTheDocument();
  });

  it("hides the pager when the result fits one page", () => {
    render(
      <DataTable downloadName="orders" rows={ROWS.slice(0, 3)} pageSize={10} />,
    );

    expect(screen.queryByText(/Page \d+ of \d+/)).toBeNull();
  });

  it("navigates first/previous/next/last and disables at the bounds", () => {
    render(<DataTable downloadName="orders" rows={ROWS} pageSize={10} />);
    const first = screen.getByRole("button", { name: "First page" });
    const prev = screen.getByRole("button", { name: "Previous page" });
    const next = screen.getByRole("button", { name: "Next page" });
    const last = screen.getByRole("button", { name: "Last page" });

    expect(first).toBeDisabled();
    expect(prev).toBeDisabled();

    fireEvent.click(next);
    expect(screen.getByText("Page 2 of 4 · 39 rows")).toBeInTheDocument();
    expect(visibleWeeks()[0]).toBe("w11");
    expect(prev).not.toBeDisabled();

    fireEvent.click(last);
    expect(screen.getByText("Page 4 of 4 · 39 rows")).toBeInTheDocument();
    expect(visibleWeeks()).toHaveLength(9);
    expect(next).toBeDisabled();
    expect(last).toBeDisabled();

    fireEvent.click(prev);
    expect(screen.getByText("Page 3 of 4 · 39 rows")).toBeInTheDocument();

    fireEvent.click(first);
    expect(screen.getByText("Page 1 of 4 · 39 rows")).toBeInTheDocument();
  });

  it("cycles a header click none → desc → asc → none and tracks aria-sort", () => {
    const unsorted = [
      { week: "w1", orders: 5 },
      { week: "w2", orders: 9 },
      { week: "w3", orders: 1 },
    ];
    render(<DataTable downloadName="orders" rows={unsorted} pageSize={10} />);
    const orders = header("Orders");
    const button = screen.getByRole("button", { name: "Orders" });

    expect(orders).toHaveAttribute("aria-sort", "none");

    fireEvent.click(button);
    expect(orders).toHaveAttribute("aria-sort", "descending");
    expect(visibleWeeks()).toEqual(["w2", "w1", "w3"]);

    fireEvent.click(button);
    expect(orders).toHaveAttribute("aria-sort", "ascending");
    expect(visibleWeeks()).toEqual(["w3", "w1", "w2"]);

    fireEvent.click(button);
    expect(orders).toHaveAttribute("aria-sort", "none");
    expect(visibleWeeks()).toEqual(["w1", "w2", "w3"]);
  });

  it("moves the sort to a newly clicked column, restarting at desc", () => {
    render(
      <DataTable downloadName="orders" rows={ROWS.slice(0, 3)} pageSize={10} />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Orders" }));
    fireEvent.click(screen.getByRole("button", { name: "Week" }));

    expect(header("Orders")).toHaveAttribute("aria-sort", "none");
    expect(header("Week")).toHaveAttribute("aria-sort", "descending");
    expect(visibleWeeks()).toEqual(["w3", "w2", "w1"]);
  });

  it("returns to page 1 when the sort changes", () => {
    render(<DataTable downloadName="orders" rows={ROWS} pageSize={10} />);
    fireEvent.click(screen.getByRole("button", { name: "Last page" }));
    expect(screen.getByText("Page 4 of 4 · 39 rows")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Orders" }));

    expect(screen.getByText("Page 1 of 4 · 39 rows")).toBeInTheDocument();
  });

  it("clamps the page when rows shrink under the current page", () => {
    const { rerender } = render(
      <DataTable downloadName="orders" rows={ROWS} pageSize={10} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Last page" }));

    rerender(
      <DataTable
        downloadName="orders"
        rows={ROWS.slice(0, 11)}
        pageSize={10}
      />,
    );

    expect(screen.getByText("Page 2 of 2 · 11 rows")).toBeInTheDocument();
    expect(visibleWeeks()[0]).toBe("w11");
  });

  it("aligns a numeric column's header and every cell right, null cells included", () => {
    render(
      <DataTable
        downloadName="orders"
        rows={[
          { label: "x", n: null, big: 5n },
          { label: "y", n: 5, big: 6n },
        ]}
      />,
    );

    const [label, n, big] = screen.getAllByRole("columnheader");
    expect(label).toHaveClass("text-left");
    expect(n).toHaveClass("text-right");
    expect(big).toHaveClass("text-right");
    for (const tr of screen.getAllByRole("row").slice(1)) {
      const [text, ...figures] = (tr as HTMLTableRowElement).cells;
      expect(text).toHaveClass("text-left");
      for (const td of figures) expect(td).toHaveClass("text-right");
    }
  });

  it("keeps data cell values whole so a narrow table scrolls instead of splitting tokens", () => {
    render(
      <DataTable
        downloadName="orders"
        rows={[{ order_id: "SO-1005", ordered_at: "2026-10-09" }]}
      />,
    );

    for (const td of screen.getAllByRole("cell")) {
      expect(td).toHaveClass("whitespace-nowrap");
    }
  });

  it("leads a right-aligned header with its sort glyph and trails a left one", () => {
    render(
      <DataTable
        downloadName="orders"
        rows={[{ region: "West", orders: 140 }]}
      />,
    );

    const region = screen.getByRole("button", { name: "Region" });
    const orders = screen.getByRole("button", { name: "Orders" });
    expect(region.lastElementChild?.tagName).toBe("svg");
    expect(orders).toHaveClass("flex-row-reverse", "text-right");
    expect(region).toHaveClass("text-left");
    expect(region).not.toHaveClass("flex-row-reverse");
  });

  it("sets its figures in tabular numerals so digits line up by column", () => {
    render(
      <DataTable
        downloadName="orders"
        rows={[{ region: "West", orders: 140 }]}
      />,
    );

    expect(screen.getByRole("table").className.split(" ")).toContain(
      "tabular-nums",
    );
  });

  it("renders numbers num0 and nulls empty by default", () => {
    render(
      <DataTable
        downloadName="orders"
        rows={[{ region: "West", revenue: 6100, gap: null }]}
      />,
    );

    const cells = screen.getAllByRole("cell").map((td) => td.textContent);
    expect(cells).toEqual(["West", "6,100", ""]);
  });

  it("shows the given columns in their order, titles and formats", () => {
    const rows = [{ region: "West", revenue: 6100, share: 0.394 }];
    const columns = resolveTableColumns(rows, [
      { id: "share", fmt: "pct1", title: "Share" },
      { id: "region" },
    ]);
    render(<DataTable downloadName="orders" rows={rows} columns={columns} />);

    const headers = screen.getAllByRole("columnheader");
    expect(headers.map((th) => th.textContent)).toEqual(["Share", "Region"]);
    const cells = screen.getAllByRole("cell").map((td) => td.textContent);
    expect(cells).toEqual(["39.4%", "West"]);
  });

  it("sorts a titled column by its raw values, not its text", () => {
    const rows = [
      { week: "w1", revenue: 900 },
      { week: "w2", revenue: 12000 },
      { week: "w3", revenue: 4500 },
    ];
    const columns = resolveTableColumns(rows, [
      { id: "week" },
      { id: "revenue", fmt: "usd", title: "Revenue" },
    ]);
    render(<DataTable downloadName="orders" rows={rows} columns={columns} />);

    fireEvent.click(screen.getByRole("button", { name: "Revenue" }));

    expect(header("Revenue")).toHaveAttribute("aria-sort", "descending");
    expect(visibleWeeks()).toEqual(["w2", "w3", "w1"]);
  });
});

describe("DataTable download", () => {
  const download = () => screen.getByRole("button", { name: "Download CSV" });

  beforeEach(() => {
    vi.mocked(saveCsv).mockClear();
    window.localStorage.clear();
  });

  it("offers one button, named for assistive tech, on a paged table", () => {
    render(<DataTable downloadName="orders" rows={ROWS} pageSize={10} />);

    expect(
      screen.getAllByRole("button", { name: "Download CSV" }),
    ).toHaveLength(1);
    expect(download()).toHaveAttribute("title", "Download CSV");
  });

  it("offers the button on a single page, where there is no pager", () => {
    render(<DataTable downloadName="orders" rows={ROWS.slice(0, 3)} />);

    expect(screen.queryByText(/Page \d+ of \d+/)).toBeNull();
    expect(download()).toBeInTheDocument();
  });

  it("offers no button on an empty table", () => {
    render(<DataTable downloadName="orders" rows={[]} />);

    expect(screen.queryByRole("button", { name: "Download CSV" })).toBeNull();
  });

  it("saves every row, not just the page, under the table's name", () => {
    render(<DataTable downloadName="weekly_trend" rows={ROWS} pageSize={10} />);

    fireEvent.click(download());

    expect(saveCsv).toHaveBeenCalledTimes(1);
    const [filename, text] = vi.mocked(saveCsv).mock.calls[0] ?? [];
    expect(filename).toBe("weekly_trend.csv");
    expect(text).toBe(
      toCsv(ROWS, [
        { id: "week", title: "Week", format: String, align: "left" },
        { id: "orders", title: "Orders", format: String, align: "right" },
      ]),
    );
  });

  it("saves the rows in the sort order the reader chose", () => {
    const rows = [
      { week: "w1", orders: 5 },
      { week: "w2", orders: 9 },
      { week: "w3", orders: 1 },
    ];
    render(<DataTable downloadName="orders" rows={rows} />);

    fireEvent.click(screen.getByRole("button", { name: "Orders" }));
    fireEvent.click(download());

    const text = String(vi.mocked(saveCsv).mock.calls[0]?.[1]);
    expect(text.split("\r\n").slice(1)).toEqual(["w2,9", "w1,5", "w3,1"]);
  });

  describe("column layout", () => {
    const THREE = [{ week: "w1", orders: 5, region: "West" }];

    const headers = () =>
      screen.getAllByRole("columnheader").map((th) => th.textContent);

    function openMenu(): void {
      fireEvent.click(screen.getByRole("button", { name: "Columns" }));
    }

    const checkbox = (title: string) =>
      screen.getByRole("checkbox", { name: title });

    it("hides a column from the menu, and the download drops it", () => {
      render(<DataTable downloadName="orders" rows={THREE} />);
      openMenu();

      fireEvent.click(checkbox("Orders"));

      expect(headers()).toEqual(["Week", "Region"]);
      fireEvent.click(download());
      expect(String(vi.mocked(saveCsv).mock.calls[0]?.[1])).toBe(
        "\ufeffWeek,Region\r\nw1,West",
      );
    });

    it("shows a hidden column back in its remembered place", () => {
      render(<DataTable downloadName="orders" rows={THREE} />);
      openMenu();
      fireEvent.click(checkbox("Orders"));
      fireEvent.click(checkbox("Orders"));

      expect(headers()).toEqual(["Week", "Orders", "Region"]);
    });

    it("moves a column with the menu's arrow button, and the download follows", () => {
      render(<DataTable downloadName="orders" rows={THREE} />);
      openMenu();

      fireEvent.click(screen.getByRole("button", { name: "Move Orders up" }));

      expect(headers()).toEqual(["Orders", "Week", "Region"]);
      fireEvent.click(download());
      expect(String(vi.mocked(saveCsv).mock.calls[0]?.[1])).toBe(
        "\ufeffOrders,Week,Region\r\n5,w1,West",
      );
    });

    it("reorders by dragging one column row onto another", () => {
      render(<DataTable downloadName="orders" rows={THREE} />);
      openMenu();
      const source = checkbox("Region").closest("li")!;
      const target = checkbox("Week").closest("li")!;
      const dataTransfer = {
        effectAllowed: "move",
        setData: (): void => undefined,
        getData: (): string => "region",
      };

      fireEvent.dragStart(source, { dataTransfer });
      fireEvent.dragOver(target, { dataTransfer });
      fireEvent.drop(target, { dataTransfer });

      expect(headers()).toEqual(["Region", "Week", "Orders"]);
    });

    it("remembers the layout after a remount, keyed to the block", () => {
      const first = render(<DataTable downloadName="orders" rows={THREE} />);
      openMenu();
      fireEvent.click(checkbox("Orders"));
      fireEvent.click(screen.getByRole("button", { name: "Move Region up" }));
      fireEvent.click(screen.getByRole("button", { name: "Move Region up" }));
      first.unmount();

      render(<DataTable downloadName="orders" rows={THREE} />);

      expect(headers()).toEqual(["Region", "Week"]);
    });

    it("keeps two blocks on the page apart", () => {
      const first = render(<DataTable downloadName="orders" rows={THREE} />);
      openMenu();
      fireEvent.click(checkbox("Orders"));
      first.unmount();

      render(<DataTable downloadName="weekly_trend" rows={THREE} />);

      expect(headers()).toEqual(["Week", "Orders", "Region"]);
    });

    it("recovers from every column hidden with Show all columns", () => {
      render(<DataTable downloadName="orders" rows={THREE} />);
      openMenu();

      fireEvent.click(checkbox("Select all columns"));

      expect(screen.getByText("No columns shown.")).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Show all columns" }));
      expect(headers()).toEqual(["Week", "Orders", "Region"]);
    });

    it("resets visibility and order from the menu", () => {
      render(<DataTable downloadName="orders" rows={THREE} />);
      openMenu();
      fireEvent.click(checkbox("Orders"));
      fireEvent.click(screen.getByRole("button", { name: "Move Region up" }));

      fireEvent.click(screen.getByRole("button", { name: "Reset" }));

      expect(headers()).toEqual(["Week", "Orders", "Region"]);
    });

    const colWidths = () =>
      Array.from(document.querySelectorAll("table col")).map(
        (col) => (col as HTMLElement).style.width,
      );

    const divider = (title: string) =>
      screen.getByRole("separator", { name: `Resize ${title} column` });

    it("resizes a column by dragging its divider and freezes its neighbours", () => {
      render(<DataTable downloadName="orders" rows={THREE} />);

      fireEvent.pointerDown(divider("Orders"), { clientX: 100, pointerId: 1 });
      fireEvent.pointerMove(divider("Orders"), { clientX: 180, pointerId: 1 });
      fireEvent.pointerUp(divider("Orders"), { clientX: 180, pointerId: 1 });

      expect(colWidths()).toEqual(["60px", "140px", "60px"]);
      expect(screen.getByRole("table")).toHaveClass("table-fixed");
    });

    it("resizes from the keyboard and restores auto width on Home", () => {
      render(<DataTable downloadName="orders" rows={THREE} />);

      fireEvent.keyDown(divider("Orders"), { key: "ArrowRight" });

      expect(colWidths()).toEqual(["", "76px", ""]);

      fireEvent.keyDown(divider("Orders"), { key: "Home" });

      expect(colWidths()).toEqual(["", "", ""]);
      expect(screen.getByRole("table")).not.toHaveClass("table-fixed");
    });

    it("remembers a resized width after a remount", () => {
      const first = render(<DataTable downloadName="orders" rows={THREE} />);
      fireEvent.keyDown(divider("Orders"), { key: "ArrowRight" });
      first.unmount();

      render(<DataTable downloadName="orders" rows={THREE} />);

      expect(colWidths()).toEqual(["", "76px", ""]);
    });
  });
});

describe("DataTable on paper", () => {
  const printLayout = (element: ReactElement) => {
    render(<PrintModeProvider>{element}</PrintModeProvider>);
    act(() => {
      window.dispatchEvent(new Event("beforeprint"));
    });
  };

  it("renders every row once the page is laid out for paper", () => {
    printLayout(<DataTable downloadName="orders" rows={ROWS} pageSize={10} />);

    expect(screen.getAllByRole("row")).toHaveLength(ROWS.length + 1);
    expect(screen.getByText("39 rows")).toBeInTheDocument();
  });

  it("drops the pager, the columns menu and the download from the sheet", () => {
    printLayout(<DataTable downloadName="orders" rows={ROWS} pageSize={10} />);

    expect(screen.queryByRole("button", { name: "Next page" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Columns" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Download CSV" })).toBeNull();
  });

  it("prints a header as its title, without the sort control", () => {
    printLayout(<DataTable downloadName="orders" rows={ROWS} pageSize={10} />);

    expect(screen.queryByRole("button", { name: "Orders" })).toBeNull();
    expect(
      screen.getByRole("columnheader", { name: "Orders" }),
    ).toHaveTextContent("Orders");
  });
});
