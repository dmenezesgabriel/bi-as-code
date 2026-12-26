import { describe, expect, it } from "vitest";
import {
  createPagePipelineCounts,
  createPagePipelineJournal,
} from "./page-pipeline-journal.js";

describe("page pipeline journal", () => {
  it("starts every pass counter at zero", () => {
    expect(createPagePipelineCounts()).toEqual({
      pageCompiles: 0,
      referencePasses: 0,
      pageDiscoveries: 0,
      componentSourcePasses: 0,
      extensionVerifications: 0,
    });
  });

  it("shares a caller's counter block and records compiled page metadata", () => {
    const counts = createPagePipelineCounts();
    const journal = createPagePipelineJournal(counts);

    journal.recordCompiledPage("pages/a.md", {
      exportedWidgets: [],
      sqlBlocks: [],
      sqlTables: {},
      layout: {},
    });

    expect(journal.counts).toBe(counts);
    expect(journal.compiledPages.get("pages/a.md")).toEqual({
      file: "pages/a.md",
      exportedWidgets: [],
      sqlBlocks: [],
      sqlTables: {},
      layout: {},
    });
  });
});
