import { describe, expect, it } from "vitest";
import { CORE_VERSION } from "../../src/core/index.js";

describe("core", () => {
  it("loads", () => {
    expect(CORE_VERSION).toBe("0.0.0");
  });
});
