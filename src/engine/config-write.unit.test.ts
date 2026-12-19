import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  cleanupProjects,
  makeTempProject,
  writeProjectFile,
} from "../../test/lib/temp-project.js";
import type { BrandTheme } from "./types.js";
import { rewriteConfigSource, writeThemeToConfig } from "./config-write.js";

afterEach(() => {
  cleanupProjects();
});

const BRAND: BrandTheme = {
  colors: { primary: { light: "#154886", dark: "#60a5fa" } },
  palette: {},
  scale: {},
  fonts: {},
};

const CONFIG_SOURCE = `// project theme lives below
export default {
  title: "Site", // keep this comment
  theme: "system",
  brand: { colors: {} },
  // trailing config note
};
`;

describe("rewriteConfigSource — replacing initializers", () => {
  it("replaces only the theme value and preserves every other byte", () => {
    const next = rewriteConfigSource(CONFIG_SOURCE, { theme: "dark" });

    expect(next).toBe(
      CONFIG_SOURCE.replace('theme: "system"', 'theme: "dark"'),
    );
  });

  it("replaces the brand initializer with the validated brand literal", () => {
    const next = rewriteConfigSource(CONFIG_SOURCE, { brand: BRAND });

    expect(next).toBe(
      CONFIG_SOURCE.replace(
        "brand: { colors: {} }",
        `brand: ${JSON.stringify(BRAND)}`,
      ),
    );
  });

  it("keeps the trailing comment after a value and the comma before it", () => {
    const source = 'export default { theme: "light" /* keep */ };\n';

    const next = rewriteConfigSource(source, { theme: "dark" });

    expect(next).toBe('export default { theme: "dark" /* keep */ };\n');
  });

  it("ignores target keys spelled in comments and strings", () => {
    const source = `// theme: "light"
export default {
  title: "theme: dark } brand: {}",
  /* brand: { colors: {} } */
  theme: "system",
};
`;

    const next = rewriteConfigSource(source, { theme: "dark" });

    expect(next).toContain('title: "theme: dark } brand: {}"');
    expect(next).toContain("/* brand: { colors: {} } */");
    expect(next).toContain('  theme: "dark",');
  });

  it.each([
    [
      "satisfies",
      'export default { theme: "light" } satisfies object;\n',
      "satisfies object;\n",
    ],
    [
      "as const",
      'export default { theme: "light" } as const;\n',
      "as const;\n",
    ],
    ["parentheses", 'export default ({ theme: "light" });\n', ");\n"],
  ])("rewrites through %s syntax", (_case, source, suffix) => {
    const next = rewriteConfigSource(source, { theme: "dark" });

    expect(next).toContain('theme: "dark"');
    expect(next.endsWith(suffix)).toBe(true);
  });
});

describe("rewriteConfigSource — inserting missing properties", () => {
  it("inserts a missing theme before the closing brace on a new line", () => {
    const source = `// header
export default {
  title: "Site",
};
`;

    const next = rewriteConfigSource(source, { theme: "dark" });

    expect(next).toBe(`// header
export default {
  title: "Site",
  theme: "dark",
};
`);
  });

  it("adds a comma after an existing last property that lacked one", () => {
    const source = `export default {
  title: "Site"
};
`;

    const next = rewriteConfigSource(source, { theme: "dark" });

    expect(next).toBe(`export default {
  title: "Site",
  theme: "dark"
};
`);
  });

  it("keeps a trailing comment attached to the last property when adding a comma", () => {
    const source = `export default {
  title: "Site" // keep
};
`;

    const next = rewriteConfigSource(source, { theme: "dark" });

    expect(next).toContain('title: "Site", // keep');
    expect(next).toContain('  theme: "dark"');
  });

  it("inserts into single-line objects and empty objects", () => {
    expect(
      rewriteConfigSource('export default { title: "Site" };\n', {
        theme: "dark",
      }),
    ).toBe('export default { title: "Site", theme: "dark" };\n');
    expect(rewriteConfigSource("export default {};\n", { theme: "dark" })).toBe(
      'export default { theme: "dark" };\n',
    );
  });

  it("inserts both missing theme and brand in one write", () => {
    const source = 'export default {\n  title: "Site",\n};\n';

    const next = rewriteConfigSource(source, {
      theme: "dark",
      brand: BRAND,
    });

    expect(next).toBe(
      `export default {\n  title: "Site",\n  theme: "dark",\n  brand: ${JSON.stringify(BRAND)},\n};\n`,
    );
  });
});

describe("rewriteConfigSource — refusals", () => {
  it("names the requested property when the default export is not an object literal", () => {
    const source =
      'const config = { theme: "light" };\nexport default config;\n';

    expect(() => rewriteConfigSource(source, { theme: "dark" })).toThrow(
      /can't|default-exported object literal/i,
    );
    expect(() => rewriteConfigSource(source, { brand: BRAND })).toThrow(
      /brand/,
    );
  });

  it("refuses a default export that is missing", () => {
    expect(() =>
      rewriteConfigSource('export const theme = "light";\n', { theme: "dark" }),
    ).toThrow(/theme/);
  });
});

describe("writeThemeToConfig", () => {
  it("writes the file atomically and returns the loaded config", async () => {
    const root = makeTempProject("biac-config-write-");
    const file = join(root, "biac.config.ts");
    writeProjectFile(root, "biac.config.ts", CONFIG_SOURCE);

    const config = await writeThemeToConfig(file, {
      theme: "dark",
      brand: BRAND,
    });

    expect(config.theme).toBe("dark");
    expect(config.brand).toEqual(BRAND);
    const text = readFileSync(file, "utf8");
    expect(text).toContain("// project theme lives below");
    expect(text).toContain('title: "Site", // keep this comment');
    expect(text).toContain('theme: "dark"');
    expect(text).toContain(`brand: ${JSON.stringify(BRAND)}`);
    expect(readdirSync(root)).toEqual(["biac.config.ts"]);
  });

  it("refuses a missing config file without creating it", async () => {
    const root = makeTempProject("biac-config-write-");
    const file = join(root, "biac.config.ts");

    await expect(writeThemeToConfig(file, { theme: "dark" })).rejects.toThrow(
      /biac\.config\.ts/,
    );
    expect(readdirSync(root)).toEqual([]);
  });

  it("refuses a non-literal config and leaves the file untouched", async () => {
    const root = makeTempProject("biac-config-write-");
    const file = join(root, "biac.config.ts");
    const source = "export default makeConfig();\n";
    writeProjectFile(root, "biac.config.ts", source);

    await expect(writeThemeToConfig(file, { theme: "dark" })).rejects.toThrow(
      /theme/,
    );
    expect(readFileSync(file, "utf8")).toBe(source);
    expect(readdirSync(root)).toEqual(["biac.config.ts"]);
  });

  it("validates the rewritten source before writing and leaves the file untouched on error", async () => {
    const root = makeTempProject("biac-config-write-");
    const file = join(root, "biac.config.ts");
    const source = 'export default { title: "Site" };\n';
    writeProjectFile(root, "biac.config.ts", source);

    await expect(
      writeThemeToConfig(file, {
        brand: {
          ...BRAND,
          colors: { primary: { light: "#fdf6e3", dark: "#60a5fa" } },
        },
      }),
    ).rejects.toThrow(/brand\.colors\.primary\.light/);
    expect(readFileSync(file, "utf8")).toBe(source);
    expect(readdirSync(root)).toEqual(["biac.config.ts"]);
  });
});
