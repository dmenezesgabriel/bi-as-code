import type { Preview } from "@storybook/react-vite";
import { configure } from "storybook/test";
import { cn } from "../src/lib/cn";
import type { ThemeMode } from "../src/features/chrome/theme";
import { ThemeModeProvider } from "../src/features/chrome/theme-mode";

// findBy/waitFor inside plays default to a 1s timeout, sized for unit tests.
// In a dev-server iframe mounting story after story, data can land a beat
// later than that and the play reports a missing element that simply
// arrived late.
configure({ asyncUtilTimeout: 4_000 });

// Same entries main.tsx imports: without styles.css the iframe has no
// Tailwind CSS at all and utilities render with browser-default styles, and
// without fonts.css stories paint in the fallback face.
import "../src/fonts.css";
import "../src/styles.css";

// Load the self-hosted faces before a story renders. A face that swaps in
// mid-play re-lays out whatever the story measures, so a play that reads a
// box before the swap and again after it sees two different boxes.
const loaders = [
  async (): Promise<Record<string, never>> => {
    await Promise.all([
      document.fonts.load("16px Geist"),
      document.fonts.load("16px Geist Mono"),
    ]);
    return {};
  },
];

const preview: Preview = {
  loaders,
  parameters: {
    layout: "fullscreen",
  },
  // Dark mode is class-strategy (`@custom-variant dark` in styles.css and
  // `useTheme` toggles `.dark` on <html>), so a toolbar global that toggles
  // the class on the canvas wrapper exercises both themes per story.
  globalTypes: {
    theme: {
      toolbar: {
        title: "Theme",
        items: [
          { value: "light", title: "Light" },
          { value: "dark", title: "Dark" },
        ],
        dynamicTitle: true,
      },
    },
  },
  initialGlobals: {
    theme: "light",
  },
  decorators: [
    (Story, context) => {
      const mode: ThemeMode =
        context.globals.theme === "dark" ? "dark" : "light";
      // The class covers CSS tokens; the provider covers JS readers of the
      // mode (CodeMirror's theme, echarts). Without both, a dark story shows
      // light-token chrome around a dark surface.
      return (
        <ThemeModeProvider mode={mode}>
          <div
            className={cn(
              "min-h-screen w-full bg-background px-6 py-6 text-foreground",
              mode === "dark" && "dark",
            )}
          >
            <Story />
          </div>
        </ThemeModeProvider>
      );
    },
  ],
};

export default preview;
