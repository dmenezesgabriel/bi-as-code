/** Platforms whose browser calls the search chord ⌘K rather than Ctrl-K:
 * `MacIntel`/`macOS` from `navigator.platform` or the user-agent hints, and
 * the `iPhone`/`iPad` strings behind a hardware keyboard. */
const APPLE_PLATFORM = /^(Mac|macOS|iP)/;

/**
 * The shortcut the search box listens for, as the box's hint names it:
 * `⌘K` on Apple platforms, `Ctrl K` everywhere else. The platform string is
 * passed in rather than read here, so the mapping is a pure decision that
 * one unit test pins; the caller reads `navigator.platform`.
 *
 * @example
 * searchShortcutLabel("MacIntel"); // "⌘K"
 * searchShortcutLabel("Win32"); // "Ctrl K"
 */
export function searchShortcutLabel(platform: string): string {
  return APPLE_PLATFORM.test(platform) ? "⌘K" : "Ctrl K";
}
