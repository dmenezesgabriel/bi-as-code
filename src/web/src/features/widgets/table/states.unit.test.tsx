import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { TableError, TableLoading } from "./states";

/** The table face reserves a header slot, `rows` row slots and a footer. */
describe("<TableLoading>", () => {
  it("shows a visible status line over a reserved header, rows and footer", () => {
    render(<TableLoading rows={10} />);

    expect(screen.getByText("Loading…")).toBeVisible();
    const status = screen.getByRole("status", {
      name: "Loading query result",
    });
    expect(status).toHaveAttribute("aria-busy", "true");
    expect(status.querySelectorAll("[data-skeleton-row]")).toHaveLength(10);
    expect(status.querySelector("[data-skeleton-footer]")).not.toBeNull();
  });

  it("reserves the widget's default page size when no row count is given", () => {
    render(<TableLoading />);

    expect(
      screen.getByRole("status").querySelectorAll("[data-skeleton-row]"),
    ).toHaveLength(10);
  });

  it("reserves exactly the page size the table asked for", () => {
    render(<TableLoading rows={3} />);

    expect(
      screen.getByRole("status").querySelectorAll("[data-skeleton-row]"),
    ).toHaveLength(3);
  });
});

describe("<TableError>", () => {
  it("names the query the failure belongs to", () => {
    render(<TableError name="weekly_trend" message="Catalog Error" />);

    const alert = screen.getByRole("alert");
    expect(alert.querySelector("code")).toHaveTextContent("weekly_trend");
    expect(alert).toHaveTextContent("weekly_trend: Catalog Error");
  });

  it("shows a failure with no query to name without an empty label", () => {
    render(<TableError message="Refusing to run SQL: got 'delete'" />);

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Refusing to run SQL: got 'delete'");
    expect(alert.querySelector("code")).toBeNull();
  });
});
