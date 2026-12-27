import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const { duckDbLive } = vi.hoisted(() => ({
  duckDbLive: vi.fn(() => ({
    service: {
      registerTable: vi.fn().mockResolvedValue(undefined),
      query: vi.fn(),
      queryRows: vi.fn().mockResolvedValue([{ n: 1 }]),
    },
    warm: vi.fn().mockResolvedValue(undefined),
    dispose: vi.fn().mockResolvedValue(undefined),
  })),
}));

vi.mock("./duckdb-live", () => ({ duckDbLive }));

import { DuckDbProvider, sharedDuckDbService } from "./runtime";

describe("lazy DuckDB runtime", () => {
  it("loads the duckdb-live module only on the first query, not on a prose page", async () => {
    render(
      <DuckDbProvider>
        <p>prose</p>
      </DuckDbProvider>,
    );

    expect(duckDbLive).not.toHaveBeenCalled();

    const rows = await sharedDuckDbService({}).queryRows("select 1");

    expect(duckDbLive).toHaveBeenCalledTimes(1);
    expect(rows).toEqual([{ n: 1 }]);
  });
});
