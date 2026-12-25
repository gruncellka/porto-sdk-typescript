import { describe, expect, it } from "vitest";

import { ServicesLoader } from "../../src/data/entities/services.js";

const start = "2026-01-01";
const next = "2027-01-01";

describe("ServicesLoader dates", () => {
    it("keeps missing service dates empty", () => {
        const loader = new ServicesLoader("/tmp", new Map());
        loader.load({});
        expect(loader.getData()).toHaveLength(0);
        loader.load({
            services: [{ id: "einschreiben", kind: "registered" }],
        });
        expect(loader.getData()).toHaveLength(1);
        expect(loader.getService("einschreiben")?.effective_from).toBeNull();
        expect(loader.getService("einschreiben")?.effective_to).toBeNull();
        expect(loader.getService("missing")).toBeNull();
        expect(loader.getServicesForProduct("standardbrief")).toHaveLength(1);
        expect(loader.getServicesForZone("domestic")).toHaveLength(1);
        expect(loader.getAllServices()).toHaveLength(1);
    });

    it("reads service life dates", () => {
        const loader = new ServicesLoader("/tmp", new Map());
        loader.load({
            services: [
                {
                    id: "einschreiben_einwurf",
                    kind: "registered",
                    effective_from: start,
                    effective_to: next,
                    product_ids: ["standardbrief"],
                    supported_zones: ["domestic"],
                },
            ],
        });
        expect(loader.getService("einschreiben_einwurf")?.effective_from).toBe(start);
        expect(loader.getService("einschreiben_einwurf")?.effective_to).toBe(next);
        expect(loader.getServicesForProduct("maxibrief")).toHaveLength(0);
        expect(loader.getServicesForZone("world")).toHaveLength(0);
    });
});
