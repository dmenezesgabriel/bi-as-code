import { describe, expect, it } from "vitest";
import { CANNED_RESULT, consoleUnder } from "./console-controls.fixture";
import {
  readConsoleControls,
  registerConsoleControls,
  requireConsoleControls,
} from "./console-controls-registry";

describe("the console controls registry", () => {
  it("reports no console before its route mounts", () => {
    // Arrange / Act / Assert
    expect(readConsoleControls()).toBeUndefined();
    expect(() => requireConsoleControls()).toThrow("/__biac/console/");
  });

  it("exposes the registered console until its disposer runs", () => {
    // Arrange
    const { controls } = consoleUnder(CANNED_RESULT);

    // Act
    const dispose = registerConsoleControls(controls);

    // Assert
    expect(readConsoleControls()).toBe(controls);
    expect(requireConsoleControls()).toBe(controls);
    dispose();
    expect(readConsoleControls()).toBeUndefined();
  });

  it("keeps the newer console when the older one disposes", () => {
    // Arrange
    const first = consoleUnder(CANNED_RESULT).controls;
    const second = consoleUnder(CANNED_RESULT).controls;

    // Act
    const disposeFirst = registerConsoleControls(first);
    registerConsoleControls(second);
    disposeFirst();

    // Assert
    expect(readConsoleControls()).toBe(second);
  });
});
