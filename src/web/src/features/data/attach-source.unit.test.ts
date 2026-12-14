import { describe, expect, it } from "vitest";
import type { SourceMap } from "@contract/config";
import {
  attachStatement,
  redactedUrl,
  sourceAttachments,
} from "./attach-source";

/** A connection that records the SQL one attach issues. */
class FakeAttachConnection {
  readonly queries: string[] = [];
  closed = false;
  failOn: ((sql: string) => Error | null) | null = null;

  async query(sql: string): Promise<void> {
    this.queries.push(sql);
    const failure = this.failOn?.(sql);
    if (failure) throw failure;
  }

  async close(): Promise<void> {
    this.closed = true;
  }
}

/** An engine whose connections all answer with the one fake connection. */
class FakeEngine {
  readonly connection = new FakeAttachConnection();
  opened = 0;

  async connect(): Promise<FakeAttachConnection> {
    this.opened += 1;
    return this.connection;
  }
}

const WAREHOUSE: SourceMap = {
  warehouse: { url: "https://data.example.com/w.duckdb" },
};

function attachmentsFor(sources: SourceMap, status = async () => 200) {
  const engine = new FakeEngine();
  return {
    engine,
    attachments: sourceAttachments(sources, () => engine.connect(), status),
  };
}

describe("attachStatement", () => {
  it("attaches a source read-only under its catalog name", () => {
    expect(
      attachStatement("warehouse", {
        url: "https://data.example.com/w.duckdb",
      }),
    ).toBe(
      `ATTACH 'https://data.example.com/w.duckdb' AS "warehouse" (READ_ONLY)`,
    );
  });

  it("quotes the name and the URL so neither can break out of its slot", () => {
    expect(attachStatement('we"ird', { url: "https://h/it's.duckdb" })).toBe(
      `ATTACH 'https://h/it''s.duckdb' AS "we""ird" (READ_ONLY)`,
    );
  });
});

describe("redactedUrl", () => {
  it("drops a query string, and the signature in it, from a signed URL", () => {
    expect(
      redactedUrl(
        "https://data.example.com/w.duckdb?X-Amz-Signature=abc123&X-Amz-Date=x",
      ),
    ).toBe("https://data.example.com/w.duckdb?<redacted>");
  });

  it("keeps a URL that carries no query string as it is", () => {
    expect(redactedUrl("https://data.example.com/w.duckdb")).toBe(
      "https://data.example.com/w.duckdb",
    );
  });
});

describe("sourceAttachments", () => {
  it("attaches every declared source, in declaration order", async () => {
    const first = "https://data.example.com/one.duckdb";
    const second = "https://data.example.com/two.duckdb";
    const { engine, attachments } = attachmentsFor({
      one: { url: first },
      two: { url: second },
    });

    await attachments.attach();

    expect(engine.connection.queries).toEqual([
      `ATTACH '${first}' AS "one" (READ_ONLY)`,
      `ATTACH '${second}' AS "two" (READ_ONLY)`,
    ]);
    expect(engine.connection.closed).toBe(true);
  });

  it("attaches a source once for the engine's life", async () => {
    const { engine, attachments } = attachmentsFor(WAREHOUSE);

    await attachments.attach();
    await attachments.attach();

    expect(engine.connection.queries).toEqual([
      `ATTACH 'https://data.example.com/w.duckdb' AS "warehouse" (READ_ONLY)`,
    ]);
    expect(engine.opened).toBe(1);
  });

  it("shares one attempt between attaches that overlap", async () => {
    const { engine, attachments } = attachmentsFor(WAREHOUSE);

    await Promise.all([attachments.attach(), attachments.attach()]);

    expect(engine.connection.queries).toHaveLength(1);
    expect(engine.opened).toBe(1);
  });

  it("detaches before re-attaching when a refresh asks for it", async () => {
    const { engine, attachments } = attachmentsFor(WAREHOUSE);
    await attachments.attach();

    await attachments.attach({ refresh: true });

    expect(engine.connection.queries).toEqual([
      `ATTACH 'https://data.example.com/w.duckdb' AS "warehouse" (READ_ONLY)`,
      `DETACH "warehouse"`,
      `ATTACH 'https://data.example.com/w.duckdb' AS "warehouse" (READ_ONLY)`,
    ]);
  });

  it("resolves a data/ source under the deployment base before it attaches", async () => {
    const engine = new FakeEngine();
    const attachments = sourceAttachments(
      { warehouse: { url: "data/warehouse.duckdb" } },
      () => engine.connect(),
      async () => 200,
      "https://site.example.com/bi-as-code/",
    );

    await attachments.attach();

    expect(engine.connection.queries).toEqual([
      `ATTACH 'https://site.example.com/bi-as-code/data/warehouse.duckdb' AS "warehouse" (READ_ONLY)`,
    ]);
  });

  it("names the resolved URL of a data/ source in a failure", async () => {
    const engine = new FakeEngine();
    const attachments = sourceAttachments(
      { warehouse: { url: "data/warehouse.duckdb" } },
      () => engine.connect(),
      async () => 404,
      "https://site.example.com/",
    );
    engine.connection.failOn = () => new Error("Failed to attach database");

    await expect(attachments.attach()).rejects.toThrow(
      "attach failed (warehouse → https://site.example.com/data/warehouse.duckdb): Error: HTTP 404",
    );
  });

  it("names the source, its host and the HTTP status when the attach fails", async () => {
    const { engine, attachments } = attachmentsFor(WAREHOUSE, async () => 404);
    engine.connection.failOn = () => new Error("Failed to attach database");

    await expect(attachments.attach()).rejects.toThrow(
      "attach failed (warehouse → https://data.example.com/w.duckdb): Error: HTTP 404",
    );
  });

  it("keeps a signed URL's signature out of the failure message", async () => {
    const signed = "https://data.example.com/w.duckdb?X-Amz-Signature=abc123";
    const { engine, attachments } = attachmentsFor(
      { warehouse: { url: signed } },
      async () => 403,
    );
    engine.connection.failOn = () => new Error("Failed to attach database");

    const message = await attachments
      .attach()
      .catch((error: Error) => error.message);

    expect(message).toContain("https://data.example.com/w.duckdb?<redacted>");
    expect(message).not.toContain("abc123");
    expect(message).toContain("HTTP 403");
  });

  it("rejects the next attach with the stored failure instead of retrying it", async () => {
    const { engine, attachments } = attachmentsFor(WAREHOUSE);
    engine.connection.failOn = () => new Error("Failed to attach database");
    await expect(attachments.attach()).rejects.toThrow("attach failed");

    await expect(attachments.attach()).rejects.toThrow("attach failed");

    expect(engine.connection.queries).toHaveLength(1);
  });

  it("retries a failed attach when a refresh asks for it", async () => {
    const { engine, attachments } = attachmentsFor(WAREHOUSE);
    engine.connection.failOn = () => new Error("Failed to attach database");
    await expect(attachments.attach()).rejects.toThrow("attach failed");

    engine.connection.failOn = null;
    await expect(
      attachments.attach({ refresh: true }),
    ).resolves.toBeUndefined();

    expect(
      engine.connection.queries.filter((sql) => sql.startsWith("ATTACH")),
    ).toHaveLength(2);
  });

  it("opens no connection when the project declares no source", async () => {
    const { engine, attachments } = attachmentsFor({});

    await attachments.attach();

    expect(engine.opened).toBe(0);
  });

  it("falls back to duckdb's own error when the status cannot be probed", async () => {
    const { engine, attachments } = attachmentsFor(WAREHOUSE, async () => {
      throw new TypeError("fetch failed");
    });
    engine.connection.failOn = () =>
      new Error("HTTP Error: Connection refused");

    await expect(attachments.attach()).rejects.toThrow(
      "HTTP Error: Connection refused",
    );
  });
});
