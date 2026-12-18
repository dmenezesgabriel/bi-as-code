import { describe, expect, it } from "vitest";
import { Schema } from "apache-arrow";
import type { AsyncDuckDB } from "@duckdb/duckdb-wasm";
import { duckDbLive } from "./duckdb-live";

/** An empty result the fake connection streams for every query. */
function emptyReader() {
  const reader = {
    schema: new Schema([]),
    next: async () => ({ done: true, value: undefined }),
  };
  return reader;
}

/** An `AsyncDuckDB` whose connections only record the SQL they run. */
class FakeInstance {
  readonly calls: string[] = [];
  failNextCreate = false;
  failAttach = false;

  async connect() {
    return {
      query: async (sql: string) => {
        this.calls.push(sql);
        if (sql.startsWith("ATTACH") && this.failAttach) {
          throw new Error("Failed to attach database");
        }
        if (this.failNextCreate && sql.startsWith("CREATE OR REPLACE")) {
          this.failNextCreate = false;
          throw new Error("CREATE failed");
        }
        return null;
      },
      send: async (sql: string) => {
        this.calls.push(`send ${sql}`);
        return emptyReader();
      },
      prepare: async () => ({
        send: async () => emptyReader(),
        close: async () => undefined,
      }),
      insertArrowFromIPCStream: async () => undefined,
      close: async () => undefined,
    };
  }

  async registerFileURL(name: string): Promise<void> {
    this.calls.push(`register ${name}`);
  }

  async dropFile(name: string): Promise<void> {
    this.calls.push(`drop ${name}`);
  }

  async terminate(): Promise<void> {}
}

function liveWith(instance: FakeInstance) {
  return duckDbLive({
    openDatabase: async () => instance as unknown as AsyncDuckDB,
  });
}

/** A live runtime declaring one remote source, with no network in the probe. */
function liveWithSource(instance: FakeInstance, url: string) {
  return duckDbLive({
    sources: { warehouse: { url } },
    openDatabase: async () => instance as unknown as AsyncDuckDB,
    probeStatus: async () => 404,
  });
}

describe("duckdbLive bootstrap", () => {
  it("boots on warm and boots only once", async () => {
    let opened = 0;
    const instance = new FakeInstance();
    const live = duckDbLive({
      openDatabase: async () => {
        opened += 1;
        return instance as unknown as AsyncDuckDB;
      },
    });

    await live.warm();
    await live.warm();

    expect(opened).toBe(1);
  });
});

describe("duckdbLive extension repository", () => {
  it("resolves the pinned repository under the data base", async () => {
    let seen = "";
    const instance = new FakeInstance();
    const live = duckDbLive({
      dataBase: "https://site.example.com/biac/",
      openDatabase: async (repository) => {
        seen = repository;
        return instance as unknown as AsyncDuckDB;
      },
    });

    await live.warm();

    expect(seen).toBe("https://site.example.com/biac/_duckdb/fe408f28/");
  });

  it("lets an explicit extension repository override the data base", async () => {
    let seen = "";
    const instance = new FakeInstance();
    const live = duckDbLive({
      dataBase: "https://site.example.com/biac/",
      extensionRepository: "https://extensions.example.com/custom/",
      openDatabase: async (repository) => {
        seen = repository;
        return instance as unknown as AsyncDuckDB;
      },
    });

    await live.warm();

    expect(seen).toBe("https://extensions.example.com/custom/");
  });
});

describe("duckdbLive registration memo", () => {
  it("does not re-read a table already registered under the same source", async () => {
    const instance = new FakeInstance();
    const live = liveWith(instance);

    await live.service.registerTable("orders", "data/orders.csv");
    const afterFirst = [...instance.calls];
    await live.service.registerTable("orders", "data/orders.csv");

    expect(afterFirst).toEqual([
      "drop data/orders.csv",
      "register data/orders.csv",
      "CREATE OR REPLACE TABLE \"orders\" AS FROM 'data/orders.csv'",
    ]);
    expect(instance.calls).toEqual(afterFirst);
  });

  it("re-reads the file when the source behind a name changes", async () => {
    const instance = new FakeInstance();
    const live = liveWith(instance);

    await live.service.registerTable("orders", "data/orders.csv");
    await live.service.registerTable("orders", "data/orders-new.csv");

    expect(instance.calls.filter((call) => call.startsWith("drop"))).toEqual([
      "drop data/orders.csv",
      "drop data/orders-new.csv",
    ]);
  });

  it("re-reads a cached pair when refresh asks for it", async () => {
    const instance = new FakeInstance();
    const live = liveWith(instance);

    await live.service.registerTable("orders", "data/orders.csv");
    await live.service.registerTable("orders", "data/orders.csv", {
      refresh: true,
    });

    expect(
      instance.calls.filter((call) => call.startsWith("CREATE")),
    ).toHaveLength(2);
  });

  it("shares one in-flight attempt between the eager and registry calls", async () => {
    const instance = new FakeInstance();
    instance.failNextCreate = true;
    const live = liveWith(instance);

    const outcomes = await Promise.allSettled([
      live.service.registerTable("orders", "data/orders.csv"),
      live.service.registerTable("orders", "data/orders.csv"),
    ]);

    expect(outcomes.map((outcome) => outcome.status)).toEqual([
      "rejected",
      "rejected",
    ]);
    expect(
      instance.calls.filter((call) => call.startsWith("CREATE")),
    ).toHaveLength(1);
  });

  it("retries a failed registration instead of caching the failure", async () => {
    const instance = new FakeInstance();
    instance.failNextCreate = true;
    const live = liveWith(instance);

    await expect(
      live.service.registerTable("orders", "data/orders.csv"),
    ).rejects.toThrow("CREATE failed");
    await expect(
      live.service.registerTable("orders", "data/orders.csv"),
    ).resolves.toBeUndefined();

    expect(
      instance.calls.filter((call) => call.startsWith("CREATE")),
    ).toHaveLength(2);
  });
});

describe("duckdbLive remote sources", () => {
  const URL = "https://data.example.com/w.duckdb";

  it("attaches the declared sources before the first query", async () => {
    const instance = new FakeInstance();
    const live = liveWithSource(instance, URL);

    await live.service.query("select * from warehouse.orders");

    expect(instance.calls).toEqual([
      `ATTACH '${URL}' AS "warehouse" (READ_ONLY)`,
      "send select * from warehouse.orders",
    ]);
  });

  it("attaches a source once however many queries run", async () => {
    const instance = new FakeInstance();
    const live = liveWithSource(instance, URL);

    await live.service.query("select 1");
    await live.service.query("select 2");

    expect(instance.calls.filter((call) => call.startsWith("ATTACH"))).toEqual([
      `ATTACH '${URL}' AS "warehouse" (READ_ONLY)`,
    ]);
  });

  it("rejects a query when a declared source could not be attached", async () => {
    const instance = new FakeInstance();
    instance.failAttach = true;
    const live = liveWithSource(instance, URL);

    await expect(live.service.query("select 1")).rejects.toThrow(
      "attach failed (warehouse → https://data.example.com/w.duckdb): Error: HTTP 404",
    );
    expect(instance.calls.some((call) => call.startsWith("send"))).toBe(false);
  });

  it("issues no ATTACH when the project declares no source", async () => {
    const instance = new FakeInstance();
    const live = liveWith(instance);

    await live.service.query("select 1");

    expect(instance.calls.some((call) => call.startsWith("ATTACH"))).toBe(
      false,
    );
  });
});
