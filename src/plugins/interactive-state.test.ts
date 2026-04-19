import { afterEach, describe, expect, it } from "vitest";
import { clearPluginInteractiveHandlersState } from "./interactive-state.js";

const PLUGIN_INTERACTIVE_STATE_KEY = Symbol.for("openclaw.pluginInteractiveState");

describe("clearPluginInteractiveHandlersState (#67525)", () => {
  afterEach(() => {
    Reflect.deleteProperty(globalThis, PLUGIN_INTERACTIVE_STATE_KEY);
  });

  it("repairs legacy singletons missing callbackDedupe before clearing", () => {
    (globalThis as Record<PropertyKey, unknown>)[PLUGIN_INTERACTIVE_STATE_KEY] = {
      interactiveHandlers: new Map(),
      inflightCallbackDedupe: new Set<string>(),
    };

    expect(() => clearPluginInteractiveHandlersState()).not.toThrow();
  });
});
