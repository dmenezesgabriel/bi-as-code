const FLAGS_WITH_VALUE = new Set([
  "-c",
  "--config",
  "-g",
  "--grep",
  "--grep-invert",
  "-j",
  "--workers",
  "--shard",
  "--reporter",
  "--project",
  "--retries",
  "--output",
  "--timeout",
  "--repeat-each",
  "--max-failures",
  "--global-timeout",
]);

function invertsStorybook(args: readonly string[]): boolean {
  for (let i = 0; i < args.length; i++) {
    const arg = args[i] ?? "";
    if (arg === "--") return false;
    if (arg.startsWith("--grep-invert=")) {
      return /storybook/i.test(arg.slice("--grep-invert=".length));
    }
    if (arg === "--grep-invert") {
      return /storybook/i.test(args[i + 1] ?? "");
    }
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

/**
 * True when a Playwright invocation can run storybook-stories.spec.ts and
 * therefore needs the Storybook dev server started by `webServer`.
 *
 * Only storybook-stories.spec.ts visits localhost:6175; skipping Storybook on
 * `--grep-invert="storybook stories"` CI shards and targeted non-storybook
 * specs avoids booting a full Vite dev server that no test touches.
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
  return specs.some((item) => /storybook/i.test(item));
}
