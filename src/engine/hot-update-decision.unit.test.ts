import { describe, expect, it } from "vitest";
import {
  classifyHotUpdate,
  type HotUpdateOutcome,
} from "./hot-update-decision.js";
import { projectPaths } from "./project-paths.js";

const paths = projectPaths("/site");

type Row = [
  file: string,
  changeType: "create" | "update" | "delete",
  environmentName: string,
  expected: HotUpdateOutcome,
];

describe("classifyHotUpdate", () => {
  it.each<Row>([
    // The project config is one file every module depends on: a full reload.
    ["/site/biac.config.ts", "update", "client", "project-file-reload"],
    ["/site/biac.config.ts", "create", "server", "project-file-reload"],
    ["/site/biac.config.ts", "delete", "client", "project-file-reload"],
    // Creating or deleting translations.yaml changes which keys exist.
    ["/site/translations.yaml", "create", "client", "project-file-reload"],
    ["/site/translations.yaml", "delete", "server", "project-file-reload"],
    // An edit keeps the key set and hot-updates the modules that read it.
    ["/site/translations.yaml", "update", "client", "translations-update"],
    ["/site/translations.yaml", "update", "server", "translations-update"],
    // A data change refreshes watched queries in the client environment only.
    ["/site/data/orders.csv", "update", "client", "data-file"],
    ["/site/data/deep/orders.csv", "create", "client", "data-file"],
    ["/site/data/orders.csv", "update", "server", "ignore"],
    // A created fragment repairs a page that failed without it: a full
    // reload, because a page that never read the file has no edge to it.
    ["/site/partials/note.md", "create", "client", "project-file-reload"],
    [
      "/site/partials/deep/footer.mdx",
      "create",
      "server",
      "project-file-reload",
    ],
    // An edit or a delete reaches the pages that inlined the fragment through
    // vite's own graph, so nothing here re-transforms every page.
    ["/site/partials/note.md", "update", "client", "ignore"],
    ["/site/partials/note.md", "delete", "client", "ignore"],
    ["/site/partials/note.txt", "create", "client", "ignore"],
    ["/site/partials-extra/note.md", "create", "client", "ignore"],
    // A component is the other include kind and answers the same way: a
    // created one repairs a page that failed on it, and an edit or a delete
    // reaches the page that called it through vite's own graph.
    ["/site/components/KpiCard.md", "create", "client", "project-file-reload"],
    ["/site/components/KpiCard.md", "create", "server", "project-file-reload"],
    [
      "/site/components/deep/Spark.mdx",
      "create",
      "client",
      "project-file-reload",
    ],
    ["/site/components/KpiCard.md", "update", "client", "ignore"],
    ["/site/components/KpiCard.md", "delete", "client", "ignore"],
    ["/site/components/KpiCard.txt", "create", "client", "ignore"],
    ["/site/components-extra/KpiCard.md", "create", "client", "ignore"],
    // A page change invalidates the search module and maybe the manifest.
    ["/site/pages/index.md", "update", "client", "page-file"],
    ["/site/pages/deep/notes.mdx", "create", "client", "page-file"],
    ["/site/pages/index.md", "delete", "server", "page-file"],
    // Everything else is none of the pipeline's business.
    ["/site/README.md", "update", "client", "ignore"],
    ["/site/other/biac.config.ts", "update", "client", "ignore"],
    ["/site/data-extra/orders.csv", "update", "client", "ignore"],
    ["/site/other/index.md", "update", "client", "ignore"],
  ])(
    "classifies %s (%s, %s) as %s",
    (file, changeType, environmentName, expected) => {
      expect(
        classifyHotUpdate({ file, changeType, environmentName, paths }),
      ).toBe(expected);
    },
  );
});
