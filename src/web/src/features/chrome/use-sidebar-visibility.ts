import { useEffect, useState } from "react";
import { readDesktopOpen, writeDesktopOpen } from "./sidebar-storage";
import { useMediaQuery } from "./use-media-query";

// The `lg` breakpoint: below it the sidebar is an overlay drawer, at or above
// it a panel beside the content.
const MOBILE_QUERY = "(max-width: 1023px)";

/**
 * Everything that decides whether the sidebar is on screen. Below `lg` the
 * sidebar is an overlay drawer whose open state is ephemeral — a link click,
 * a backdrop tap or Escape dismisses it. At `lg` and above it sits beside the
 * content, and only an explicit toggle — persisted to `sessionStorage` —
 * hides it there; a search shortcut reveals it for the moment without
 * changing the stored choice.
 */
export interface SidebarVisibility {
  /** On screen now: the open drawer below `lg`, the panel at `lg` and above. */
  readonly visible: boolean;
  /** The reader's desktop choice (visible unless they collapsed it). */
  readonly desktopVisible: boolean;
  /** The ephemeral mobile drawer state — paints the backdrop. */
  readonly drawerOpen: boolean;
  readonly toggle: () => void;
  readonly reveal: () => void;
  readonly closeDrawer: () => void;
}

/**
 * The sidebar's visibility rules behind one hook — the breakpoint, the
 * ephemeral drawer, the persisted desktop choice and its Escape dismissal.
 *
 * @example
 * const sidebar = useSidebarVisibility();
 * <aside aria-expanded={sidebar.visible} className={visibleClass(sidebar.visible)} />;
 */
export function useSidebarVisibility(): SidebarVisibility {
  const isMobile = useMediaQuery(MOBILE_QUERY);
  const [desktopOpen, setDesktopOpen] = useState<boolean | null>(
    readDesktopOpen,
  );
  const [drawerOpen, setDrawerOpen] = useState(false);

  const desktopVisible = desktopOpen !== false;

  useEffect(() => {
    if (!drawerOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setDrawerOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [drawerOpen]);

  function toggle() {
    if (isMobile) {
      setDrawerOpen((open) => !open);
      return;
    }
    const open = !desktopVisible;
    setDesktopOpen(open);
    writeDesktopOpen(open);
  }

  function reveal() {
    if (isMobile) {
      setDrawerOpen(true);
      return;
    }
    setDesktopOpen(true);
  }

  return {
    visible: isMobile ? drawerOpen : desktopVisible,
    desktopVisible,
    drawerOpen,
    toggle,
    reveal,
    closeDrawer: () => setDrawerOpen(false),
  };
}
