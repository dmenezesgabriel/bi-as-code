import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { chromeWebMcpTools } from "./chrome-webmcp-tools";
import { FakeChromeControl, toolNamed } from "./webmcp.fixture";

const languageCodes = fc.uniqueArray(fc.stringMatching(/^[a-z]{2}$/), {
  maxLength: 5,
});

const themeMode = fc.constantFrom("light", "dark");

/** The declared list as the error text names it. */
function quotedList(languages: readonly string[]): string {
  return languages.map((language) => JSON.stringify(language)).join(", ");
}

describe("chrome tools — properties", () => {
  it("registers the language tool exactly where the menu shows, closed to the declared list", () => {
    fc.assert(
      fc.property(languageCodes, (languages) => {
        const tools = chromeWebMcpTools(
          new FakeChromeControl({ theme: "light", languages }),
        );

        if (languages.length < 2) {
          expect(tools.map((tool) => tool.name)).toEqual([
            "read_chrome",
            "set_theme",
          ]);
          return;
        }
        expect(tools.map((tool) => tool.name)).toEqual([
          "read_chrome",
          "set_theme",
          "set_language",
        ]);
        expect(tools[2]?.inputSchema).toMatchObject({
          properties: { language: { enum: languages } },
        });
      }),
    );
  });

  it("accepts every declared language and answers with it", () => {
    fc.assert(
      fc.property(languageCodes, (languages) => {
        fc.pre(languages.length >= 2);
        const port = new FakeChromeControl({ theme: "light", languages });
        const chosen = languages[languages.length - 1];
        if (chosen === undefined) return;

        const applied = toolNamed(
          chromeWebMcpTools(port),
          "set_language",
        ).execute({ language: chosen });

        expect(port.languageCalls).toEqual([chosen]);
        expect(applied).toEqual({
          theme: "light",
          language: chosen,
          languages,
        });
      }),
    );
  });

  it("refuses every undeclared language, naming all declared ones, without changing anything", () => {
    fc.assert(
      fc.property(
        languageCodes,
        fc.stringMatching(/^[a-z]{2}$/),
        (languages, request) => {
          fc.pre(languages.length >= 2 && !languages.includes(request));
          const port = new FakeChromeControl({ theme: "light", languages });
          const tool = toolNamed(chromeWebMcpTools(port), "set_language");

          let message = "";
          try {
            tool.execute({ language: request });
          } catch (error) {
            message = (error as Error).message;
          }

          expect(message).toContain(`expected one of ${quotedList(languages)}`);
          expect(message).toContain(JSON.stringify(request));
          expect(port.languageCalls).toEqual([]);
        },
      ),
    );
  });

  it("reads the page's state without calling either mutator", () => {
    fc.assert(
      fc.property(languageCodes, themeMode, (languages, theme) => {
        const port = new FakeChromeControl({ theme, languages });

        const read = toolNamed(chromeWebMcpTools(port), "read_chrome").execute(
          {},
        );

        expect(read).toEqual({ theme, languages });
        expect([...port.themeCalls, ...port.languageCalls]).toEqual([]);
      }),
    );
  });

  it("applies every theme mode once and answers with the resolved one", () => {
    fc.assert(
      fc.property(languageCodes, themeMode, (languages, mode) => {
        const port = new FakeChromeControl({ theme: "light", languages });

        const applied = toolNamed(chromeWebMcpTools(port), "set_theme").execute(
          { mode },
        );

        expect(port.themeCalls).toEqual([mode]);
        expect(applied).toMatchObject({ theme: mode });
      }),
    );
  });

  it("refuses every string that is not a theme mode, without switching", () => {
    fc.assert(
      fc.property(
        fc.string().filter((value) => value !== "light" && value !== "dark"),
        (mode) => {
          const port = new FakeChromeControl({
            theme: "light",
            languages: ["en", "fr"],
          });

          expect(() =>
            toolNamed(chromeWebMcpTools(port), "set_theme").execute({ mode }),
          ).toThrow(/expected one of "light", "dark"/);
          expect(port.themeCalls).toEqual([]);
        },
      ),
    );
  });
});
