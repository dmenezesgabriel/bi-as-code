import { Outlet } from "@tanstack/react-router";
import { useRef, type ReactNode } from "react";
import type { BiacConfig } from "virtual:biac-config";
import type { NavTree } from "virtual:biac-pages";
import { Button } from "./components/button";
import { PanelLeftIcon } from "./components/icons";
import { AgentThemeStyle } from "./features/agent/agent-theme-style";
import { Breadcrumbs } from "./features/chrome/breadcrumbs";
import { EditPageLink } from "./features/chrome/edit-page-link";
import {
  useFrameHeightReporter,
  useFramed,
} from "./features/chrome/frame-height";
import {
  fixedLanguages,
  useDeclaredLanguages,
} from "./features/chrome/declared-languages";
import { LanguageMenu } from "./features/chrome/language-menu";
import { usePageChrome } from "./features/chrome/page-chrome";
import { PageLanguageProvider } from "./features/chrome/page-language";
import { PrintButton } from "./features/chrome/print-button";
import { PrintModeProvider } from "./features/chrome/print-mode";
import { SidebarNav } from "./features/chrome/sidebar-nav";
import type { ThemeMode } from "./features/chrome/theme";
import { ThemeModeProvider } from "./features/chrome/theme-mode";
import { ThemeToggle } from "./features/chrome/theme-toggle";
import type { DeclaredLanguages, FrameWindow } from "./features/chrome/types";
import type { PageChromeEntry } from "./features/pages/types";
import type { LoadPageSearchDocuments } from "./features/search/types";
import { useLanguage } from "./features/chrome/use-language";
import {
  useSidebarVisibility,
  type SidebarVisibility,
} from "./features/chrome/use-sidebar-visibility";
import { useTheme } from "./features/chrome/use-theme";
import { useWebMcpChromeTools } from "./features/webmcp/webmcp-chrome-tools";
import { cn } from "./lib/cn";

const NO_LANGUAGES = fixedLanguages([]);
const NO_PAGES: readonly PageChromeEntry[] = [];
// Above the sidebar (z-40) so the button stays reachable while it is open.
const FLOATING_TOGGLE = "fixed top-2 left-2 z-50 bg-background shadow-sm";

/**
 * The app chrome wrapping every route: a fixed sidebar nav, a slim header
 * carrying the toggle and breadcrumbs, and the routed page. Sidebar
 * visibility — the breakpoint, the ephemeral drawer, the persisted desktop
 * choice — belongs to `useSidebarVisibility`; the shell only places it.
 * `nav.sidebar: false` in `biac.config.ts` removes the chrome entirely;
 * a page's front-matter `sidebar` and `header` (read off its manifest entry
 * in `pages`) override it piece by piece.
 * `editable` (true only under `biac dev`) adds the header's Edit link;
 * two or more `languages` add the header's language menu;
 * `loadSearchDocuments` adds the sidebar's search box, whose shortcuts
 * reveal a hidden sidebar for the moment — the drawer below `lg`, an
 * unpersisted show at `lg` and above, so a reload keeps the stored choice.
 * Framed by an origin `embed.origins` lists, the shell posts its content's
 * height to that parent; `frame` stands in for the page's own window.
 */
export function AppShell({
  tree,
  site,
  pages = NO_PAGES,
  languages: declaredLanguages = NO_LANGUAGES,
  loadSearchDocuments,
  editable = false,
  frame,
}: {
  tree: NavTree;
  site: BiacConfig;
  pages?: readonly PageChromeEntry[];
  languages?: DeclaredLanguages;
  loadSearchDocuments?: LoadPageSearchDocuments;
  editable?: boolean;
  frame?: FrameWindow;
}) {
  const chrome = usePageChrome(pages, site.nav.sidebar);
  const theme = useTheme(site.theme);
  const languages = useDeclaredLanguages(declaredLanguages);
  const language = useLanguage(languages);
  const sidebar = useSidebarVisibility();
  useWebMcpChromeTools({
    theme: theme.mode,
    language: language.language,
    languages,
    setTheme: theme.choose,
    setLanguage: language.choose,
  });
  const content = useRef<HTMLDivElement>(null);
  useFrameHeightReporter(content, site.embed.origins, frame);
  const framed = useFramed(frame);

  const toggle = chrome.sidebar && (
    <SidebarToggle
      expanded={sidebar.visible}
      onToggle={sidebar.toggle}
      floating={!chrome.header}
      desktopVisible={sidebar.desktopVisible}
    />
  );

  // The sidebar's search box sits inside the language too, so it searches
  // the text the page shows.
  return (
    <ThemeModeProvider mode={theme.mode}>
      <AgentThemeStyle />
      <PageLanguageProvider language={language.language}>
        <PrintModeProvider>
          <div className="min-h-screen bg-background text-foreground">
            <AppSidebar
              shown={chrome.sidebar}
              visibility={sidebar}
              tree={tree}
              siteTitle={site.title}
              loadSearchDocuments={loadSearchDocuments}
            />
            {/* Framed, the viewport is the iframe the host sized from this
              element's height: a viewport-tall minimum would only let it grow. */}
            <div
              ref={content}
              data-app-content=""
              className={contentClass(
                framed,
                chrome.sidebar,
                sidebar.desktopVisible,
              )}
            >
              <AppHeader
                shown={chrome.header}
                toggle={toggle}
                tree={tree}
                editable={editable}
                languages={languages}
                language={language.language}
                onChooseLanguage={language.choose}
                themeMode={theme.mode}
                onToggleTheme={theme.toggle}
              />
              <Outlet />
            </div>
          </div>
        </PrintModeProvider>
      </PageLanguageProvider>
    </ThemeModeProvider>
  );
}

/** The sidebar's chrome: the mobile backdrop and the sliding panel. */
function AppSidebar({
  shown,
  visibility,
  tree,
  siteTitle,
  loadSearchDocuments,
}: {
  shown: boolean;
  visibility: SidebarVisibility;
  tree: NavTree;
  siteTitle: string;
  loadSearchDocuments?: LoadPageSearchDocuments;
}) {
  if (!shown) return null;
  return (
    <>
      {visibility.drawerOpen && (
        <div
          data-testid="sidebar-backdrop"
          data-chrome=""
          aria-hidden
          onClick={visibility.closeDrawer}
          className="fixed inset-0 z-30 bg-overlay lg:hidden"
        />
      )}
      <aside data-chrome="" className={sidebarClass(visibility.visible)}>
        <SidebarNav
          tree={tree}
          siteTitle={siteTitle}
          loadSearchDocuments={loadSearchDocuments}
          onNavigate={visibility.closeDrawer}
          onRevealSearch={visibility.reveal}
        />
      </aside>
    </>
  );
}

/**
 * The page header: breadcrumbs, the optional Edit link and language menu,
 * the theme toggle, and the sidebar toggle. Without a header the shell keeps
 * only the toggle, floating over the content so the drawer stays reachable.
 */
function AppHeader({
  shown,
  toggle,
  tree,
  editable,
  languages,
  language,
  onChooseLanguage,
  themeMode,
  onToggleTheme,
}: {
  shown: boolean;
  toggle: ReactNode;
  tree: NavTree;
  editable: boolean;
  languages: readonly string[];
  language: string | undefined;
  onChooseLanguage: (language: string) => void;
  themeMode: ThemeMode;
  onToggleTheme: () => void;
}) {
  if (!shown) return <>{toggle}</>;
  return (
    <header
      data-chrome=""
      className="sticky top-0 z-20 flex h-12 items-center border-b border-border bg-background px-4"
    >
      {toggle}
      <Breadcrumbs tree={tree} />
      {editable && <EditPageLink />}
      <LanguageMenu
        languages={languages}
        language={language}
        onChoose={onChooseLanguage}
      />
      <PrintButton />
      <ThemeToggle mode={themeMode} onToggle={onToggleTheme} />
    </header>
  );
}

/**
 * The content column's layout: viewport-tall in a tab of its own (framed,
 * the iframe sizes it), padded past the sidebar only while the desktop
 * panel shows.
 */
function contentClass(
  framed: boolean,
  hasSidebar: boolean,
  desktopVisible: boolean,
): string {
  return cn(
    !framed && "min-h-screen",
    hasSidebar && desktopVisible && "lg:pl-72",
  );
}

// A transition runs on the destination state's transition-property: opening
// skips `visibility`, so the search shortcut can focus the box at once;
// closing keeps it, so the sidebar stays visible while it slides out.
function sidebarClass(visible: boolean): string {
  return cn(
    "fixed inset-y-0 left-0 z-40 w-72 border-r border-border bg-sidebar",
    visible
      ? "visible translate-x-0 transition-transform"
      : "invisible -translate-x-full transition-[transform,visibility]",
  );
}

/**
 * The button that shows and hides the sidebar. It belongs to the sidebar,
 * not the header: a page without a header keeps it as a floating button,
 * so the drawer below `lg` stays reachable.
 */
function SidebarToggle({
  expanded,
  onToggle,
  floating,
  desktopVisible,
}: {
  expanded: boolean;
  onToggle: () => void;
  floating: boolean;
  desktopVisible: boolean;
}) {
  return (
    <Button
      data-chrome=""
      aria-label="Toggle sidebar"
      aria-expanded={expanded}
      onClick={onToggle}
      className={cn(
        floating && FLOATING_TOGGLE,
        floating && desktopVisible && "lg:left-74",
      )}
    >
      <PanelLeftIcon />
    </Button>
  );
}
