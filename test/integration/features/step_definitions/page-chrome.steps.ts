import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Given, Then, When } from "@cucumber/cucumber";
// .ts specifiers, not .js — Node's type stripping resolves the real files.
import { eventually, getOk } from "../../../lib/http.ts";
import { rewriteUntilServerLogs } from "../../../lib/write-until-logged.ts";
import type { SearchDocumentSets } from "../../../../src/engine/types.ts";
import {
  startShippedWorld,
  startWorldServer,
  worldProjectRoot,
  worldServer,
} from "./dev-world.ts";

// Same @id/ rule as dev-server.steps.ts — join onto a base ending in "/".
const MANIFEST_URL = "@id/virtual:biac-pages";
const CONFIG_URL = "@id/virtual:biac-config";
const SEARCH_URL = "@id/virtual:biac-search";
const ALLOCATION_PAGE = "pages/nested/allocation.md";

Given("the shipped example project", () => {
  startShippedWorld("biac-chrome-");
});

When("biac dev serves it", async () => {
  await startWorldServer();
});

Then(
  "the manifest module serves the nav tree with titles, positions, icons and the titled nested group",
  async () => {
    const code = await getOk(`${worldServer().url}${MANIFEST_URL}`);
    // Entries carry the fm nav fields the tree was built from.
    assert.match(code, /route: "\/nested\/page".*sidebarPosition: 1/);
    assert.match(code, /route: "\/nested\/allocation".*sidebarPosition: 2/);
    // Region detail precedes Allocation despite alphabetical order —
    // sidebar_position wins. Allocation has no fm title, so its nav
    // label is the deslugified file name, and it names no icon.
    assert.match(
      code,
      /"rootPages":\[\{"name":"Orders overview","href":"\/","icon":"house"\},\{"name":"Cross-filter at scale","href":"\/crossfilter-scale","icon":"filter"\},\{"name":"Dimension grid","href":"\/dimension-grid","icon":"table"\},\{"name":"Expression refs","href":"\/expression-refs","icon":"table"\},\{"name":"Orders dashboard","href":"\/orders-dashboard","icon":"layout-dashboard"\},\{"name":"Printable report","href":"\/printable-report","icon":"file"\},\{"name":"Quarterly review","href":"\/quarterly-review","icon":"chart-line"\},\{"name":"Regional orders","href":"\/regional-orders","icon":"map"\},\{"name":"Reusable components","href":"\/reusable-components","icon":"package"\},\{"name":"Revenue by country","href":"\/revenue-map","icon":"globe"\},{"name":"Warehouse","href":"\/warehouse","icon":"warehouse"\},\{"name":"Weekly orders","href":"\/weekly-orders","icon":"chart-column"\},\{"name":"Weekly revenue \(embed\)","href":"\/embed-weekly-revenue","icon":"chart-line"\},\{"name":"Weekly review","href":"\/weekly-review","icon":"calendar"\}\]/,
    );
    assert.match(
      code,
      /"directories":\[\{"id":"nested","name":"Breakdowns","pages":\[\{"name":"Region detail","href":"\/nested\/page","icon":"map-pin"\},\{"name":"Allocation","href":"\/nested\/allocation"\}\]\}\]/,
    );
  },
);

Then(
  "the config module serves the configured title and page layout",
  async () => {
    const code = await getOk(`${worldServer().url}${CONFIG_URL}`);
    assert.match(code, /"title":"biac"/);
    assert.match(code, /"sidebar":true/);
    assert.match(
      code,
      /"layout":\{"page_width":"article","cards":false,"table_of_contents":true,"table_of_contents_label":"On this page"\}/,
    );
  },
);

Then(
  "the HTML shell wires the pre-paint theme script and the favicon",
  async () => {
    const html = await getOk(worldServer().url);
    assert.match(html, /__BIAC_THEME__="system"/);
    assert.match(html, /href="\/favicon\.svg"/);
  },
);

Then("the favicon serves", async () => {
  const res = await fetch(`${worldServer().url}favicon.svg`);
  assert.equal(res.status, 200);
});

/** Rewrites the project's `biac.config.ts` until the dev server logs its reload. */
async function rewriteConfigUntilServerLogs(source: string): Promise<string> {
  return rewriteUntilServerLogs({
    rewrite: () =>
      writeFileSync(join(worldProjectRoot(), "biac.config.ts"), source),
    log: worldServer().log,
    loggedPath: "biac.config.ts",
    attemptMs: 3_000,
    timeoutMs: 20_000,
  });
}

When('I rename the site to "ACME" in biac.config.ts', async () => {
  await rewriteConfigUntilServerLogs('export default { title: "ACME" };\n');
});

Then("the config module serves the new title", async () => {
  await eventually(async () =>
    (await getOk(`${worldServer().url}${CONFIG_URL}`)).includes('"ACME"'),
  );
});

When('I title the nested folder "Planning" in biac.config.ts', async () => {
  await rewriteConfigUntilServerLogs(
    'export default { directories: { "pages/nested": { title: "Planning" } } };\n',
  );
});

Then('the manifest module names the nested folder "Planning"', async () => {
  await eventually(async () =>
    (await getOk(`${worldServer().url}${MANIFEST_URL}`)).includes(
      '"id":"nested","name":"Planning"',
    ),
  );
});

When("I brand the primary colour in biac.config.ts", async () => {
  await rewriteConfigUntilServerLogs(
    'export default { brand: { colors: { primary: { light: "#154886", dark: "#60a5fa" } } } };\n',
  );
});

Then("the HTML shell sets the brand colours in the body", async () => {
  await eventually(async () =>
    /<body>\s*<style>:root,\n\.light \{\n {2}--primary: #154886;/.test(
      await getOk(worldServer().url),
    ),
  );
});

When("I set a brand palette in biac.config.ts", async () => {
  await rewriteConfigUntilServerLogs(
    'export default { brand: { palette: { light: ["#1e40af"], dark: ["#60a5fa"] } } };\n',
  );
});

Then("the HTML shell sets the first series colour in the body", async () => {
  await eventually(async () =>
    /<body>\s*<style>:root,\n\.light \{\n {2}--chart-1: #1e40af;/.test(
      await getOk(worldServer().url),
    ),
  );
});

When("I set a brand scale in biac.config.ts", async () => {
  await rewriteConfigUntilServerLogs(
    'export default { brand: { scale: { light: ["#1e40af"], dark: ["#0a0a0a", "#60a5fa"] } } };\n',
  );
});

Then("the HTML shell sets the heatmap ramp in the body", async () => {
  await eventually(async () =>
    /<body>\s*<style>[^<]*\.dark \{\n {2}--chart-scale: #0a0a0a, #60a5fa;/.test(
      await getOk(worldServer().url),
    ),
  );
});

When(
  "I set a brand background under its contrast floor in biac.config.ts",
  async () => {
    await rewriteConfigUntilServerLogs(
      'export default {\n  brand: { colors: { background: { light: "#fdf6e3", dark: "#0a0a0a" } } },\n};\n',
    );
  },
);

Then(
  "the HTML shell fails naming the colour, its floor and its line",
  async () => {
    await eventually(async () => {
      const res = await fetch(worldServer().url);
      const html = await res.text();
      return (
        res.status === 500 &&
        html.includes(
          "Invalid biac.config.ts:2:36 — brand.colors.background.light: #fdf6e3 against --chart-4 #cc79a7 measures 2.83:1, expected at least 3:1 (WCAG 2.2 SC 1.4.11)",
        )
      );
    });
  },
);

Then("the server stops on SIGINT", async () => {
  assert.equal(await worldServer().stop(), 0);
});

Then(
  "the search module serves Allocation with its body word {string}",
  async (word: string) => {
    const code = await getOk(`${worldServer().url}${SEARCH_URL}`);
    assert.match(
      code,
      // Cucumber assertion interpolates a fixed step word from the feature file.
      // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp
      new RegExp(
        `\\{"id":"/nested/allocation","title":"Allocation","text":"[^"]*${word}`,
      ),
    );
  },
);

/** The served search documents, one set per declared language. */
async function servedSearchSets(): Promise<SearchDocumentSets> {
  const code = await getOk(`${worldServer().url}${SEARCH_URL}`);
  const json = /Object\.assign\(store, (.*)\);/.exec(code)?.[1];
  assert.ok(json, `expected "Object.assign(store, {...});" in ${code}`);
  return JSON.parse(json) as SearchDocumentSets;
}

Then(
  "the {string} search documents name Weekly review with {string}",
  async (language: string, word: string) => {
    const sets = await servedSearchSets();
    const review = sets.byLanguage[language]?.find(
      (document) => document.title === "Weekly review",
    );
    // Cucumber assertion interpolates a fixed step word from the feature file.
    // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp
    assert.match(review?.text ?? "", new RegExp(word));
  },
);

Then(
  "the search module serves Allocation with the keyword {string}",
  async (keyword: string) => {
    await eventually(async () => {
      const sets = await servedSearchSets();
      const allocation = sets.byLanguage[sets.languages[0] ?? ""]?.find(
        (document) => document.id === "/nested/allocation",
      );
      return allocation?.keywords === keyword;
    });
  },
);

When("I set {string} in the Allocation page's front-matter", (line: string) => {
  const file = join(worldProjectRoot(), ALLOCATION_PAGE);
  const source = readFileSync(file, "utf8");
  writeFileSync(file, source.replace("---\n", `---\n${line}\n`));
});

Then(
  "the Allocation page module fails naming {string}",
  async (message: string) => {
    const url = `${worldServer().url}@fs${worldProjectRoot()}/${ALLOCATION_PAGE}?import`;
    await eventually(async () => (await getOk(url)).includes(message));
  },
);
