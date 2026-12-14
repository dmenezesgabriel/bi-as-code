import { beforeAll, describe, expect, it } from "vitest";
import fc from "fast-check";
import { loadBiacConfig } from "./biac-config.js";
import { configModuleSource } from "./config-module.js";
import type { BiacConfig } from "../contract/config.js";
import type { DeclaredSource, ProjectConfig } from "./types.js";

const NO_PROJECT = "/nonexistent-biac-project";

const sourceName = fc.oneof(
  fc.constant("__proto__"),
  fc.string({ minLength: 1, maxLength: 20 }),
);

const secretToken = fc
  .string({ minLength: 6, maxLength: 16, unit: "grapheme-ascii" })
  .map((value) => `s${value.replace(/[^A-Za-z0-9]/g, "x")}s`);

const browserUrl = fc.constantFrom(
  "https://data.example.com/w.duckdb",
  "https://data.example.com/w.duckdb?token=abc",
  "data/warehouse.duckdb",
);

interface SourceSpec {
  readonly name: string;
  readonly source: DeclaredSource;
  readonly secret?: string;
}

const sourceSpec = fc
  .tuple(
    sourceName,
    fc.oneof(
      browserUrl.map((url) => ({ kind: "browser" as const, url })),
      fc
        .tuple(secretToken, secretToken, secretToken)
        .map(([username, password, schema]) => ({
          kind: "postgres" as const,
          username,
          password,
          schema,
        })),
    ),
  )
  .map(([name, spec]): SourceSpec => {
    if (spec.kind === "browser") {
      return { name, source: { url: spec.url } };
    }
    return {
      name,
      source: {
        postgres: {
          url: `postgres://${spec.username}:${spec.password}@db.example.com:5432/warehouse`,
          schema: spec.schema,
        },
      },
      secret: spec.password,
    };
  });

describe("configModuleSource source projection invariants", () => {
  let base: ProjectConfig;

  beforeAll(async () => {
    base = await loadBiacConfig(NO_PROJECT);
  });

  function servedConfig(specs: readonly SourceSpec[]): {
    serialized: string;
    config: BiacConfig;
  } {
    const sources: Record<string, DeclaredSource> = Object.create(null);
    for (const spec of specs) sources[spec.name] = spec.source;
    const serialized = configModuleSource({ ...base, sources });
    const config = JSON.parse(/= (.*);/.exec(serialized)![1]!) as BiacConfig;
    return { serialized, config };
  }

  it("projects each postgres source to its own encoded snapshot path and hides credentials", () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(sourceSpec, {
          minLength: 1,
          maxLength: 5,
          selector: (spec) => spec.name,
        }),
        (specs) => {
          const { serialized, config } = servedConfig(specs);

          expect(serialized).not.toContain("postgres://");
          expect(serialized).not.toContain("postgresql://");
          expect(serialized).not.toContain('"postgres"');
          expect(serialized).not.toContain('"schema"');
          for (const spec of specs) {
            expect(config.sources[spec.name]).toEqual(
              "postgres" in spec.source
                ? {
                    url: `__biac/sources/${encodeURIComponent(spec.name)}.duckdb`,
                  }
                : { url: spec.source.url },
            );
            expect(Object.keys(config.sources[spec.name]!)).toEqual(["url"]);
            if (spec.secret !== undefined) {
              expect(serialized).not.toContain(spec.secret);
            }
          }
        },
      ),
    );
  });
});
