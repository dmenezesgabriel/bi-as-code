import { describe, expect, it } from "vitest";
import type { SafeStorage } from "../../../lib/safe-storage";
import { EMPTY_COLUMN_LAYOUT, reconcileColumnLayout } from "./column-layout";
import {
  columnLayoutKey,
  createColumnLayoutStore,
} from "./column-layout-storage";

/** A `SafeStorage` over an in-memory map, the seam the store writes through. */
class FakeStorage implements SafeStorage {
  readonly entries = new Map<string, string>();

  read(key: string): string | null {
    return this.entries.get(key) ?? null;
  }

  write(key: string, value: string): void {
    this.entries.set(key, value);
  }
}

const LAYOUT = reconcileColumnLayout(
  {
    order: ["revenue", "region", "orders"],
    hidden: ["region"],
    widths: { revenue: 140 },
  },
  ["region", "orders", "revenue"],
);

describe("columnLayoutKey", () => {
  it("names the page and the block so two pages never share a layout", () => {
    expect(columnLayoutKey("/weekly-review", "orders")).not.toBe(
      columnLayoutKey("/orders-dashboard", "orders"),
    );
  });

  it("keeps two blocks on one page apart", () => {
    expect(columnLayoutKey("/weekly-review", "orders")).not.toBe(
      columnLayoutKey("/weekly-review", "order_detail"),
    );
  });
});

describe("createColumnLayoutStore", () => {
  it("round-trips a layout through the storage seam", () => {
    const storage = new FakeStorage();
    const store = createColumnLayoutStore(storage);

    store.write("/weekly-review", "orders", LAYOUT);

    expect(store.read("/weekly-review", "orders")).toEqual(LAYOUT);
  });

  it("returns the default for a key nothing wrote", () => {
    const store = createColumnLayoutStore(new FakeStorage());

    expect(store.read("/weekly-review", "orders")).toEqual(EMPTY_COLUMN_LAYOUT);
  });

  it("returns the default for corrupt text instead of throwing", () => {
    const storage = new FakeStorage();
    const store = createColumnLayoutStore(storage);
    storage.write(columnLayoutKey("/weekly-review", "orders"), "{broken");

    expect(store.read("/weekly-review", "orders")).toEqual(EMPTY_COLUMN_LAYOUT);
  });

  it("writes the layout as text under the composed key", () => {
    const storage = new FakeStorage();
    const store = createColumnLayoutStore(storage);

    store.write("/weekly-review", "orders", LAYOUT);

    expect(storage.read(columnLayoutKey("/weekly-review", "orders"))).toContain(
      '"hidden":["region"]',
    );
  });

  it("writes the default on reset", () => {
    const storage = new FakeStorage();
    const store = createColumnLayoutStore(storage);
    store.write("/weekly-review", "orders", LAYOUT);

    store.write("/weekly-review", "orders", EMPTY_COLUMN_LAYOUT);

    expect(store.read("/weekly-review", "orders")).toEqual(EMPTY_COLUMN_LAYOUT);
  });
});
