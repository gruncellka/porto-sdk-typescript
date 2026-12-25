import { describe, expect, it } from "vitest";

import type { PortoDataLoader } from "../../src/data/loader.js";
import { PortoCatalog } from "../../src/services/resolution/catalog.js";

const close = "2026-12-31";
const start = "2026-01-01";
const next = "2027-01-01";

describe("catalog format constraints", () => {
    it("reads live format max weight across zones", () => {
        const product = {
            id: "grossbrief",
            name: "Grossbrief",
            envelope_ids: ["C5"],
            zones: ["domestic", "world"],
            weight_tier: "W0500",
            effective_from: start,
            effective_to: null,
            delivery: [],
            included_features: [],
            requires: [],
            format: [
                {
                    zones: ["domestic"],
                    effective_from: start,
                    effective_to: next,
                    weight: { max: 500 },
                },
                {
                    zones: ["world"],
                    effective_from: start,
                    effective_to: next,
                    weight: { max: 500 },
                },
            ],
        };
        const loader = {
            getProduct: () => product,
            priceDate: () => close,
            getWeightTier: () => ({ max_weight: 500 }),
            resolutionGraph: { links: {} },
        } as unknown as PortoDataLoader;
        const catalog = new PortoCatalog(loader);
        expect(catalog.getProductConstraints("grossbrief").max_weight).toBe(500);
        expect(catalog.getProductConstraints("grossbrief", "domestic").format).toMatchObject({
            weight: { max: 500 },
        });
    });
});
