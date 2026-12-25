import { describe, expect, it } from "vitest";

import { PortoDataRegistry } from "../../src/data/porto-data-registry.js";
import { resolvePortoDataPathForTests } from "../support/porto-data-path.js";

describe("PortoDataRegistry", () => {
    it("reuses a loader for a second provider lookup", () => {
        const registry = new PortoDataRegistry({
            data: resolvePortoDataPathForTests(),
            defaultProvider: "deutschepost",
        });
        const first = registry.loaderFor("swisspost");
        const second = registry.loaderFor("swisspost");
        expect(second).toBe(first);
        expect(registry.loaderFor("deutschepost")).toBe(registry.loader);
        registry.loader.providerDate = "2026-12-31";
        expect(registry.loader.priceDate()).toBe("2026-12-31");
        registry.loader.providerDate = null;
        expect(registry.loader.priceDate()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    });
});
