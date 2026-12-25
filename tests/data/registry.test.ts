import { describe, expect, it, vi } from "vitest";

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
        expect(registry.loader.getRules()).toEqual(expect.any(Array));
    });

    it("reuses an embedded loader for a second provider lookup", () => {
        const registry = new PortoDataRegistry({
            defaultProvider: "deutschepost",
            embeddedFiles: {
                "mappings.json": {
                    mappings: { providers: { deutschepost: {}, swisspost: {} } },
                },
                "providers/deutschepost/graph.json": { file_type: "graph" },
                "providers/swisspost/graph.json": { file_type: "graph" },
            },
        });
        expect(registry.dataPath).toBe(":embedded:");
        const first = registry.loaderFor("swisspost");
        expect(registry.loaderFor("swisspost")).toBe(first);
        expect(registry.loaderFor("deutschepost")).toBe(registry.loader);
    });

    it("falls back to UTC when provider timezone is missing", () => {
        const registry = new PortoDataRegistry({
            data: resolvePortoDataPathForTests(),
            defaultProvider: "deutschepost",
        });
        const loader = registry.loader;
        loader.providerDate = null;
        const missingProvider = vi.spyOn(loader, "getProvider").mockReturnValue(undefined);
        expect(loader.priceDate()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        missingProvider.mockRestore();
        const missingZone = vi.spyOn(loader, "getTimezoneForCountry").mockReturnValue(undefined);
        expect(loader.priceDate()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        missingZone.mockRestore();
    });
});
