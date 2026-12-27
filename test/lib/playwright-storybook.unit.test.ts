import { describe, expect, it } from "vitest";
import { needsStorybookServer } from "./playwright-storybook.ts";

describe("needsStorybookServer", () => {
  it("starts Storybook for an unfiltered full browser suite", () => {
    expect(needsStorybookServer(["node", "playwright", "test"])).toBe(true);
    expect(
      needsStorybookServer(["node", "playwright", "test", "--retries=1"]),
    ).toBe(true);
  });

  it("starts Storybook when targeting storybook-stories.spec.ts", () => {
    expect(
      needsStorybookServer([
        "node",
        "playwright",
        "test",
        "storybook-stories.spec.ts",
        "--reporter=list",
      ]),
    ).toBe(true);
  });

  it("skips Storybook on CI shards that invert-grep storybook stories", () => {
    expect(
      needsStorybookServer([
        "node",
        "playwright",
        "test",
        "--shard=1/4",
        "--reporter=list",
        "--grep-invert=storybook stories",
      ]),
    ).toBe(false);
    expect(
      needsStorybookServer([
        "node",
        "playwright",
        "test",
        "-G",
        "storybook stories",
      ]),
    ).toBe(false);
  });

  it("skips Storybook when targeting non-storybook spec files", () => {
    expect(
      needsStorybookServer([
        "node",
        "playwright",
        "test",
        "-c",
        "playwright.config.ts",
        "--trace",
        "on",
        "test/e2e-browser/chart-titles.spec.ts",
      ]),
    ).toBe(false);
  });

  it("fails safe to starting Storybook on bare values of optional or unknown flags", () => {
    expect(
      needsStorybookServer([
        "node",
        "playwright",
        "test",
        "--update-snapshots",
        "all",
      ]),
    ).toBe(true);
    expect(
      needsStorybookServer([
        "node",
        "playwright",
        "test",
        "--future-flag",
        "bar",
      ]),
    ).toBe(true);
  });

  it("honors explicit BIAC_NEED_STORYBOOK overrides", () => {
    expect(
      needsStorybookServer(["node", "playwright", "test", "charts.spec.ts"], {
        BIAC_NEED_STORYBOOK: "1",
      }),
    ).toBe(true);
    expect(
      needsStorybookServer(["node", "playwright", "test"], {
        BIAC_NEED_STORYBOOK: "0",
      }),
    ).toBe(false);
  });
});
