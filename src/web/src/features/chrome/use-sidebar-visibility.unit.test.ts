import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { stubMatchMedia } from "./match-media.stub";
import { useSidebarVisibility } from "./use-sidebar-visibility";

const DESKTOP_OPEN_KEY = "biac.sidebar.open";

function pressEscape(): void {
  act(() => {
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
  });
}

beforeEach(() => {
  window.sessionStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("useSidebarVisibility — at lg and above", () => {
  it("starts visible with no stored choice", () => {
    stubMatchMedia(false);

    const { result } = renderHook(() => useSidebarVisibility());

    expect(result.current.visible).toBe(true);
    expect(result.current.desktopVisible).toBe(true);
    expect(result.current.drawerOpen).toBe(false);
  });

  it("hides on toggle and persists the collapsed choice", () => {
    stubMatchMedia(false);
    const { result } = renderHook(() => useSidebarVisibility());

    act(() => result.current.toggle());

    expect(result.current.visible).toBe(false);
    expect(result.current.desktopVisible).toBe(false);
    expect(window.sessionStorage.getItem(DESKTOP_OPEN_KEY)).toBe("false");
  });

  it("shows again on a second toggle and persists that choice too", () => {
    stubMatchMedia(false);
    const { result } = renderHook(() => useSidebarVisibility());
    act(() => result.current.toggle());

    act(() => result.current.toggle());

    expect(result.current.visible).toBe(true);
    expect(window.sessionStorage.getItem(DESKTOP_OPEN_KEY)).toBe("true");
  });

  it("restores a persisted collapse", () => {
    stubMatchMedia(false);
    window.sessionStorage.setItem(DESKTOP_OPEN_KEY, "false");

    const { result } = renderHook(() => useSidebarVisibility());

    expect(result.current.visible).toBe(false);
  });

  it("reveals a collapsed panel without persisting it", () => {
    stubMatchMedia(false);
    window.sessionStorage.setItem(DESKTOP_OPEN_KEY, "false");
    const { result } = renderHook(() => useSidebarVisibility());

    act(() => result.current.reveal());

    expect(result.current.visible).toBe(true);
    expect(window.sessionStorage.getItem(DESKTOP_OPEN_KEY)).toBe("false");
  });
});

describe("useSidebarVisibility — below lg", () => {
  it("starts closed even when the stored desktop choice is open", () => {
    stubMatchMedia(true);
    window.sessionStorage.setItem(DESKTOP_OPEN_KEY, "true");

    const { result } = renderHook(() => useSidebarVisibility());

    expect(result.current.visible).toBe(false);
    expect(result.current.drawerOpen).toBe(false);
  });

  it("opens and closes the drawer without touching the stored desktop choice", () => {
    stubMatchMedia(true);
    const { result } = renderHook(() => useSidebarVisibility());

    act(() => result.current.toggle());
    expect(result.current.drawerOpen).toBe(true);
    expect(result.current.visible).toBe(true);

    act(() => result.current.closeDrawer());
    expect(result.current.visible).toBe(false);
    expect(window.sessionStorage.getItem(DESKTOP_OPEN_KEY)).toBeNull();
  });

  it("reveals the drawer for a search shortcut", () => {
    stubMatchMedia(true);
    const { result } = renderHook(() => useSidebarVisibility());

    act(() => result.current.reveal());

    expect(result.current.visible).toBe(true);
  });

  it("closes an open drawer on Escape", () => {
    stubMatchMedia(true);
    const { result } = renderHook(() => useSidebarVisibility());
    act(() => result.current.toggle());

    pressEscape();

    expect(result.current.drawerOpen).toBe(false);
  });

  it("leaves Escape alone while the drawer is closed", () => {
    stubMatchMedia(true);
    const { result } = renderHook(() => useSidebarVisibility());

    pressEscape();

    expect(result.current.visible).toBe(false);
  });

  it("stops listening for Escape once it unmounts", () => {
    stubMatchMedia(true);
    const remove = vi.spyOn(window, "removeEventListener");
    const { result, unmount } = renderHook(() => useSidebarVisibility());
    act(() => result.current.toggle());

    unmount();

    expect(remove).toHaveBeenCalledWith("keydown", expect.any(Function));
  });
});

describe("useSidebarVisibility — crossing the breakpoint", () => {
  it("opens on desktop even when the drawer was open on mobile", () => {
    const mql = stubMatchMedia(true);
    const { result } = renderHook(() => useSidebarVisibility());
    act(() => result.current.toggle());

    act(() => mql.setMatches(false));

    expect(result.current.visible).toBe(true);
  });

  it("keeps a stored desktop collapse across a visit to mobile widths", () => {
    const mql = stubMatchMedia(false);
    const { result } = renderHook(() => useSidebarVisibility());
    act(() => result.current.toggle());

    act(() => mql.setMatches(true));
    expect(result.current.visible).toBe(false);

    act(() => mql.setMatches(false));
    expect(result.current.visible).toBe(false);
  });
});
