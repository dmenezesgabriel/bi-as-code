import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { searchWebMcpTools } from "./search-webmcp-tools";
import { FakeSearchPort, toolNamed } from "./webmcp.fixture";

const match = fc.record({ id: fc.string(), title: fc.string() });

describe("searchWebMcpTools — properties", () => {
  it("types any text once and answers it with the port's matches as routes", async () => {
    await fc.assert(
      fc.asyncProperty(fc.string(), fc.array(match), async (query, matches) => {
        const port = new FakeSearchPort(matches);
        const tool = toolNamed(searchWebMcpTools(port), "search_pages");

        const answer = await tool.execute({ query });

        expect(port.queries).toEqual([query]);
        expect(answer).toEqual({
          query,
          results: matches.map(({ id, title }) => ({ route: id, title })),
        });
      }),
    );
  });

  it("passes any port failure through instead of answering no matches", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.string(),
        fc.string({ minLength: 1 }),
        async (query, message) => {
          const port = new FakeSearchPort();
          port.fail(new Error(message));
          const tool = toolNamed(searchWebMcpTools(port), "search_pages");

          await expect(tool.execute({ query })).rejects.toThrow(message);
        },
      ),
    );
  });

  it("refuses any non-string query without typing it", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.oneof(
          fc.integer(),
          fc.boolean(),
          fc.constant(null),
          fc.array(fc.string()),
          fc.dictionary(fc.string(), fc.string()),
        ),
        async (query) => {
          const port = new FakeSearchPort();
          const tool = toolNamed(searchWebMcpTools(port), "search_pages");

          await expect(tool.execute({ query })).rejects.toThrow(
            /expected a string/,
          );
          expect(port.queries).toEqual([]);
        },
      ),
    );
  });
});
