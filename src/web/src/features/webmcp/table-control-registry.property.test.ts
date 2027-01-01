import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { createTableControlRegistry } from "./table-control-registry";
import { FakeTableControl } from "./webmcp.fixture";

/** Fence names repeat on a page: two tables may render one named block. */
const fenceName = fc.constantFrom("orders", "channel_mix", "region_week");

function registryOf(names: readonly string[]) {
  const registry = createTableControlRegistry();
  for (const name of names) registry.register(new FakeTableControl(name));
  return registry;
}

describe("createTableControlRegistry — properties", () => {
  it("assigns one unique id per mounted table, whatever the names repeat", () => {
    fc.assert(
      fc.property(fc.array(fenceName, { maxLength: 12 }), (names) => {
        const ids = registryOf(names)
          .list()
          .map((table) => table.id);

        expect(ids).toHaveLength(names.length);
        expect(new Set(ids).size).toBe(ids.length);
      }),
    );
  });

  it("resolves every listed id to the handle that reports its state", () => {
    fc.assert(
      fc.property(fc.array(fenceName, { maxLength: 12 }), (names) => {
        const registry = registryOf(names);

        for (const listed of registry.list()) {
          const handle = registry.get(listed.id);
          expect(handle).toBeDefined();
          expect(handle?.name).toBe(listed.name);
          expect(listed).toEqual({ id: listed.id, ...handle?.read() });
        }
      }),
    );
  });

  it("is empty once every registration is disposed, in any order", () => {
    fc.assert(
      fc.property(
        fc.array(fenceName, { maxLength: 12 }),
        fc.array(fc.nat(), { maxLength: 12 }),
        (names, order) => {
          const registry = createTableControlRegistry();
          const disposers = names.map((name) =>
            registry.register(new FakeTableControl(name)),
          );

          // Array lookup of a test-owned disposer function, not a dynamic object method.
          // nosemgrep: javascript.lang.security.audit.unsafe-dynamic-method
          for (const index of order) disposers[index % disposers.length]?.();

          expect(registry.list().length).toBeGreaterThanOrEqual(0);
          for (const dispose of disposers) dispose();
          expect(registry.list()).toEqual([]);
        },
      ),
    );
  });
});
