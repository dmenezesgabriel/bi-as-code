import { describe, expect, it } from "vitest";
import { loadBiacConfig } from "./biac-config.js";
import { configModuleSource } from "./config-module.js";

// No biac.config.ts lives there, so the defaults load without a disk read.
const NO_PROJECT = "/nonexistent-biac-project";

describe("configModuleSource", () => {
  it("serves the browser's fields and keeps host-only ones behind", async () => {
    const config = await loadBiacConfig(NO_PROJECT);

    const source = configModuleSource(config);

    const served = JSON.parse(/= (.*);/.exec(source)![1]!) as object;
    expect(Object.keys(served)).toEqual([
      "title",
      "theme",
      "nav",
      "sqlTables",
      "sources",
      "layout",
      "embed",
    ]);
  });

  it("serves the framing allowlist so a framed page can address its parent", async () => {
    const config = await loadBiacConfig(NO_PROJECT);
    const origins = ["https://intranet.example.com"];

    const source = configModuleSource({
      ...config,
      embed: { origins, dataOrigins: [] },
    });

    expect(source).toContain(
      '"embed":{"origins":["https://intranet.example.com"]}',
    );
  });

  it("keeps the data-reading origins behind, since the build would publish every consumer", async () => {
    const config = await loadBiacConfig(NO_PROJECT);
    const dataOrigins = ["https://notebook.example.com"];

    const source = configModuleSource({
      ...config,
      embed: { origins: [], dataOrigins },
    });

    expect(source).not.toContain("notebook.example.com");
    expect(source).toContain('"embed":{"origins":[]}');
  });

  it("serves the declared sources, which the browser attaches", async () => {
    const config = await loadBiacConfig(NO_PROJECT);

    const source = configModuleSource({
      ...config,
      sources: { warehouse: { url: "https://data.example.com/w.duckdb" } },
    });

    expect(source).toContain(
      '"sources":{"warehouse":{"url":"https://data.example.com/w.duckdb"}}',
    );
  });

  it("projects a postgres source to its snapshot path without the connection URL", async () => {
    const config = await loadBiacConfig(NO_PROJECT);

    const source = configModuleSource({
      ...config,
      sources: {
        warehouse: {
          postgres: {
            url: "postgres://postgres:biac@db.example.com:5432/warehouse",
            schema: "public",
          },
        },
      },
    });

    expect(source).toContain(
      '"sources":{"warehouse":{"url":"__biac/sources/warehouse.duckdb"}}',
    );
    expect(source).not.toContain("postgres://");
    expect(source).not.toContain("biac@");
    expect(source).not.toContain('"postgres"');
  });

  it("percent-encodes a postgres source name in its snapshot path", async () => {
    const config = await loadBiacConfig(NO_PROJECT);

    const source = configModuleSource({
      ...config,
      sources: {
        "sales eu/2026": {
          postgres: {
            url: "postgres://user:secret@db.example.com/warehouse",
            schema: "public",
          },
        },
      },
    });

    expect(source).toContain(
      '"sources":{"sales eu/2026":{"url":"__biac/sources/sales%20eu%2F2026.duckdb"}}',
    );
  });
});
