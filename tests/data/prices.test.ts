import { describe, expect, it } from "vitest";

import { PricesLoader } from "../../src/data/entities/prices.js";

describe("PricesLoader periods", () => {
    it("selects product and service prices on a provider date", () => {
        const loader = new PricesLoader("/tmp", new Map());
        loader.load({
            unit: { currency: " eur " },
            product_prices: [
                {
                    product_id: "standardbrief",
                    zone: "domestic",
                    weight_tier: "W0020",
                    price: [
                        { amount: 95, effective_from: "2026-01-01", effective_to: "2027-01-01" },
                        { price: 115, effective_from: "2027-01-01" },
                    ],
                },
            ],
            prices: {
                service_prices: [
                    {
                        service_id: "einschreiben",
                        zone: "domestic",
                        price: [{ amount: 265, effective_from: "2026-01-01" }],
                    },
                ],
            },
        });
        loader.loadServicePrices({
            service_prices: [
                {
                    service_id: "rueckschein",
                    price: [{ amount: 200, effective_from: "2026-01-01" }],
                },
            ],
        });

        expect(loader.getData()).toHaveLength(1);
        expect(loader.getPricesForProduct("standardbrief")).toHaveLength(1);
        expect(loader.getPricesForZone("domestic")).toHaveLength(1);
        expect(loader.getPricing("standardbrief", "domestic", "W0020")?.price).toBe(95);
        expect(loader.getPricing("standardbrief", "domestic", "W0020", "2026-12-31")?.price).toBe(
            95,
        );
        expect(loader.getPricing("standardbrief", "domestic", "W0020", "2027-01-01")?.price).toBe(
            115,
        );
        expect(loader.getPricing("standardbrief", "domestic", "W0020", "2025-01-01")).toBeNull();
        expect(loader.getPricing("missing", "domestic", "W0020")).toBeNull();
        expect(loader.getServicePrice("einschreiben")).toBeNull();
        expect(loader.getServicePrice("einschreiben", "domestic", "2026-06-01")).toBe(265);
        expect(loader.getServicePrice("rueckschein", null, "2026-06-01")).toBe(200);
        expect(loader.getData()[0]?.currency).toBe("EUR");

        const blank = new PricesLoader("/tmp", new Map());
        blank.load({
            unit: { currency: "  " },
            product_prices: [
                {
                    product_id: "standardbrief",
                    zone: "domestic",
                    weight_tier: "W0020",
                    currency: " chf ",
                    price: [{ amount: 100 }],
                },
            ],
        });
        expect(blank.getData()[0]?.currency).toBe("CHF");
        expect(blank.getServicePrice("einschreiben", "domestic")).toBeNull();
    });
});
