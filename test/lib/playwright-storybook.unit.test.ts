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

  it("starts Storybook when a broader grep-invert merely mentions storybook", () => {
    expect(
      needsStorybookServer([
        "node",
        "playwright",
        "test",
        "--grep-invert=not storybook",
      ]),
    ).toBe(true);
    expect(
      needsStorybookServer([
        "node",
        "playwright",
        "test",
        "-G",
        "never storybook",
      ]),
    ).toBe(true);
  });

  it("skips Storybook only when an invert pattern matches the storybook title", () => {
    expect(
      needsStorybookServer([
        "node",
        "playwright",
        "test",
        "--grep-invert=storybook.*stories",
      ]),
    ).toBe(false);
    expect(
      needsStorybookServer([
        "node",
        "playwright",
        "test",
        "--grep-invert=storybook.*wip",
      ]),
    ).toBe(true);
    expect(
      needsStorybookServer(["node", "playwright", "test", "--grep-invert=["]),
    ).toBe(true);
  });

  it("accepts file:line and file:line:col spec filters", () => {
    expect(
      needsStorybookServer([
        "node",
        "playwright",
        "test",
        "test/e2e-browser/chart-titles.spec.ts:12",
        "test/e2e-browser/chart-titles.spec.ts:12:3",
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

  it("fails safe to starting Storybook on directories, regexes, and bare flag values", () => {
    for (const args of [
      ["node", "playwright", "test", "test/e2e-browser/"],
      ["node", "playwright", "test", "test/e2e-browser"],
      ["node", "playwright", "test", "src/"],
      ["node", "playwright", "test", ".spec.ts"],
      ["node", "playwright", "test", "test/e2e-browser/.*"],
      ["node", "playwright", "test", "--shard", "1/2", "test/e2e-browser/"],
      ["node", "playwright", "test", "--update-snapshots", "all"],
      ["node", "playwright", "test", "--future-flag", "bar"],
    ]) {
      expect(needsStorybookServer(args), args.join(" ")).toBe(true);
    }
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
