import { describe, expect, it } from "vitest";

import { ProductsLoader } from "../../src/data/entities/products.js";

const start = "2026-01-01";
const next = "2027-01-01";

describe("ProductsLoader format", () => {
    it("reads dated format periods", () => {
        const loader = new ProductsLoader("/tmp", new Map());
        loader.load({
            products: [
                {
                    id: "grossbrief",
                    name: "Grossbrief",
                    zones: ["domestic"],
                    format: [
                        "skip",
                        {
                            length: { min: 100 },
                        },
                        {
                            zones: ["domestic"],
                            effective_from: start,
                            effective_to: next,
                            length: { min: 100, max: 353 },
                            width: { max: 250 },
                            thickness: {},
                            weight: { max: 500 },
                            length_ratio: 1.4,
                        },
                    ],
                },
                { id: "plain", name: "Plain" },
            ],
        });
        expect(loader.getData()).toHaveLength(2);
        const gross = loader.getProduct("grossbrief");
        expect(gross?.format).toHaveLength(2);
        expect(gross?.format[0]?.zones).toEqual([]);
        expect(gross?.format[0]?.effective_from).toBeNull();
        expect(gross?.format[0]?.length?.min).toBe(100);
        expect(gross?.format[1]?.effective_to).toBe(next);
        expect(gross?.format[1]?.length?.min).toBe(100);
        expect(gross?.format[1]?.width?.max).toBe(250);
        expect(gross?.format[1]?.thickness).toBeUndefined();
        expect(gross?.format[1]?.weight?.max).toBe(500);
        expect(gross?.format[1]?.length_ratio).toBe(1.4);
        expect(loader.getProduct("plain")?.format).toEqual([]);
        expect(loader.getAllProducts()).toHaveLength(2);
    });
});
