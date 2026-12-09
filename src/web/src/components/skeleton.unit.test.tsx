import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { LoadingCaption, LoadingStatus, Skeleton } from "./skeleton";

/** The shimmer bar every loading face composes; the region announces it. */
describe("<Skeleton>", () => {
  it("is a decorative shimmer block that yields a static surface under reduced motion", () => {
    render(<Skeleton className="h-4 w-16" />);

    const bar = document.querySelector("[data-skeleton]");
    expect(bar).toHaveAttribute("aria-hidden", "true");
    expect(bar).toHaveClass(
      "skeleton-shimmer",
      "animate-shimmer",
      "motion-reduce:animate-none",
      "rounded-sm",
      "bg-skeleton",
      "h-4",
      "w-16",
    );
  });

  it("lets a caller swap the display without losing the shimmer", () => {
    render(<Skeleton className="inline-block" />);

    const bar = document.querySelector("[data-skeleton]");
    expect(bar).toHaveClass("inline-block");
    expect(bar).not.toHaveClass("block");
    expect(bar).toHaveClass("animate-shimmer");
  });
});

describe("<LoadingStatus>", () => {
  it("announces the region as busy under the shared accessible name", () => {
    render(
      <LoadingStatus>
        <Skeleton />
      </LoadingStatus>,
    );

    const status = screen.getByRole("status", {
      name: "Loading query result",
    });
    expect(status).toHaveAttribute("aria-busy", "true");
  });

  it("keeps the accessible name when a visible caption shows", () => {
    render(
      <LoadingStatus>
        <LoadingCaption />
        <Skeleton />
      </LoadingStatus>,
    );

    expect(screen.getByText("Loading…")).toBeVisible();
    expect(
      screen.getByRole("status", { name: "Loading query result" }),
    ).toBeInTheDocument();
  });
});
