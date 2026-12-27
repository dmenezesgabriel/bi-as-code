const FLAGS_WITH_VALUE = new Set([
  "--add-reporter",
  "--browser",
  "-c",
  "--config",
  "-g",
  "--grep",
  "-G",
  "--grep-invert",
  "--global-timeout",
  "-j",
  "--workers",
  "--last-failed-file",
  "--max-failures",
  "--output",
  "--project",
  "--repeat-each",
  "--reporter",
  "--retries",
  "--run-agents",
  "--shard",
  "--test-list",
  "--test-list-invert",
  "--timeout",
  "--trace",
  "--tsconfig",
  "--ui-host",
  "--ui-port",
  "--update-source-method",
]);

function excludesStorybook(pattern: string): boolean {
  try {
    return new RegExp(pattern, "i").test("storybook stories");
  } catch {
    return false;
  }
}

function invertsStorybook(args: readonly string[]): boolean {
  for (let i = 0; i < args.length; i++) {
    const arg = args[i] ?? "";
    if (arg === "--") return false;
    if (
      arg.startsWith("--grep-invert=") &&
      excludesStorybook(arg.slice("--grep-invert=".length))
    ) {
      return true;
    }
    if (arg !== "--grep-invert" && arg !== "-G") continue;
    if (excludesStorybook(args[i + 1] ?? "")) return true;
    i++;
  }
  return false;
}

function positionalSpecs(args: readonly string[]): string[] {
  const specs: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const arg = args[i] ?? "";
    if (arg === "--") return [...specs, ...args.slice(i + 1)];
    if (FLAGS_WITH_VALUE.has(arg)) {
      i++;
      continue;
    }
    if (arg.startsWith("-")) continue;
    specs.push(arg);
  }
  return specs;
}

function looksLikeSpecFilter(arg: string): boolean {
  if (/[*+?()[\]|{}]/.test(arg)) return false;
  return /[^/.]\.(spec|test)\.[cm]?[jt]sx?(:\d+){0,2}$/.test(arg);
}

/**
 * True when a Playwright invocation can run storybook-stories.spec.ts and
 * therefore needs the Storybook dev server started by `webServer`.
 *
 * Only storybook-stories.spec.ts visits localhost:6175; skipping Storybook on
 * `--grep-invert="storybook stories"` CI shards and targeted non-storybook
 * specs avoids booting a full Vite dev server that no test touches. Unknown
 * bare arguments (e.g. a value for an optional/future Playwright flag) and
 * invalid or non-matching invert patterns fail safe to `true` so Storybook is
 * never wrongly skipped.
 */
export function needsStorybookServer(
  argv: readonly string[],
  env: Readonly<Record<string, string | undefined>> = {},
): boolean {
  if (env.BIAC_NEED_STORYBOOK === "1") return true;
  if (env.BIAC_NEED_STORYBOOK === "0") return false;

  const testIdx = argv.indexOf("test");
  const args = testIdx >= 0 ? argv.slice(testIdx + 1) : argv.slice(2);
  if (invertsStorybook(args)) return false;

  const specs = positionalSpecs(args);
  if (specs.length === 0) return true;
  if (!specs.every(looksLikeSpecFilter)) return true;
  return specs.some((item) => /storybook/i.test(item));
}
