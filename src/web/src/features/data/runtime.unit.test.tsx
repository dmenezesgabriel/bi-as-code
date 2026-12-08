import { describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import { useEffect } from "react";
import type { AsyncDuckDB } from "@duckdb/duckdb-wasm";
import type { DuckDbService } from "./data-service";
import { duckDbLive, type LiveDuckDb } from "./duckdb-live";
import { FakeDuckDb } from "./fake-duckdb";
import { DuckDbProvider, useDuckDb } from "./runtime";

/** A live runtime whose wasm bootstrap is a counter, not a Worker. */
function watchedLive(): {
  live: LiveDuckDb;
  opened: { count: number; terminated: number };
} {
  const opened = { count: 0, terminated: 0 };
  const instance = {
    connect: async () => {
      throw new Error("fake instance has no connections");
    },
    terminate: async () => {
      opened.terminated += 1;
    },
  } as unknown as AsyncDuckDB;
  const live = duckDbLive({
    openDatabase: async () => {
      opened.count += 1;
      return instance;
    },
  });
  return { live, opened };
}

function Probe({ onDb }: { onDb: (db: DuckDbService) => void }): null {
  const db = useDuckDb();
  useEffect(() => {
    onDb(db);
  }, [db, onDb]);
  return null;
}

describe("DuckDbProvider", () => {
  it("hands the injected service to useDuckDb", async () => {
    const fake = FakeDuckDb.withRows([{ n: 7 }]);
    let received: DuckDbService | null = null;
    render(
      <DuckDbProvider db={fake}>
        <Probe onDb={(db) => (received = db)} />
      </DuckDbProvider>,
    );

    await expect(
      received!.queryRows("select 1").then((rows) => rows),
    ).resolves.toEqual([{ n: 7 }]);
    expect(fake.queries).toEqual([{ sql: "select 1", params: [] }]);
  });

  it("disposes the live runtime it was given on unmount", () => {
    const { live } = watchedLive();
    const dispose = vi.spyOn(live, "dispose");
    const { unmount } = render(
      <DuckDbProvider live={live}>
        <Probe onDb={() => {}} />
      </DuckDbProvider>,
    );

    unmount();

    expect(dispose).toHaveBeenCalledTimes(1);
  });

  it("throws a named error when no provider is mounted", () => {
    expect(() => render(<Probe onDb={() => {}} />)).toThrow(
      "useDuckDb used outside DuckDbProvider",
    );
  });
});

describe("duckDbLive", () => {
  it("boots on the first call, not before", async () => {
    const { live, opened } = watchedLive();
    expect(opened.count).toBe(0);

    await expect(live.service.queryRows("select 1")).rejects.toThrow(
      "fake instance has no connections",
    );

    expect(opened.count).toBe(1);
  });

  it("terminates the instance on dispose and boots a new one after", async () => {
    const { live, opened } = watchedLive();
    await expect(live.service.queryRows("select 1")).rejects.toThrow();

    await live.dispose();
    expect(opened.terminated).toBe(1);

    await expect(live.service.queryRows("select 1")).rejects.toThrow();
    expect(opened.count).toBe(2);
  });

  it("disposes only once and does nothing when never booted", async () => {
    const { live, opened } = watchedLive();

    await live.dispose();
    await live.dispose();

    expect(opened.terminated).toBe(0);
  });
});
