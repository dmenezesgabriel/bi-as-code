import { describe, expect, it } from "vitest";
import type { AsyncDuckDB } from "@duckdb/duckdb-wasm";
import { duckDbLive } from "./duckdb-live";

/** An `AsyncDuckDB` whose connections only record the SQL they run. */
class FakeInstance {
  readonly calls: string[] = [];
  failNextCreate = false;

  async connect() {
    return {
      query: async (sql: string) => {
        this.calls.push(sql);
        if (this.failNextCreate && sql.startsWith("CREATE OR REPLACE")) {
          this.failNextCreate = false;
          throw new Error("CREATE failed");
        }
        return null;
      },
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
