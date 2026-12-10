import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { classesOf } from "../lib/surface-merge.test-helper";
import { Button } from "./button";
import { buttonSurface } from "./button-surface";

/** The utilities every header-sized button wears, whatever its site adds. */
const GHOST_CHROME = [
  "rounded-sm",
  "p-1.5",
  "text-muted-foreground",
  "hover:bg-accent",
  "hover:text-accent-foreground",
  "hover:shadow-elevation-2",
  "transition-[scale,background-color,color,box-shadow]",
  "duration-(--motion-duration)",
  "ease-(--motion-ease)",
  "enabled:active:scale-[0.97]",
];

describe("buttonSurface", () => {
  it("owns the ghost chrome — radius, padding, muted text and its hover face", () => {
    expect(classesOf(buttonSurface("ghost"))).toEqual(
      expect.arrayContaining(GHOST_CHROME),
    );
  });

  it("owns the icon chrome — the 24 px square and its disabled face", () => {
    const classes = classesOf(buttonSurface("icon"));

    expect(classes).toEqual(
      expect.arrayContaining([
        "rounded-sm",
        "inline-flex",
        "size-6",
        "items-center",
        "justify-center",
        "text-muted-foreground",
        "hover:bg-accent",
        "hover:text-accent-foreground",
        "hover:shadow-elevation-2",
        "disabled:opacity-40",
        "disabled:hover:bg-transparent",
        "disabled:hover:shadow-none",
      ]),
    );
    expect(classes).not.toContain("p-1.5");
  });

  it("keeps a site's own utilities and lets it override one surface utility", () => {
    const classes = classesOf(buttonSurface("ghost", "ml-2 p-2"));

    expect(classes).toEqual(
      expect.arrayContaining(["ml-2", "p-2", "rounded-sm"]),
    );
    expect(classes).not.toContain("p-1.5");
  });
});

describe("Button", () => {
  it("renders a native button that defaults to type=button and forwards its props", () => {
    const onClick = vi.fn();

    render(
      <Button aria-label="Toggle sidebar" aria-expanded onClick={onClick}>
        menu
      </Button>,
    );

    const button = screen.getByRole("button", { name: "Toggle sidebar" });
    expect(button.tagName).toBe("BUTTON");
    expect(button).toHaveAttribute("type", "button");
    expect(button).toHaveAttribute("aria-expanded", "true");
    expect(button).toHaveClass(...GHOST_CHROME);

    button.click();
    expect(onClick).toHaveBeenCalledOnce();
  });

  it("renders the icon variant and does not fire a disabled button's handler", () => {
    const onClick = vi.fn();

    render(
      <Button variant="icon" aria-label="First page" disabled onClick={onClick}>
        «
      </Button>,
    );

    const button = screen.getByRole("button", { name: "First page" });
    expect(button).toHaveClass("size-6", "disabled:opacity-40");
    expect(button).toBeDisabled();

    button.click();
    expect(onClick).not.toHaveBeenCalled();
  });
});
